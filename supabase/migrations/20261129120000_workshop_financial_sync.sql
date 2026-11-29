begin;

alter table public.schedule_events
  add column if not exists workshop_id uuid references public.workshops(id) on delete set null;
create index if not exists schedule_events_workshop_idx on public.schedule_events(workshop_id);

create or replace function public.match_schedule_to_workshop()
returns trigger language plpgsql set search_path=public as $$
begin
  if new.workshop_id is null and new.event_date is not null and new.billing_model='per_person' then
    select workshop.id into new.workshop_id
    from public.workshops workshop
    where workshop.event_date=new.event_date
      and (lower(trim(workshop.title))=lower(trim(new.title))
        or (select count(*) from public.workshops candidate where candidate.event_date=new.event_date)=1)
    order by (lower(trim(workshop.title))=lower(trim(new.title))) desc
    limit 1;
  end if;
  if new.workshop_id is not null then
    select count(*)::integer into new.expected_guests
    from public.workshop_registrations
    where workshop_id=new.workshop_id and confirmed=true;
  end if;
  return new;
end;
$$;

drop trigger if exists schedule_workshop_match on public.schedule_events;
create trigger schedule_workshop_match before insert or update of title,event_date,billing_model,workshop_id
on public.schedule_events for each row execute function public.match_schedule_to_workshop();

update public.schedule_events schedule
set workshop_id=workshop.id
from public.workshops workshop
where schedule.workshop_id is null and schedule.event_date=workshop.event_date
  and schedule.billing_model='per_person'
  and (lower(trim(schedule.title))=lower(trim(workshop.title))
    or (select count(*) from public.workshops candidate where candidate.event_date=schedule.event_date)=1);

create or replace function public.sync_workshop_financial_guests(p_workshop_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare confirmed_count integer;
begin
  if p_workshop_id is null then return; end if;
  select count(*)::integer into confirmed_count from public.workshop_registrations
  where workshop_id=p_workshop_id and confirmed=true;
  update public.schedule_events set expected_guests=confirmed_count where workshop_id=p_workshop_id;
  update public.operation_events operation set
    expected_guests=confirmed_count,contracted_quantity=confirmed_count
  from public.schedule_events schedule
  where schedule.id=operation.schedule_event_id and schedule.workshop_id=p_workshop_id and operation.status='active';
end;
$$;

create or replace function public.sync_workshop_registration_financials()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  perform public.sync_workshop_financial_guests(coalesce(new.workshop_id,old.workshop_id));
  if tg_op='UPDATE' and new.workshop_id is distinct from old.workshop_id then perform public.sync_workshop_financial_guests(old.workshop_id); end if;
  return coalesce(new,old);
end;
$$;
revoke execute on function public.sync_workshop_financial_guests(uuid) from public, anon, authenticated;
revoke execute on function public.sync_workshop_registration_financials() from public, anon, authenticated;
drop trigger if exists workshop_registration_financial_sync on public.workshop_registrations;
create trigger workshop_registration_financial_sync after insert or update or delete on public.workshop_registrations
for each row execute function public.sync_workshop_registration_financials();

do $$ declare workshop record; begin
  for workshop in select distinct workshop_id as id from public.schedule_events where workshop_id is not null loop
    perform public.sync_workshop_financial_guests(workshop.id);
  end loop;
end $$;

-- Correção única: ajusta apenas o fechamento mais recente que diverge da lista.
-- Alterações futuras não reabrem nem sobrescrevem um fechamento já confirmado.
with latest_mismatch as (
  select operation.id,confirmed.total
  from public.operation_events operation
  join public.schedule_events schedule on schedule.id=operation.schedule_event_id
  join lateral (select count(*)::integer as total from public.workshop_registrations registration where registration.workshop_id=schedule.workshop_id and registration.confirmed=true) confirmed on true
  where schedule.workshop_id is not null and operation.status='closed'
    and operation.billing_model='per_person' and operation.actual_guests is distinct from confirmed.total
  order by coalesce(operation.ends_at,operation.starts_at) desc nulls last
  limit 1
)
update public.operation_events operation set
  actual_guests=confirmed.total,
  expected_guests=confirmed.total,
  contracted_quantity=confirmed.total,
  manual_revenue=operation.contracted_value*confirmed.total+coalesce(operation.extra_revenue,0)
from latest_mismatch confirmed
where operation.id=confirmed.id;

update public.financial_entries entry set amount=operation.manual_revenue
from public.operation_events operation
join public.schedule_events schedule on schedule.id=operation.schedule_event_id
where entry.event_id=operation.id and entry.entry_type='income'
  and schedule.workshop_id is not null and operation.status='closed'
  and operation.billing_model='per_person' and entry.amount is distinct from operation.manual_revenue
  and operation.id=(
    select latest.id from public.operation_events latest
    join public.schedule_events latest_schedule on latest_schedule.id=latest.schedule_event_id
    where latest_schedule.workshop_id is not null and latest.status='closed' and latest.billing_model='per_person'
    order by coalesce(latest.ends_at,latest.starts_at) desc nulls last limit 1
  );

commit;

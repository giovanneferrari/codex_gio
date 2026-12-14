-- Diretor Comercial IA: identidade autenticada com acesso mínimo ao Comercial.
begin;

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check check (role in ('admin','operation','commercial_ai'));

create or replace function public.is_commercial_ai()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select role = 'commercial_ai' from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.can_manage_commercial()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select role in ('admin','commercial_ai') from public.profiles where id = auth.uid()), false);
$$;

revoke all on function public.is_commercial_ai() from public, anon;
revoke all on function public.can_manage_commercial() from public, anon;
grant execute on function public.is_commercial_ai() to authenticated;
grant execute on function public.can_manage_commercial() to authenticated;

-- O papel vem de app_metadata, que somente o backend administrativo pode alterar.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare requested_role text;
begin
  requested_role := new.raw_app_meta_data ->> 'app_role';
  insert into public.profiles (id, name, email, role)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), split_part(new.email, '@', 1)),
    lower(new.email),
    case
      when lower(new.email) = 'ritocoffeesp@gmail.com' then 'admin'
      when requested_role = 'commercial_ai' then 'commercial_ai'
      else 'operation'
    end
  )
  on conflict (id) do update
  set name = excluded.name,
      email = excluded.email,
      role = case when requested_role = 'commercial_ai' then 'commercial_ai' else public.profiles.role end;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert or update of email, raw_user_meta_data, raw_app_meta_data on auth.users
for each row execute function public.handle_new_user();

-- Mantém os usuários atuais intactos e fixa a identidade, caso ela já exista.
update public.profiles p
set name = 'Diretor Comercial IA', role = 'commercial_ai'
from auth.users u
where p.id = u.id
  and lower(u.email) = 'comercial.ia@ritocafe.shop';

-- Isolamento defensivo: políticas antigas amplas continuam válidas para humanos,
-- mas passam a ser combinadas com esta política restritiva para commercial_ai.
do $$
declare table_name text;
begin
  foreach table_name in array array[
    'products','payment_methods','orders','order_items','inventory_items',
    'product_recipes','inventory_movements','operation_events','operation_event_items',
    'operation_event_expenses','financial_entries','financial_recurrence_exceptions',
    'cash_movements','financial_accounts','company_cards','operators',
    'schedule_event_operators','public_ordering_config','push_subscriptions',
    'stock_closings','stock_closing_items','workshops','workshop_registrations',
    'workshop_checklist_items','workshop_feedback'
  ] loop
    if to_regclass('public.' || table_name) is not null then
      execute format('drop policy if exists commercial_ai_isolation on public.%I', table_name);
      execute format(
        'create policy commercial_ai_isolation on public.%I as restrictive for all to authenticated using (not public.is_commercial_ai()) with check (not public.is_commercial_ai())',
        table_name
      );
    end if;
  end loop;
end;
$$;

-- A tabela completa da agenda contém valores financeiros. A IA consulta somente
-- a projeção segura abaixo e não pode gravar diretamente na Agenda.
drop policy if exists commercial_ai_schedule_select_guard on public.schedule_events;
create policy commercial_ai_schedule_select_guard on public.schedule_events
as restrictive for select to authenticated using (not public.is_commercial_ai());
drop policy if exists commercial_ai_schedule_insert_guard on public.schedule_events;
create policy commercial_ai_schedule_insert_guard on public.schedule_events
as restrictive for insert to authenticated with check (not public.is_commercial_ai());
drop policy if exists commercial_ai_schedule_update_guard on public.schedule_events;
create policy commercial_ai_schedule_update_guard on public.schedule_events
as restrictive for update to authenticated using (not public.is_commercial_ai()) with check (not public.is_commercial_ai());
drop policy if exists commercial_ai_schedule_delete_guard on public.schedule_events;
create policy commercial_ai_schedule_delete_guard on public.schedule_events
as restrictive for delete to authenticated using (not public.is_commercial_ai());

create or replace function public.get_commercial_agenda()
returns table (
  id uuid, prospect_id uuid, title text, event_type text, event_date date,
  starts_at time, ends_at time, location text, notes text,
  confirmation_status text, expected_guests integer, lifecycle_status text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.can_manage_commercial() then
    raise exception 'Acesso restrito ao Comercial.';
  end if;
  return query
    select s.id, s.prospect_id, s.title, s.event_type, s.event_date,
           s.starts_at, s.ends_at, s.location, s.notes,
           s.confirmation_status, s.expected_guests, s.lifecycle_status
    from public.schedule_events s
    order by s.event_date, s.starts_at nulls last;
end;
$$;
revoke all on function public.get_commercial_agenda() from public, anon;
grant execute on function public.get_commercial_agenda() to authenticated;

-- Comercial: leitura, cadastro e atualização. Exclusão permanece exclusiva do admin.
grant select, insert, update on public.commercial_prospects to authenticated;
grant select, insert, update on public.commercial_event_opportunities to authenticated;
grant select on public.commercial_interactions, public.commercial_action_history,
  public.commercial_event_interactions to authenticated;

drop policy if exists commercial_prospects_ai_insert on public.commercial_prospects;
create policy commercial_prospects_ai_insert on public.commercial_prospects
for insert to authenticated with check (public.is_commercial_ai() and created_by = auth.uid());
drop policy if exists commercial_prospects_ai_update on public.commercial_prospects;
create policy commercial_prospects_ai_update on public.commercial_prospects
for update to authenticated using (public.is_commercial_ai()) with check (public.is_commercial_ai());

drop policy if exists commercial_interactions_ai_read on public.commercial_interactions;
create policy commercial_interactions_ai_read on public.commercial_interactions
for select to authenticated using (public.is_commercial_ai());
drop policy if exists commercial_action_history_ai_read on public.commercial_action_history;
create policy commercial_action_history_ai_read on public.commercial_action_history
for select to authenticated using (public.is_commercial_ai());

drop policy if exists commercial_event_opportunities_ai_read on public.commercial_event_opportunities;
create policy commercial_event_opportunities_ai_read on public.commercial_event_opportunities
for select to authenticated using (public.is_commercial_ai());
drop policy if exists commercial_event_opportunities_ai_insert on public.commercial_event_opportunities;
create policy commercial_event_opportunities_ai_insert on public.commercial_event_opportunities
for insert to authenticated with check (public.is_commercial_ai() and created_by = auth.uid());
drop policy if exists commercial_event_opportunities_ai_update on public.commercial_event_opportunities;
create policy commercial_event_opportunities_ai_update on public.commercial_event_opportunities
for update to authenticated using (public.is_commercial_ai()) with check (public.is_commercial_ai());
drop policy if exists commercial_event_interactions_ai_read on public.commercial_event_interactions;
create policy commercial_event_interactions_ai_read on public.commercial_event_interactions
for select to authenticated using (public.is_commercial_ai());

create or replace function public.preserve_commercial_creator()
returns trigger language plpgsql set search_path=public as $$
begin
  if public.is_commercial_ai() then new.created_by := old.created_by; end if;
  return new;
end;
$$;
drop trigger if exists commercial_prospects_preserve_creator on public.commercial_prospects;
create trigger commercial_prospects_preserve_creator before update on public.commercial_prospects
for each row execute function public.preserve_commercial_creator();
drop trigger if exists commercial_event_opportunities_preserve_creator on public.commercial_event_opportunities;
create trigger commercial_event_opportunities_preserve_creator before update on public.commercial_event_opportunities
for each row execute function public.preserve_commercial_creator();

-- Follow-up unificado sem encadear funções antigas restritas ao admin.
create or replace function public.record_commercial_followup_v3(
 p_id uuid,p_prospect_id uuid,p_contacted_at timestamptz,p_channel text,
 p_contact_name text,p_summary text,p_stage text,p_no_next boolean,
 p_next_action text,p_next_date date,p_expected_updated_at timestamptz
) returns uuid language plpgsql security definer set search_path=public as $$
declare item public.commercial_prospects; previous public.commercial_interactions; author text;
begin
 if auth.uid() is null or not public.can_manage_commercial() then raise exception 'Acesso restrito ao Comercial.'; end if;
 select * into item from public.commercial_prospects where id=p_prospect_id for update;
 if not found then raise exception 'Cliente não encontrado.'; end if;
 select * into previous from public.commercial_interactions where id=p_id;
 if found then
  if previous.created_by<>auth.uid() or previous.prospect_id<>p_prospect_id then raise exception 'Identificação já utilizada.'; end if;
  return p_id;
 end if;
 if item.updated_at is distinct from p_expected_updated_at then raise exception 'O cliente mudou em outra tela. Reabra a ficha antes de salvar.'; end if;
 if p_stage is null or p_stage not in ('mapped','contacted','replied','visit','proposal','confirmed','client','paused','lost') then raise exception 'Status inválido.'; end if;
 if p_no_next is null then raise exception 'Informe se haverá próximo passo.'; end if;
 if not p_no_next and (p_next_action is null or length(trim(p_next_action)) not between 1 and 100 or p_next_date is null) then raise exception 'Informe próximo passo e data.'; end if;
 select coalesce(nullif(trim(name),''),'Usuário') into author from public.profiles where id=auth.uid();
 insert into public.commercial_interactions(
  id,prospect_id,contacted_at,channel,contact_name,summary,next_action,next_action_on,
  created_by,author_name,subject,stage_after,completed_action,completed_action_on
 ) values (
  p_id,p_prospect_id,p_contacted_at,p_channel,trim(p_contact_name),trim(p_summary),
  case when p_no_next then null else trim(p_next_action) end,
  case when p_no_next then null else p_next_date end,
  auth.uid(),coalesce(author,'Usuário'),left(trim(p_summary),100),p_stage,item.next_action,item.next_action_on
 );
 update public.commercial_prospects set stage=p_stage,
  next_action=case when p_no_next then null else trim(p_next_action) end,
  next_action_on=case when p_no_next then null else p_next_date end
 where id=p_prospect_id;
 return p_id;
end;
$$;
revoke all on function public.record_commercial_followup_v3(uuid,uuid,timestamptz,text,text,text,text,boolean,text,date,timestamptz) from public,anon;
grant execute on function public.record_commercial_followup_v3(uuid,uuid,timestamptz,text,text,text,text,boolean,text,date,timestamptz) to authenticated;

create or replace function public.record_commercial_event_followup(
  p_opportunity_id uuid,p_contacted_at timestamptz,p_channel text,p_contact_name text,
  p_summary text,p_stage text,p_next_action text,p_next_date date
) returns public.commercial_event_opportunities
language plpgsql security definer set search_path=public as $$
declare item public.commercial_event_opportunities; author text;
begin
  if auth.uid() is null or not public.can_manage_commercial() then raise exception 'Acesso restrito ao Comercial.'; end if;
  select * into item from public.commercial_event_opportunities where id=p_opportunity_id for update;
  if item.id is null then raise exception 'Oportunidade não encontrada.'; end if;
  if p_stage not in ('new','assessment','proposal','confirmed','completed','lost','cancelled') then raise exception 'Etapa inválida.'; end if;
  select name into author from public.profiles where id=auth.uid();
  insert into public.commercial_event_interactions(opportunity_id,contacted_at,channel,contact_name,summary,stage_after,next_action,next_action_on,author_name,created_by)
  values(item.id,coalesce(p_contacted_at,now()),left(trim(p_channel),40),nullif(left(trim(coalesce(p_contact_name,'')),100),''),left(trim(p_summary),4000),p_stage,nullif(left(trim(coalesce(p_next_action,'')),120),''),p_next_date,coalesce(author,'Usuário'),auth.uid());
  update public.commercial_event_opportunities set stage=p_stage,next_action=nullif(left(trim(coalesce(p_next_action,'')),120),''),next_action_on=p_next_date
  where id=item.id returning * into item;
  return item;
end;
$$;
revoke all on function public.record_commercial_event_followup(uuid,timestamptz,text,text,text,text,text,date) from public,anon;
grant execute on function public.record_commercial_event_followup(uuid,timestamptz,text,text,text,text,text,date) to authenticated;

commit;

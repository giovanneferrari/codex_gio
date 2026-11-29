begin;

create table if not exists public.workshop_feedback (
  id uuid primary key default gen_random_uuid(),
  workshop_id uuid not null references public.workshops(id) on delete cascade,
  expectation text not null check (expectation in ('exceeded','fully','partially','not_met')),
  expectation_reason text,
  prior_knowledge text not null check (prior_knowledge in ('none','basic','intermediate','advanced')),
  content_feedback text not null,
  value_perception text not null check (value_perception in ('more_than_expected','adequate','expected_more','expected_much_more')),
  value_reason text,
  improvements text not null,
  next_experience text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists workshop_feedback_workshop_idx
  on public.workshop_feedback (workshop_id, created_at desc);

alter table public.workshop_feedback enable row level security;
grant select on public.workshop_feedback to authenticated;

drop policy if exists workshop_feedback_admin_read on public.workshop_feedback;
create policy workshop_feedback_admin_read on public.workshop_feedback
  for select to authenticated using (public.is_admin());

create or replace function public.get_current_workshop_survey(p_slug text default null)
returns jsonb language sql security definer set search_path=public stable as $$
  select jsonb_build_object(
    'id',w.id,'title',w.title,'edition_label',w.edition_label,
    'event_date',w.event_date,'slug',w.slug
  )
  from public.workshops w
  where w.event_date between current_date-30 and current_date+7
    and (p_slug is null or w.slug=p_slug)
  order by case when p_slug is not null then 0 else abs(w.event_date-current_date) end, w.event_date desc
  limit 1;
$$;

create or replace function public.submit_workshop_feedback(
  p_workshop_slug text,p_expectation text,p_expectation_reason text,
  p_prior_knowledge text,p_content_feedback text,p_value_perception text,p_value_reason text,
  p_improvements text,p_next_experience text
) returns uuid language plpgsql security definer set search_path=public as $$
declare selected_workshop public.workshops; saved_id uuid;
begin
  select * into selected_workshop from public.workshops
  where slug=p_workshop_slug and event_date between current_date-30 and current_date+7;
  if selected_workshop.id is null then raise exception 'Pesquisa indisponível para esta edição.'; end if;
  if p_expectation not in ('exceeded','fully','partially','not_met') then raise exception 'Avaliação de expectativa inválida.'; end if;
  if p_prior_knowledge not in ('none','basic','intermediate','advanced') then raise exception 'Nível de conhecimento inválido.'; end if;
  if p_value_perception not in ('more_than_expected','adequate','expected_more','expected_much_more') then raise exception 'Avaliação de valor inválida.'; end if;
  if char_length(trim(coalesce(p_content_feedback,'')))<2 or char_length(trim(coalesce(p_improvements,'')))<2 or char_length(trim(coalesce(p_next_experience,'')))<2 then
    raise exception 'Preencha as respostas abertas.';
  end if;
  insert into public.workshop_feedback(workshop_id,expectation,expectation_reason,prior_knowledge,content_feedback,value_perception,value_reason,improvements,next_experience)
  values(selected_workshop.id,p_expectation,nullif(left(trim(coalesce(p_expectation_reason,'')),2000),''),p_prior_knowledge,left(trim(p_content_feedback),4000),p_value_perception,nullif(left(trim(coalesce(p_value_reason,'')),2000),''),left(trim(p_improvements),4000),left(trim(p_next_experience),4000))
  returning id into saved_id;
  return saved_id;
end;
$$;

revoke all on function public.get_current_workshop_survey(text) from public;
grant execute on function public.get_current_workshop_survey(text) to anon,authenticated;
revoke all on function public.submit_workshop_feedback(text,text,text,text,text,text,text,text,text) from public;
grant execute on function public.submit_workshop_feedback(text,text,text,text,text,text,text,text,text) to anon,authenticated;

commit;

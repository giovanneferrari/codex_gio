-- MCP remoto do Diretor Comercial IA: sessão, idempotência e auditoria.
begin;

create table if not exists public.commercial_ai_mcp_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id) on delete restrict,
  actor_name text not null default 'Diretor Comercial IA',
  tool_name text not null,
  request_id uuid not null,
  entity_type text,
  entity_id uuid,
  success boolean not null,
  details jsonb not null default '{}'::jsonb,
  error_message text,
  created_at timestamptz not null default now(),
  unique (actor_id, tool_name, request_id)
);

create table if not exists public.commercial_ai_mcp_idempotency (
  actor_id uuid not null references auth.users(id) on delete restrict,
  tool_name text not null,
  idempotency_key uuid not null,
  entity_id uuid,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (actor_id, tool_name, idempotency_key)
);

alter table public.commercial_ai_mcp_audit enable row level security;
alter table public.commercial_ai_mcp_idempotency enable row level security;
revoke all on public.commercial_ai_mcp_audit, public.commercial_ai_mcp_idempotency from public, anon, authenticated;
grant select on public.commercial_ai_mcp_audit to authenticated;
grant select, insert on public.commercial_ai_mcp_idempotency to authenticated;

create policy commercial_ai_mcp_audit_read on public.commercial_ai_mcp_audit
for select to authenticated using (actor_id = auth.uid() or public.is_admin());
create policy commercial_ai_mcp_idempotency_read on public.commercial_ai_mcp_idempotency
for select to authenticated using (actor_id = auth.uid() and public.is_commercial_ai());
create policy commercial_ai_mcp_idempotency_insert on public.commercial_ai_mcp_idempotency
for insert to authenticated with check (actor_id = auth.uid() and public.is_commercial_ai());

-- Confirma a identidade e também se a sessão do JWT ainda existe. Assim, a
-- revogação no Supabase bloqueia o MCP sem aguardar o vencimento do access token.
create or replace function public.assert_commercial_ai_mcp_session()
returns table (user_id uuid, display_name text, email text, role text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  session_id uuid;
begin
  if auth.uid() is null then raise exception 'Sessão não autenticada.'; end if;
  if lower(coalesce(auth.jwt()->>'email','')) <> 'comercial.ia@ritocafe.shop' then
    raise exception 'Esta integração é exclusiva do Diretor Comercial IA.';
  end if;
  session_id := nullif(auth.jwt()->>'session_id','')::uuid;
  if session_id is null or not exists (
    select 1 from auth.sessions s where s.id = session_id and s.user_id = auth.uid()
  ) then raise exception 'Sessão revogada ou expirada.'; end if;
  return query
    select p.id, 'Diretor Comercial IA'::text, p.email, p.role
    from public.profiles p
    where p.id = auth.uid() and p.role = 'commercial_ai'
      and lower(p.email) = 'comercial.ia@ritocafe.shop';
  if not found then raise exception 'Perfil commercial_ai inválido.'; end if;
end;
$$;
revoke all on function public.assert_commercial_ai_mcp_session() from public, anon;
grant execute on function public.assert_commercial_ai_mcp_session() to authenticated;

create or replace function public.log_commercial_ai_mcp_tool(
  p_tool_name text, p_request_id uuid, p_success boolean,
  p_entity_type text default null, p_entity_id uuid default null,
  p_details jsonb default '{}'::jsonb, p_error_message text default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare audit_id uuid;
begin
  if not public.is_commercial_ai() then raise exception 'Acesso restrito.'; end if;
  insert into public.commercial_ai_mcp_audit(
    actor_id, actor_name, tool_name, request_id, entity_type, entity_id,
    success, details, error_message
  ) values (
    auth.uid(), 'Diretor Comercial IA', left(trim(p_tool_name),80), p_request_id,
    nullif(left(trim(coalesce(p_entity_type,'')),40),''), p_entity_id,
    p_success, coalesce(p_details,'{}'::jsonb), nullif(left(coalesce(p_error_message,''),500),'')
  ) on conflict (actor_id, tool_name, request_id) do update
    set success = excluded.success, entity_type = excluded.entity_type,
        entity_id = excluded.entity_id, details = excluded.details,
        error_message = excluded.error_message
  returning id into audit_id;
  return audit_id;
end;
$$;
revoke all on function public.log_commercial_ai_mcp_tool(text,uuid,boolean,text,uuid,jsonb,text) from public, anon;
grant execute on function public.log_commercial_ai_mcp_tool(text,uuid,boolean,text,uuid,jsonb,text) to authenticated;

create or replace function public.create_commercial_prospect_idempotent(
  p_idempotency_key uuid, p_company_name text, p_segment text, p_contact_name text,
  p_phone text, p_instagram text, p_address text, p_city text, p_stage text,
  p_source text, p_next_action text, p_next_action_on date, p_first_contact_on date,
  p_commercial_model text, p_notes text
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare saved jsonb; item public.commercial_prospects; result jsonb; normalized text;
begin
  if not public.is_commercial_ai() then raise exception 'Acesso restrito.'; end if;
  if p_idempotency_key is null then raise exception 'Informe idempotency_key.'; end if;
  if length(trim(coalesce(p_company_name,''))) not between 2 and 160 then raise exception 'Nome inválido.'; end if;
  if p_stage not in ('mapped','contacted','replied','visit','proposal','confirmed','client','paused','lost') then raise exception 'Status inválido.'; end if;
  normalized := lower(regexp_replace(trim(p_company_name),'\s+',' ','g')) || '|' || lower(trim(coalesce(p_city,'Campinas/SP')));
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || '|prospect|' || normalized,0));
  select i.result into saved from public.commercial_ai_mcp_idempotency i
    where i.actor_id=auth.uid() and i.tool_name='create_prospect' and i.idempotency_key=p_idempotency_key;
  if saved is not null then return saved; end if;
  select * into item from public.commercial_prospects p
    where lower(regexp_replace(trim(p.company_name),'\s+',' ','g'))=lower(regexp_replace(trim(p_company_name),'\s+',' ','g'))
      and lower(trim(p.city))=lower(trim(coalesce(p_city,'Campinas/SP'))) limit 1;
  if found then result := jsonb_build_object('created',false,'duplicate',true,'data',to_jsonb(item));
  else
    insert into public.commercial_prospects(company_name,segment,contact_name,phone,instagram,address,city,stage,source,next_action,next_action_on,first_contact_on,commercial_model,notes,created_by)
    values(trim(p_company_name),nullif(trim(coalesce(p_segment,'')),''),nullif(trim(coalesce(p_contact_name,'')),''),nullif(trim(coalesce(p_phone,'')),''),nullif(trim(coalesce(p_instagram,'')),''),nullif(trim(coalesce(p_address,'')),''),coalesce(nullif(trim(coalesce(p_city,'')),''),'Campinas/SP'),p_stage,nullif(trim(coalesce(p_source,'')),''),nullif(trim(coalesce(p_next_action,'')),''),p_next_action_on,p_first_contact_on,nullif(trim(coalesce(p_commercial_model,'')),''),nullif(trim(coalesce(p_notes,'')),''),auth.uid()) returning * into item;
    result := jsonb_build_object('created',true,'duplicate',false,'data',to_jsonb(item));
  end if;
  insert into public.commercial_ai_mcp_idempotency values(auth.uid(),'create_prospect',p_idempotency_key,item.id,result,now());
  return result;
end;
$$;

create or replace function public.create_commercial_event_idempotent(
  p_idempotency_key uuid, p_title text, p_stage text, p_event_date date,
  p_starts_at time, p_ends_at time, p_location text, p_contact_name text,
  p_phone text, p_expected_guests integer, p_service_format text,
  p_proposal_value numeric, p_next_action text, p_next_action_on date, p_notes text
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare saved jsonb; item public.commercial_event_opportunities; result jsonb; normalized text;
begin
  if not public.is_commercial_ai() then raise exception 'Acesso restrito.'; end if;
  if p_idempotency_key is null then raise exception 'Informe idempotency_key.'; end if;
  if length(trim(coalesce(p_title,''))) not between 2 and 120 then raise exception 'Título inválido.'; end if;
  if p_stage not in ('new','assessment','proposal','confirmed','completed','lost','cancelled') then raise exception 'Etapa inválida.'; end if;
  if coalesce(p_expected_guests,0)<0 or coalesce(p_proposal_value,0)<0 then raise exception 'Valores não podem ser negativos.'; end if;
  normalized := lower(regexp_replace(trim(p_title),'\s+',' ','g')) || '|' || coalesce(p_event_date::text,'sem-data');
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || '|event|' || normalized,0));
  select i.result into saved from public.commercial_ai_mcp_idempotency i
    where i.actor_id=auth.uid() and i.tool_name='create_event_opportunity' and i.idempotency_key=p_idempotency_key;
  if saved is not null then return saved; end if;
  select * into item from public.commercial_event_opportunities e
    where lower(regexp_replace(trim(e.title),'\s+',' ','g'))=lower(regexp_replace(trim(p_title),'\s+',' ','g'))
      and e.event_date is not distinct from p_event_date limit 1;
  if found then result := jsonb_build_object('created',false,'duplicate',true,'data',to_jsonb(item));
  else
    insert into public.commercial_event_opportunities(title,stage,event_date,starts_at,ends_at,location,contact_name,phone,expected_guests,service_format,proposal_value,next_action,next_action_on,notes,created_by)
    values(trim(p_title),p_stage,p_event_date,p_starts_at,p_ends_at,nullif(trim(coalesce(p_location,'')),''),nullif(trim(coalesce(p_contact_name,'')),''),nullif(trim(coalesce(p_phone,'')),''),coalesce(p_expected_guests,0),nullif(trim(coalesce(p_service_format,'')),''),coalesce(p_proposal_value,0),nullif(trim(coalesce(p_next_action,'')),''),p_next_action_on,nullif(trim(coalesce(p_notes,'')),''),auth.uid()) returning * into item;
    result := jsonb_build_object('created',true,'duplicate',false,'data',to_jsonb(item));
  end if;
  insert into public.commercial_ai_mcp_idempotency values(auth.uid(),'create_event_opportunity',p_idempotency_key,item.id,result,now());
  return result;
end;
$$;

create or replace function public.record_commercial_event_followup_idempotent(
  p_idempotency_key uuid, p_opportunity_id uuid, p_contacted_at timestamptz,
  p_channel text, p_contact_name text, p_summary text, p_stage text,
  p_next_action text, p_next_date date
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare saved jsonb; item public.commercial_event_opportunities; result jsonb;
begin
  if not public.is_commercial_ai() then raise exception 'Acesso restrito.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || '|event-followup|' || p_idempotency_key::text,0));
  select i.result into saved from public.commercial_ai_mcp_idempotency i
    where i.actor_id=auth.uid() and i.tool_name='record_event_interaction' and i.idempotency_key=p_idempotency_key;
  if saved is not null then return saved; end if;
  item := public.record_commercial_event_followup(p_opportunity_id,p_contacted_at,p_channel,p_contact_name,p_summary,p_stage,p_next_action,p_next_date);
  result := to_jsonb(item);
  insert into public.commercial_ai_mcp_idempotency values(auth.uid(),'record_event_interaction',p_idempotency_key,item.id,result,now());
  return result;
end;
$$;

revoke all on function public.create_commercial_prospect_idempotent(uuid,text,text,text,text,text,text,text,text,text,text,date,date,text,text) from public,anon;
revoke all on function public.create_commercial_event_idempotent(uuid,text,text,date,time,time,text,text,text,integer,text,numeric,text,date,text) from public,anon;
revoke all on function public.record_commercial_event_followup_idempotent(uuid,uuid,timestamptz,text,text,text,text,text,date) from public,anon;
grant execute on function public.create_commercial_prospect_idempotent(uuid,text,text,text,text,text,text,text,text,text,text,date,date,text,text) to authenticated;
grant execute on function public.create_commercial_event_idempotent(uuid,text,text,date,time,time,text,text,text,integer,text,numeric,text,date,text) to authenticated;
grant execute on function public.record_commercial_event_followup_idempotent(uuid,uuid,timestamptz,text,text,text,text,text,date) to authenticated;

commit;

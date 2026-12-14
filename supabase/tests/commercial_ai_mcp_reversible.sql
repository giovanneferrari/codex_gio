-- Teste de integração reversível para executar em ambiente local/staging.
-- Requer uma sessão autenticada real do commercial_ai; toda a massa é revertida.
begin;

do $$
begin
  if auth.uid() is null or not public.is_commercial_ai() then
    raise exception 'Execute este teste com JWT do perfil commercial_ai.';
  end if;
end $$;

-- Positivo: cadastro e repetição idempotente retornam a mesma entidade.
do $$
declare key uuid := gen_random_uuid(); first_result jsonb; repeated_result jsonb;
begin
  first_result := public.create_commercial_prospect_idempotent(
    key,'__TESTE MCP REVERSIVEL__','Teste','Contato','11999999999',null,null,
    'Campinas/SP','contacted','Teste MCP','Retornar',current_date,current_date,null,'Será revertido'
  );
  repeated_result := public.create_commercial_prospect_idempotent(
    key,'__TESTE MCP REVERSIVEL__','Teste','Contato','11999999999',null,null,
    'Campinas/SP','contacted','Teste MCP','Retornar',current_date,current_date,null,'Será revertido'
  );
  if first_result->'data'->>'id' is distinct from repeated_result->'data'->>'id' then
    raise exception 'Falha de idempotência.';
  end if;
end $$;

-- Negativo: status inválido deve ser rejeitado.
do $$
begin
  perform public.create_commercial_prospect_idempotent(
    gen_random_uuid(),'__TESTE INVALIDO__',null,null,null,null,null,'Campinas/SP',
    'status_invalido',null,null,null,null,null,null
  );
  raise exception 'Status inválido foi aceito.';
exception when check_violation or raise_exception then
  if sqlerrm = 'Status inválido foi aceito.' then raise; end if;
end $$;

rollback;

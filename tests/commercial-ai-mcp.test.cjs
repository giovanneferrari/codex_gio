const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const root=path.join(__dirname,'..');
const edge=fs.readFileSync(path.join(root,'supabase/functions/commercial-ai-mcp/index.ts'),'utf8');
const migration=fs.readFileSync(path.join(root,'supabase/migrations/20261213160000_commercial_ai_mcp.sql'),'utf8');
const consent=fs.readFileSync(path.join(root,'oauth/consent/consent.js'),'utf8');

const tools=[
  'list_prospects','search_prospects','create_prospect','update_prospect',
  'list_event_opportunities','create_event_opportunity','update_event_opportunity',
  'list_pending_followups','record_prospect_interaction','record_event_interaction',
  'get_commercial_agenda','get_commercial_metrics',
];

test('expõe somente as doze ferramentas comerciais solicitadas',()=>{
  const registered=[...edge.matchAll(/registerTool\('([^']+)'/g)].map(match=>match[1]);
  assert.deepEqual(registered,tools);
  for(const forbidden of ['delete','stock','inventory','financial','manage_users','create_schedule'])
    assert.equal(registered.some(name=>name.includes(forbidden)),false);
});

test('OAuth usa cliente RLS e valida sessão exclusiva, sem service_role',()=>{
  assert.match(edge,/withOAuthProtectedResource\(\)/);
  assert.match(edge,/withSupabase\(\{ auth: 'user' \}\)/);
  assert.match(edge,/assert_commercial_ai_mcp_session/);
  assert.doesNotMatch(edge,/service_role|supabaseAdmin|SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(migration,/auth\.sessions/);
  assert.match(migration,/comercial\.ia@ritocafe\.shop/);
  assert.match(migration,/role = 'commercial_ai'/);
});

test('cadastros têm idempotência, deduplicação e autoria auditável',()=>{
  assert.match(migration,/pg_advisory_xact_lock/g);
  assert.match(migration,/commercial_ai_mcp_idempotency/g);
  assert.match(migration,/duplicate/g);
  assert.match(migration,/'Diretor Comercial IA'/g);
  assert.match(edge,/log_commercial_ai_mcp_tool/);
  assert.match(edge,/record_commercial_followup_v3/);
  assert.match(edge,/record_commercial_event_followup_idempotent/);
});

test('nega exclusões e criação de compromissos por ausência de ferramentas e privilégios',()=>{
  assert.doesNotMatch(edge,/\.delete\(/);
  assert.doesNotMatch(edge,/\.from\('schedule_events'\).*\.(insert|update)/s);
  assert.match(edge,/get_commercial_agenda/);
  assert.doesNotMatch(migration,/grant\s+(delete|all).*commercial_(prospects|event_opportunities)/i);
});

test('consentimento OAuth não contém segredo privado e restringe a identidade',()=>{
  assert.match(consent,/getAuthorizationDetails/);
  assert.match(consent,/approveAuthorization/);
  assert.match(consent,/denyAuthorization/);
  assert.match(consent,/comercial\.ia@ritocafe\.shop/);
  assert.doesNotMatch(consent,/service_role|SUPABASE_SERVICE_ROLE_KEY|password\s*:\s*['"]/i);
});

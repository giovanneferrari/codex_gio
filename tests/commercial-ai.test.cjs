const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const migration=fs.readFileSync('supabase/migrations/20261213120000_commercial_ai_identity.sql','utf8');
const app=fs.readFileSync('app.js','utf8');
const diary=fs.readFileSync('commercial-diary.js','utf8');
const events=fs.readFileSync('commercial-events.js','utf8');
const provision=fs.readFileSync('supabase/functions/provision-commercial-ai/index.ts','utf8');

test('perfil commercial_ai e identidade oficial são provisionados no backend',()=>{
  assert.match(migration,/commercial_ai/);assert.match(provision,/auth\.admin\.createUser/);
  assert.match(provision,/comercial\.ia@ritocafe\.shop/);assert.match(provision,/COMMERCIAL_AI_PASSWORD/);
  assert.doesNotMatch(app,/COMMERCIAL_AI_PASSWORD/);
});
test('RLS libera comercial sem exclusão e isola módulos sensíveis',()=>{
  assert.match(migration,/commercial_prospects_ai_insert/);assert.match(migration,/commercial_prospects_ai_update/);
  assert.doesNotMatch(migration,/commercial_prospects_ai_delete/);
  for(const table of ['orders','inventory_items','financial_entries','profiles'])assert.match(migration,new RegExp(table));
  assert.match(migration,/commercial_ai_isolation/);assert.match(migration,/get_commercial_agenda/);
});
test('histórico assina Diretor Comercial IA e interface limita módulos',()=>{
  assert.match(migration,/select coalesce\(nullif\(trim\(name\)/);assert.match(diary,/record_commercial_followup_v3/);
  assert.match(app,/\['agenda','comercial'\]/);assert.match(app,/A Agenda é somente para consulta/);
  assert.match(events,/isCommercialAI\(\)/);
});

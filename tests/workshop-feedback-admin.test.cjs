const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const js=fs.readFileSync('workshop-admin.js','utf8'),css=fs.readFileSync('workshop-feedback.css','utf8');
test('administrativo carrega respostas da edição selecionada',()=>{assert.match(js,/from\('workshop_feedback'\)/);assert.match(js,/eq\('workshop_id',selectedWorkshopAdminId\)/);assert.match(js,/loadedWorkshopFeedbackId=null/)});
test('painel resume alternativas e preserva anonimato',()=>{assert.match(js,/EXPECTATIVA POSITIVA/);assert.match(js,/VALOR ADEQUADO OU MELHOR/);assert.match(js,/Respostas abertas/);assert.doesNotMatch(js,/feedback.*(?:full_name|email|phone|whatsapp)/i)});
test('resultados se adaptam ao celular',()=>{assert.match(css,/workshop-feedback-summary\{display:grid/);assert.match(css,/workshop-feedback-responses dl\{grid-template-columns:1fr\}/)});

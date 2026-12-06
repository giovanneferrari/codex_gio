const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const js=fs.readFileSync('commercial-import.js','utf8'),html=fs.readFileSync('index.html','utf8'),workflow=fs.readFileSync('.github/workflows/deploy-pages.yml','utf8');
test('comercial oferece importação e o modelo formatado',()=>{assert.match(js,/Importar planilha/);assert.match(js,/Baixar modelo/);assert.match(js,/assets\/templates\/modelo-cadastro-prospectos-rito\.xlsx/);assert.ok(fs.existsSync('assets/templates/modelo-cadastro-prospectos-rito.xlsx'))});
test('planilha passa por prévia e ignora cadastros duplicados',()=>{assert.match(js,/Possível duplicado/);assert.match(js,/Pronto para importar/);assert.match(js,/parsed\.filter\(row=>row\.state==='ready'\)/)});
test('leitor encontra o cabeçalho mesmo no modelo formatado',()=>{assert.match(js,/headerIndex=matrix\.findIndex/);assert.match(js,/index<12/);assert.match(js,/matrix\.slice\(headerIndex\+1\)/)});
test('importação cadastra em lotes e entra como mapeado',()=>{assert.match(js,/commercial_prospects/);assert.match(js,/offset\+=100/);assert.match(js,/stage:'mapped'/)});
test('arquivos da importação são publicados na plataforma',()=>{assert.match(html,/commercial-import\.css/);assert.match(html,/commercial-import\.js/);assert.match(workflow,/commercial-import\.js commercial-import\.css/)});

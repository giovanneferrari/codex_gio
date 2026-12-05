const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const code = fs.readFileSync('eventos-proposta/analytics.js','utf8');
function setup(config = {measurementId:'G-TEST123', configureHere:true}) {
  const calls=[],listeners={},windowEvents={},items=new Map();
  const window={RITO_ANALYTICS:config,gtag:(...args)=>calls.push(args),addEventListener:(name,fn)=>windowEvents[name]=fn,requestAnimationFrame:fn=>fn(),scrollY:0,innerHeight:600};
  const context={window,location:{pathname:'/eventos/'},document:{documentElement:{scrollHeight:2400},addEventListener:(name,fn)=>listeners[name]=fn},sessionStorage:{getItem:key=>items.get(key),setItem:(key,value)=>items.set(key,value),removeItem:key=>items.delete(key)}};
  return {calls,listeners,windowEvents,items,window,run:()=>vm.runInNewContext(code,context)};
}
test('one GA config per page; custom events routed only to selected GA4',()=>{
  const b=setup();b.run();b.run();assert.equal(b.calls.length,1);assert.equal(b.calls[0][0],'config');
  b.window.RitoAnalytics.track('whatsapp_click',{action_id:'lead-whatsapp',section_id:'contato'});
  assert.equal(b.calls[1][2].send_to,'G-TEST123');
  assert.equal(b.calls.filter(x=>x[1]==='page_view').length,0);
});
test('no GA ID means no fake collection; GTM-managed mode skips config',()=>{
  const b=setup({measurementId:''});b.run();assert.equal(b.window.RitoAnalytics.track('generate_lead'),false);assert.equal(b.calls.length,0);
  const c=setup({measurementId:'G-TEST123',configureHere:false});c.run();assert.equal(c.calls.length,0);c.window.RitoAnalytics.track('cta_click');assert.equal(c.calls.length,1);
});
test('allowlist removes personal fields, dates and full WhatsApp destination',()=>{
  const b=setup();b.run();b.window.RitoAnalytics.track('cta_click',{action_id:'safe',email:'test@example.com',phone:'11999999999',date:'2027-01-01',link_url:'https://wa.me/123?text=private',section_id:'bad@email.com'});
  const p=b.calls[1][2];assert.deepEqual(Object.keys(p).sort(),['action_id','page_path','send_to']);
  assert.equal(JSON.stringify(p).includes('private'),false);
});
test('WhatsApp click is separate from lead and does not leak URL text',()=>{
  const b=setup();b.run();const element={disabled:false,dataset:{trackId:'footer_whatsapp'},closest:selector=>selector==='footer'?{}:null,getAttribute:()=> 'https://wa.me/123?text=Private%20name'};
  b.listeners.click({target:{closest:()=>element}});
  assert.equal(b.calls[1][1],'whatsapp_click');assert.equal(JSON.stringify(b.calls).includes('Private'),false);
});
test('GA confirmed lead is deduplicated independently of Google Ads',()=>{
  const b=setup();b.run();const success={id:'4d452bf0-95c2-47af-8223-89c807a77b14',at:Date.now(),source:'/eventos/'};
  b.items.set('rito-ads-conversion:'+success.id,'queued');b.window.RitoAnalytics.lead(success);b.window.RitoAnalytics.lead(success);
  assert.equal(b.calls.filter(x=>x[1]==='generate_lead').length,1);
  b.window.RitoAnalytics.lead({...success,at:Date.now()-1800001});assert.equal(b.calls.length,2);
});
test('all static action buttons and links have identifiers, both forms have qualifying fields',()=>{
  for(const path of ['eventos/index.html','eventos-proposta/index.html','obrigado/index.html']) {
    const html=fs.readFileSync(path,'utf8');
    for(const tag of html.matchAll(/<(?:a|button)\b[^>]*>/g)) assert.ok(tag[0].includes('data-track-id='),path+': '+tag[0]);
    if(!path.startsWith('obrigado')) for(const field of ['eventType','people','date','dateUnknown']) assert.ok(html.includes('name="'+field+'"'));
  }
});
test('scroll thresholds fire once each rather than each scroll pixel',()=>{
  const b=setup();b.run();b.windowEvents.scroll();b.window.scrollY=1800;b.windowEvents.scroll();b.windowEvents.scroll();
  assert.deepEqual(b.calls.filter(x=>x[1]==='scroll_depth').map(x=>x[2].scroll_percent),['25','50','75','90']);
});
test('field focus, completion and validation never transmit typed values',()=>{
  const b=setup();b.run();const input={name:'email',value:'secret@example.com',validity:{valid:true},closest:selector=>selector==='#event-lead'?{}:null};
  b.listeners.focusin({target:input});b.listeners.focusin({target:input});b.listeners.change({target:input});b.listeners.invalid({target:input});
  assert.equal(b.calls.filter(x=>x[1]==='lead_field_focus').length,1);assert.equal(b.calls.filter(x=>x[1]==='lead_field_complete').length,1);
  assert.equal(JSON.stringify(b.calls).includes('secret@example.com'),false);
});
test('confirmed submissions suppress exit hints; incomplete form records exit signal',()=>{
  const b=setup();b.run();b.listeners.input({target:{name:'name',closest:()=>({})}});b.windowEvents.pagehide();
  assert.equal(b.calls.filter(x=>x[1]==='lead_form_exit').length,1);
  const c=setup();c.run();c.listeners.input({target:{name:'name',closest:()=>({})}});c.window.RitoAnalytics.formConfirmed();c.windowEvents.pagehide();
  assert.equal(c.calls.filter(x=>x[1]==='lead_form_exit').length,0);
});
test('carousel movement requires a real gesture; one event per gesture',()=>{
  const b=setup();b.run();assert.equal(b.calls.length,1);
  const rail={matches:s=>s==='.clients-grid',closest:()=>({id:'clientes'})};
  b.listeners.pointerdown({pointerId:1,clientX:100,clientY:50,target:{closest:()=>rail}});
  for(const x of [90,60,50]) b.listeners.pointermove({pointerId:1,clientX:x,clientY:50});
  assert.equal(b.calls.filter(x=>x[1]==='clients_swipe').length,1);
});

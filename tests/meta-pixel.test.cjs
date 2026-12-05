const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const code=fs.readFileSync('eventos-proposta/meta-pixel.js','utf8');
const lead=()=>({id:'4d452bf0-95c2-47af-8223-89c807a77b14',at:Date.now(),source:'/eventos/'});
function setup(path='/eventos/',existing=true) {
 const calls=[],scripts=[],listeners={},items=new Map();
 const window=existing?{fbq:(...args)=>calls.push(args)}:{};
 const context={window,location:{pathname:path},document:{head:{appendChild:s=>scripts.push(s)},createElement:()=>({}),addEventListener:(name,fn)=>listeners[name]=fn},sessionStorage:{getItem:key=>items.get(key),setItem:(key,value)=>items.set(key,value),removeItem:key=>items.delete(key)}};
 return {calls,scripts,listeners,items,window,context,run:()=>vm.runInNewContext(code,context)};
}
test('one initialization and PageView; reuse existing Meta loader',()=>{
 const b=setup();b.run();b.run();assert.equal(b.scripts.length,0);
 assert.equal(b.calls.filter(c=>c[0]==='init').length,1);assert.equal(b.calls.filter(c=>c[2]==='PageView').length,1);
 assert.equal(b.calls[0][1],'autoConfig');assert.equal(b.calls[0][2],false);assert.equal(b.calls[1].length,2);
});
test('bootstrap queues commands until the asynchronous Meta library loads',()=>{
 const b=setup('/eventos/',false);b.run();b.run();assert.equal(b.scripts.length,1);
 assert.equal(b.scripts[0].src,'https://connect.facebook.net/en_US/fbevents.js');assert.equal(b.window.fbq.queue.length,3);
});
test('confirmed lead is independent from GA/Ads, deduplicated, with stable eventID',()=>{
 const b=setup('/obrigado/');b.run();const s=lead();b.window.RitoMeta.lead(s);b.window.RitoMeta.lead(s);
 const events=b.calls.filter(c=>c[2]==='Lead');assert.equal(events.length,1);assert.equal(events[0][1],'1166930612487727');assert.equal(events[0][4].eventID,'rito-lead-'+s.id);
});
test('direct thank-you view, expired markers and unknown origins produce no Lead',()=>{
 const b=setup('/obrigado/');b.run();
 for(const s of [null,{...lead(),at:Date.now()-1800001},{...lead(),id:'bad'},{...lead(),at:Date.now()+99999},{...lead(),source:'/other/'}]) b.window.RitoMeta.lead(s);
 assert.equal(b.calls.filter(c=>c[2]==='Lead').length,0);
});
test('WhatsApp click sends separate custom intention, never Lead or private URL',()=>{
 const b=setup();b.run();const target={closest:()=>({dataset:{trackId:'lead-whatsapp'},getAttribute:()=> 'https://wa.me/123?text=Private%20contact'})};
 b.listeners.click({target});b.listeners.click({target});assert.equal(b.calls.filter(c=>c[2]==='WhatsAppClick').length,2);assert.equal(b.calls.filter(c=>c[2]==='HighIntent').length,1);assert.equal(b.calls.filter(c=>c[2]==='Lead').length,0);assert.equal(JSON.stringify(b.calls).includes('Private'),false);
});
test('requires valid name, email and phone; progress does not contain field data',()=>{
 const b=setup();b.run();const fields={name:{value:'Private Name',validity:{valid:true}},email:{value:'private@example.com',validity:{valid:true}},phone:{value:'123',validity:{valid:true}}};
 const target={closest:()=>({elements:{namedItem:name=>fields[name]}})};
 b.listeners.change({target});assert.equal(b.calls.filter(c=>c[2]==='HighIntent').length,0);
 fields.phone.value='11999999999';b.listeners.change({target});b.listeners.change({target});
 assert.equal(b.calls.filter(c=>c[2]==='HighIntent').length,1);assert.equal(b.calls.filter(c=>c[2]==='FormProgress').length,1);assert.equal(JSON.stringify(b.calls).includes('private@example.com'),false);
});
test('does not install on administrative/unrelated pages',()=>{const b=setup('/plataforma/');b.run();assert.equal(b.calls.length,0);assert.equal(b.window.RitoMeta,undefined)});
test('confirmed lead does not queue if deduplication storage fails',()=>{
 const b=setup('/obrigado/');b.context.sessionStorage.setItem=()=>{throw Error('blocked')};b.run();b.window.RitoMeta.lead(lead());assert.equal(b.calls.filter(c=>c[2]==='Lead').length,0);
});

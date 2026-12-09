const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('eventos-proposta/lead-form.js','utf8');
function setup(proposal=false) {
  const listeners={},fields={date:{value:'2027-02-21'},dateUnknown:{checked:false},people:{value:'75'}};
  const dateEvents={},status={},button={},note={},estimate={},whatsapp={addEventListener(){}};
  fields.dateUnknown.addEventListener=(name,fn)=>dateEvents[name]=fn;
  const phoneEvents={};
  fields.phone={value:'11999999999',selectionStart:11,selectionEnd:11,addEventListener:(name,fn)=>phoneEvents[name]=fn,setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end;},setRangeText(text,start,end){this.value=this.value.slice(0,start)+text+this.value.slice(end);this.selectionStart=this.selectionEnd=start+text.length;},dispatchEvent(){phoneEvents.input();}};
  const form={elements:fields,reportValidity:()=>true,querySelector:s=>s==='.lead-status'?status:s==='[type="submit"]'?button:note,addEventListener:(name,fn)=>{const previous=listeners[name];listeners[name]=previous?(...args)=>{previous(...args);fn(...args);}:fn;}};
  const range=proposal?{value:'40'}:null, destinations=[],sent=[],events=[],openAiEvents=[];
  const pricing={addEventListener(){}};
  const context={document:{querySelector:s=>s==='#event-lead'?form:s==='.lead-whatsapp'?whatsapp:s==='#lead-estimate'?estimate:s==='#people-range'?range:s==='.pricing-controls'?(proposal?pricing:null):s==='[name="drinks"]:checked'?{value:'3'}:s==='#include-cookies'?{checked:true}:s==='#price-total'?{textContent:'R$ 1.680,00'}:null},window:{RITO_LEADS:{endpoint:'https://example.com/lead'},RitoAnalytics:{track:(...args)=>events.push(args)},oaiq:(...args)=>openAiEvents.push(args)},crypto:{randomUUID:()=> '4d452bf0-95c2-47af-8223-89c807a77b14'},FormData:class{constructor(){return [['name','Teste'],['phone',fields.phone.value],['email','test@example.com'],['date',fields.date.value],['people',fields.people.value],['eventType','casamento']]}},location:{pathname:proposal?'/eventos-proposta/':'/eventos/',assign:p=>destinations.push(p)},sessionStorage:{setItem(){}},AbortSignal,Event,fetch:async(_url,options)=>{sent.push(JSON.parse(options.body));return {ok:true,json:async()=>({ok:true,id:'4d452bf0-95c2-47af-8223-89c807a77b14'})}}};
  vm.runInNewContext(source,context);
  return {fields,listeners,dateEvents,phoneEvents,context,sent,events,openAiEvents,destinations};
}
test('first form interaction starts OpenAI checkout only once',()=>{
  const b=setup();b.listeners.input();b.listeners.input();
  assert.equal(b.openAiEvents.length,1);
  assert.equal(b.openAiEvents[0][0],'measure');
  assert.equal(b.openAiEvents[0][1],'checkout_started');
  assert.equal(b.openAiEvents[0][2].type,'contents');
  assert.equal(b.openAiEvents[0][2].contents.length,1);
  assert.equal(b.openAiEvents[0][2].contents[0].id,'event_quote');
});
test('portfolio sends occasion, date and estimated people to backend',async()=>{
  const b=setup();await b.listeners.submit({preventDefault(){}});
  assert.equal(b.sent[0].people,75);assert.equal(b.sent[0].date,'2027-02-21');assert.equal(b.sent[0].eventType,'casamento');assert.equal(b.sent[0].quote,null);
  assert.deepEqual(b.destinations,['/obrigado/']);assert.equal(b.events.some(x=>x[0]==='generate_lead'),false);
});
test('unknown date removes requirement and sends empty date',async()=>{
  const b=setup();b.fields.dateUnknown.checked=true;b.dateEvents.change();
  assert.equal(b.fields.date.required,false);assert.equal(b.fields.date.disabled,true);
  await b.listeners.submit({preventDefault(){}});assert.equal(b.sent[0].date,'');
});
test('proposal keeps people synchronized with simulation',async()=>{
  const b=setup(true);assert.equal(b.fields.people.value,40);assert.equal(b.fields.people.readOnly,true);
  await b.listeners.submit({preventDefault(){}});assert.equal(b.sent[0].people,40);assert.equal(b.sent[0].quote.people,40);
});
test('failed backend never navigates or generates lead',async()=>{
  const b=setup();b.context.fetch=async()=>({ok:false,json:async()=>({ok:false})});
  await b.listeners.submit({preventDefault(){}});assert.equal(b.destinations.length,0);assert.ok(b.events.some(x=>x[0]==='lead_form_error'));assert.equal(b.events.some(x=>x[0]==='generate_lead'),false);
});
test('WhatsApp input removes letters and formatting without losing cursor position',()=>{
 const b=setup(),phone=b.fields.phone;phone.value='11a99-88';phone.selectionStart=5;b.phoneEvents.input();
 assert.equal(phone.value,'119988');assert.equal(phone.selectionStart,4);
});
test('pasting a formatted international WhatsApp preserves all digits',()=>{
 const b=setup(),phone=b.fields.phone;phone.value='';phone.selectionStart=phone.selectionEnd=0;let prevented=false;
 b.phoneEvents.paste({clipboardData:{getData:()=>'+55 (11) 93923-1018'},preventDefault(){prevented=true}});
 assert.equal(prevented,true);assert.equal(phone.value,'5511939231018');
});
test('WhatsApp paste replaces selected text and respects the digit limit',()=>{
 const b=setup(),phone=b.fields.phone;phone.selectionStart=phone.selectionEnd=11;
 b.phoneEvents.paste({clipboardData:{getData:()=>'123456789'},preventDefault(){}});assert.equal(phone.value.length,15);
 phone.selectionStart=0;phone.selectionEnd=15;
 b.phoneEvents.paste({clipboardData:{getData:()=>'letters only'},preventDefault(){}});assert.equal(phone.value,'');
});

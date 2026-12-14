const db=window.supabase.createClient('https://wmsrwvlhivuycqmzjeea.supabase.co','sb_publishable_JCXBiV2IJJbQUsqLMVZcLg_oRpUrUuG');
const authorizationId=new URLSearchParams(location.search).get('authorization_id');
const statusEl=document.querySelector('#status'),loginEl=document.querySelector('#login'),consentEl=document.querySelector('#consent'),errorEl=document.querySelector('#error');
const fail=message=>{errorEl.textContent=message;statusEl.hidden=true};
async function showConsent(){
  errorEl.textContent='';
  const {data:{user}}=await db.auth.getUser();
  if(!user){statusEl.hidden=true;loginEl.hidden=false;return}
  if((user.email||'').toLowerCase()!=='comercial.ia@ritocafe.shop'){
    await db.auth.signOut();
    fail('Somente a identidade Diretor Comercial IA pode autorizar esta integração.');
    loginEl.hidden=false;return;
  }
  const {data,error}=await db.auth.oauth.getAuthorizationDetails(authorizationId);
  if(error)throw error;
  const details=data||{};
  document.querySelector('#client').textContent=details.client?.name||details.client_name||'ChatGPT';
  statusEl.hidden=true;loginEl.hidden=true;consentEl.hidden=false;
}
async function decide(approve){
  document.querySelector('#approve').disabled=true;document.querySelector('#deny').disabled=true;
  const action=approve?'approveAuthorization':'denyAuthorization';
  const {data,error}=await db.auth.oauth[action](authorizationId);
  if(error)throw error;
  location.assign(data.redirect_url);
}
loginEl.addEventListener('submit',async event=>{
  event.preventDefault();errorEl.textContent='';
  const {error}=await db.auth.signInWithPassword({email:'comercial.ia@ritocafe.shop',password:document.querySelector('#password').value});
  if(error){fail('Não foi possível autenticar. Confira a senha.');return}
  await showConsent().catch(error=>fail(error.message));
});
document.querySelector('#approve').addEventListener('click',()=>decide(true).catch(error=>fail(error.message)));
document.querySelector('#deny').addEventListener('click',()=>decide(false).catch(error=>fail(error.message)));
if(!authorizationId)fail('Solicitação OAuth inválida: authorization_id ausente.');
else showConsent().catch(error=>fail(error.message));

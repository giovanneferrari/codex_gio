(()=>{
const host=$('#comercial');if(!host)return;
const actions=host.querySelector('.crm-heading-actions'),importButton=$('#importProspectsBtn'),newButton=$('#newProspectBtn');
const button=document.createElement('button');button.type='button';button.id='exportCommercialPipeline';button.className='secondary crm-export-button';button.textContent='↓ Exportar pipeline';
const sheetMenu=document.createElement('details');sheetMenu.className='crm-sheet-menu';sheetMenu.innerHTML='<summary aria-label="Abrir opções de planilha">↕ Planilhas <span aria-hidden="true">⌄</span></summary><div class="crm-sheet-menu-options"></div>';
actions.insertBefore(sheetMenu,newButton);const sheetOptions=sheetMenu.querySelector('.crm-sheet-menu-options');
if(importButton){importButton.textContent='↑ Importar planilha';importButton.className='crm-sheet-menu-item';sheetOptions.appendChild(importButton)}
button.className='crm-sheet-menu-item';sheetOptions.appendChild(button);

const prospectStages={mapped:'Mapeado',contacted:'Contatado',replied:'Respondeu',visit:'Visita agendada',proposal:'Proposta enviada',confirmed:'Evento confirmado',client:'Cliente',paused:'Retomar depois',lost:'Descartado'};
const eventStages={new:'Contato realizado',assessment:'Retorno recebido',proposal:'Proposta enviada',confirmed:'Proposta fechada',completed:'Formalização',lost:'Não aprovado',cancelled:'Cancelado'};
const columns=['tipo','oportunidade','foi_abordado','etapa','contato','telefone_ou_email','instagram','segmento_ou_formato','cidade_ou_local','data_do_evento','proxima_acao','data_da_proxima_acao','origem','observacoes'];
const clean=value=>String(value??'').replace(/\r?\n/g,' ').trim();
function csvCell(value){let text=clean(value);if(/^[=+\-@]/.test(text))text="'"+text;return `"${text.replace(/"/g,'""')}"`}
function prospects(){return (Array.isArray(PROSPECTS)?PROSPECTS:[]).map(item=>({
 tipo:'Estabelecimento',oportunidade:item.company_name,foi_abordado:item.stage==='mapped'?'Não':'Sim',etapa:prospectStages[item.stage]||item.stage,
 contato:item.contact_name,telefone_ou_email:item.phone,instagram:item.instagram,segmento_ou_formato:item.segment,
 cidade_ou_local:[item.address,item.city].filter(Boolean).join(' · '),data_do_evento:'',proxima_acao:item.next_action,
 data_da_proxima_acao:item.next_action_on,origem:item.source,observacoes:item.notes
}))}
function events(){return (window.RitoCommercialEvents?.getRows?.()||[]).map(item=>({
 tipo:'Evento pontual',oportunidade:item.title,foi_abordado:'Sim',etapa:item.schedule_event_id?(item.event_date&&item.event_date<localDate(new Date())?'Realizado':'Enviado à Agenda'):(eventStages[item.stage]||item.stage),
 contato:item.contact_name,telefone_ou_email:item.phone,instagram:'',segmento_ou_formato:item.service_format,
 cidade_ou_local:item.location,data_do_evento:item.event_date,proxima_acao:item.next_action,
 data_da_proxima_acao:item.next_action_on,origem:'',observacoes:item.notes
}))}
function exportPipeline(){
 const rows=[...prospects(),...events()].sort((a,b)=>a.tipo.localeCompare(b.tipo,'pt-BR')||a.oportunidade.localeCompare(b.oportunidade,'pt-BR'));
 if(!rows.length)return toast('Não há oportunidades para exportar.');
 const csv='\uFEFF'+[columns.join(','),...rows.map(row=>columns.map(column=>csvCell(row[column])).join(','))].join('\r\n');
 const blob=new Blob([csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),link=document.createElement('a');
 link.href=url;link.download=`pipeline-comercial-${localDate(new Date())}.csv`;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 toast(`${rows.length} oportunidades exportadas para análise.`);
}
button.onclick=exportPipeline;
sheetOptions.addEventListener('click',event=>{if(event.target.closest('button'))sheetMenu.open=false});
document.addEventListener('click',event=>{if(sheetMenu.open&&!sheetMenu.contains(event.target))sheetMenu.open=false});
document.addEventListener('keydown',event=>{if(event.key==='Escape')sheetMenu.open=false});
window.RitoCommercialExport={buildRows:()=>[...prospects(),...events()],columns,csvCell};
})();

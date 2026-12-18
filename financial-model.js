(function(root){
 const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
 const contributionCategories=new Set(['aporte','aportes','capital social','integralizacao de capital']);
 function isCapitalContribution(entry){return entry?.source_type==='contribution'||contributionCategories.has(normalize(entry?.category))}
 function operatingEntries(entries=[]){return entries.filter(entry=>!isCapitalContribution(entry))}
 const api={isCapitalContribution,operatingEntries};
 if(typeof module==='object'&&module.exports)module.exports=api;else root.RitoFinancial=api;
})(typeof window==='undefined'?globalThis:window);

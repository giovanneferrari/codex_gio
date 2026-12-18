const test=require('node:test'),assert=require('node:assert/strict'),model=require('../financial-model.js');

test('aporte fica fora do faturamento e lucro operacional',()=>{
 const rows=[
  {id:'sale',entry_type:'income',category:'Vendas',amount:1200},
  {id:'capital',entry_type:'income',category:'Aporte',amount:5000},
  {id:'cost',entry_type:'expense',category:'Insumos',amount:300},
 ];
 assert.deepEqual(model.operatingEntries(rows).map(item=>item.id),['sale','cost']);
 assert.equal(model.isCapitalContribution(rows[1]),true);
});

test('identifica variações seguras de aporte sem confundir receitas comuns',()=>{
 assert.equal(model.isCapitalContribution({category:'Integralização de capital'}),true);
 assert.equal(model.isCapitalContribution({category:'APORTES'}),true);
 assert.equal(model.isCapitalContribution({category:'Evento com aporte do parceiro'}),false);
 assert.equal(model.isCapitalContribution({category:'Vendas',description:'aporte extra'}),false);
});

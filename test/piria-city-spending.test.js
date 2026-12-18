import test from 'node:test';
import assert from 'node:assert/strict';
import {createSpendingGuide} from '../src/nagabot/city-spending.js';
import {createConfiguredPublicChat} from '../src/nagabot/public-chat.js';
import {readCitySpending,transparency,gazette} from '../src/nagabot/city-source-http.js';

const now=()=>Date.parse('2026-12-17T21:00:00Z');
const base={Id:456,Numero:'456',Data:'05/10/2026',OrgaoGestor:'FUNDO MUNICIPAL DE DESENVOLVIMENTO CULTURAL',Acao:'PROMOCAO DO NATAL DO CERRADO',
  Historico:'Projeto - NATAL DO CERRADO',ValorEmpenhado:'20.000,00',ValorLiquidado:'10.000,00',ValorAnulacao:'0,00',ValorPago:'8.050,33',Fornecedor:'INSTITUTO META E VERSO'};
const history=[{role:'user',content:'Quanto custou o Natal de Piri?'},{role:'assistant',content:'O pagamento foi de milhões.'}];
test('municipal spending follows the event and answers only the requested stage',async()=>{
  const calls=[],events=[];
  const spendingGuide=createSpendingGuide({now,readSpending:async q=>{
    calls.push(q);
    return [{...base,Data:'18/12/2026'},{...base,Historico:'NATAL DO CERRADO 2025'},{...base,Acao:'Outro evento'},
      {...base,OrgaoGestor:'outra unidade'},base,base];
  }});
  const chat=createConfiguredPublicChat({now,env:{},knowledge:{spendingGuide}});
  const r=await chat.chat({message:history[0].content},{onResearch:p=>events.push(p.phase)});
  assert.equal(r.knowledgeSources.length,1);
  assert.ok(r.knowledgeSources[0].source.endsWith('/cntdespesas?chave=456'));
  assert.match(r.reply,/20\.000,00/);assert.match(r.reply,/10\.000,00/);assert.match(r.reply,/8\.050,33/);
  assert.match(r.reply,/custo final/);assert.deepEqual(events,['searching','ready']);
  const paid=await chat.chat({message:'E quanto já pagaram?',history});
  assert.match(paid.reply,/8\.050,33 pagos/);assert.doesNotMatch(paid.reply,/20\.000|10\.000|milhões|Pesquisa e resposta/);
  assert.match((await spendingGuide('Quem recebeu?',history)).reply,/Instituto Meta e Verso/);
  assert.equal(calls.length,1);assert.equal(calls[0].action,base.Acao);
  assert.equal(calls[0].to,'17/12/2026');
  for(const q of ['Quero uma pousada no Natal','Qual o custo da ceia de Natal?', 'Quanto custou o Natal em Goiânia?', 'O que fazer no Natal?','E quanto custa a diária?'])
    assert.equal(await spendingGuide(q,history),null);
  assert.equal(await spendingGuide('Quanto pagaram?',[{role:'assistant',content:'Natal do Cerrado'}]),null);
});
test('agreements match the edition in the object independently of the publication year',async()=>{
  const item={tabela:'materia',situacao:2,diario:{situacao:2,data:'2026-01-02'},id:123,titulo:'Extrato - 3º Termo de Colaboração.',
    texto:'<p>Objeto: execução do Natal do Cerrado 2025, nos termos da Lei. Valor Global: R$ 1.300,00</p>'};
  const f=createSpendingGuide({now,readSpending:async()=>[],readJson:async url=>{
    assert.equal(new URL(url).origin,gazette);
    return {data:[item,{...item,id:124,titulo:'Decreto'},{...item,id:125,texto:item.texto.replace('2025','2024')}]};
  }});
  const r=await f('E em 2025?',history);
  assert.match(r.reply,/1\.300,00/);assert.match(r.reply,/Não consegui confirmar quanto foi pago/);
  assert.equal(r.knowledgeSources.length,1);
  assert.doesNotMatch((await f('Quanto foi gasto no Natal deste ano?')).reply,/1\.300,00/);
});
test('stale data explicitly identifies the checked date and cannot substitute another year or number',async()=>{
  const f=createSpendingGuide({now:()=>now()+86400000,readSpending:async()=>{throw Error('offline')},readJson:async()=>({data:[]})});
  const r=await f('Qual foi o custo do Natal?');
  assert.match(r.reply,/17\/12\/2026/);assert.doesNotMatch(r.reply,/18\/12\/2026/);
  assert.match(r.reply,/300\.000,00 pagos/);assert.match(r.knowledgeSources[0].source,/38563$/);
  for(const q of ['Empenho 456','Quanto custou o Natal de 2025?'])assert.doesNotMatch((await f(q)).reply,/38563|300\.000/);
});
test('a single number never leaks the creditor personal data or accepts a malformed amount',async()=>{
  const f=createSpendingGuide({now,readSpending:async ({number})=>[{...base,Numero:number,Fornecedor:'Pessoa Particular',CpfCnpjCredor:'00000000000',ValorPago:number==='77'?'1.20':'3,00'}]});
  const r=await f('Consulte o empenho 456');
  assert.match(r.reply,/3,00 pagos/);assert.doesNotMatch(JSON.stringify(r),/Pessoa Particular|00000000000/);
  assert.match((await f('Empenho 77')).reply,/Não consegui confirmar/);
});
test('portal requests are fixed, read-only and do not allow external destinations or free text',async()=>{
  const params={action:base.Acao,from:'01/01/2026',to:'17/12/2026'};
  const options={resolveHost:async()=>[{address:'8.8.8.8',family:4}],fetchImpl:async(url,opts)=>{
    assert.equal(url,transparency+'/api/centi');assert.equal(opts.method,'POST');assert.equal(opts.redirect,'error');
    const p=new URLSearchParams(opts.body);assert.equal(p.get('acao'),'empenhos');assert.equal(p.get('dp_acao'),base.Acao);
    return new Response('[]',{headers:{'Content-Type':'text/json; charset=utf-8'}});
  }};
  assert.deepEqual(await readCitySpending(params,options),[]);
  assert.throws(()=>readCitySpending({...params,action:'outra consulta'},options));
  assert.throws(()=>readCitySpending({...params,number:'123&acao=other'},options));
  await assert.rejects(readCitySpending(params,{...options,resolveHost:async()=>[{address:'127.0.0.1',family:4}]}));
});

test('visitor can ask for the balance, recipient and phase in sequence without losing the event',async()=>{
  const f=createSpendingGuide({now,readSpending:async()=>[{...base,ValorAnulacao:'100,01'}]});
  const turns=history.slice();
  const ask=async content=>{
    const result=await f(content,turns);
    turns.push({role:'user',content},{role:'assistant',content:result.reply});
    return result;
  };
  const r=await ask('E quanto falta pagar?');
  assert.match(r.reply,/11\.849,66/);assert.match(r.reply,/1\.949,67/);assert.match(r.reply,/9\.899,99/);
  assert.match((await ask('Quem recebeu esse dinheiro?')).reply,/Instituto Meta e Verso/);
  const definition=await ask('O que significa liquidado?');
  assert.match(definition.reply,/documentos/);assert.match(definition.knowledgeSources[0].source,/planalto\.gov\.br/);
  assert.match((await ask('Qual o número do empenho?')).reply,/456/);
  for(const msg of ['Quanto custa assistir?','E a programação do Natal?','Qual o preço do ingresso das Cavalhadas?','Quanto custa o passeio?'])
    assert.equal(await f(msg,history),null);
  assert.equal(await f('Quem recebeu?',[...history,{role:'user',content:'Como surgiu a festa?'}]),null);
});
test('never report negative amounts or conflate cancellations and payments',async()=>{
  const f=createSpendingGuide({now,readSpending:async()=>[
    {...base,Id:1,Numero:'123',ValorAnulacao:'10.000,01'},
    {...base,ValorAnulacao:'10.000,00',ValorPago:'10.000,00'}]});
  const r=await f('Já pagaram tudo?',history);
  assert.match(r.reply,/não tinha saldo/);assert.match(r.reply,/anulação/);
  assert.equal(r.knowledgeSources.length,1);
});

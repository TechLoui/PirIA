import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemoryRepository} from '../src/nagabot/repository.js';
import {createCityResearch,cityResearchTopic} from '../src/nagabot/city-research.js';
import {createCityKnowledge} from '../src/nagabot/city-knowledge.js';
import {readCitySourceJson} from '../src/nagabot/city-source-http.js';
import {createConfiguredPublicChat} from '../src/nagabot/public-chat.js';
import {createMemoryPublicChatBudget} from '../src/nagabot/public-chat-budget.js';
import {cityReferenceIntent} from '../src/nagabot/city-reference-intent.js';
import {createNagabotApp} from '../src/nagabot/app.js';
import {createVault} from '../src/nagabot/vault.js';
import {randomBytes} from 'node:crypto';
import {consistentCitySources} from '../src/nagabot/city-source-consistency.js';

const now=()=>Date.parse('2026-12-14T15:00:00Z');
const question='Quem foi Joaquim Alves de Oliveira em Pirenópolis?';
function sourceFixture({repository=createMemoryRepository(),clock=now}={}){
  const reads=[];
  const readJson=async value=>{
    const url=new URL(value);reads.push(url);
    if(url.hostname==='pirenopolis.go.leg.br')return [];
    if(url.pathname.endsWith('/search'))return [{id:10,title:'Joaquim Alves de Oliveira',url:'https://pirenopolis.go.gov.br/joaquim-alves/',_links:{self:[{href:'https://pirenopolis.go.gov.br/wp-json/wp/v2/pages/10'}]}}];
    return {id:10,title:{rendered:'Joaquim Alves de Oliveira'},content:{rendered:'<p>Joaquim Alves de Oliveira foi um comerciante da antiga Meia Ponte, hoje Pirenópolis, e ficou conhecido pela atividade econômica na região.</p><p>Esta é uma página pública institucional para o teste isolado.</p>'},link:'https://pirenopolis.go.gov.br/joaquim-alves/',modified:'2026-10-01T12:00:00'};
  };
  return {repository,readJson,reads,research:createCityResearch({repository,readJson,now:clock})};
}
test('A private ambassador preview can research a topic without populating public knowledge',async()=>{
  const f=sourceFixture();
  const result=await f.research.preview({query:question});
  assert.equal(result.status,'researched');assert.ok(f.reads.length>0);
  assert.match(result.facts[0].source,/pirenopolis.go.gov.br/);
  assert.ok(!await f.repository.getCityResearchRecord(cityResearchTopic(question).id));
});
test('public local topics never export private data, commercial facts or arbitrary URLs',()=>{
  assert.ok(cityResearchTopic(question));
  for(const query of ['Pesquise meu CPF 123.456.789-00 em Pirenópolis','Quem é o prefeito de Piri? Meu email é pessoa@example.com','Qual o telefone do prefeito em Pirenópolis?','Quero reservar na Vila Rica','Onde comer em Piri?','Qual pousada em Piri?','Veja https://localhost em Pirenópolis','Qual o parentesco da família em Pirenópolis?'])assert.equal(cityResearchTopic(query),null,query);
  const topic=cityResearchTopic(question);assert.equal(topic.topic,'joaquim alves oliveira');assert.ok(!topic.topic.includes('Quem'));
  for(const message of ['Quais cachoeiras posso conhecer em Pirenópolis?','O que fazer em Piri?','Quais bares em Piri?','Quero um passeio em Pirenópolis','Qual restaurante em Pirenópolis?'])assert.equal(cityReferenceIntent({message}).isCityQuestion,false,message);
});
test('research reads actual official content, stores source excerpts and reuses them after service restart',async()=>{
  const f=sourceFixture(),first=await f.research.research({query:question});assert.equal(first.status,'researched');assert.equal(first.facts.length,1);
  assert.match(first.facts[0].source,/Prefeitura.*https:\/\/pirenopolis.go.gov.br\/joaquim-alves\//);assert.match(first.facts[0].content,/trecho extraído, não revisão editorial/);
  assert.equal(f.reads.length,3);assert.ok(!f.reads.some(url=>url.href.includes('Quem')));
  const restarted=createCityResearch({repository:f.repository,now,readJson:()=>{throw new Error('must reuse persisted sources');}});
  assert.equal((await restarted.research({query:question})).status,'reused');
  const library=createCityKnowledge({research:restarted,now,records:[]});assert.equal((await library.publicKnowledge({query:question}))[0].id,first.facts[0].id);
  const row=await f.repository.getCityResearchRecord(cityResearchTopic(question).id);
  assert.ok(!JSON.stringify(row).includes(question));assert.ok(!JSON.stringify(row).includes('role'));assert.equal(row.facts.length,1);
});
test('research coalesces identical concurrent requests, expiry refreshes and revocation survives another search',async()=>{
  let clock=now();const f=sourceFixture({clock:()=>clock});
  const [a,b]=await Promise.all([f.research.research({query:question}),f.research.research({query:question})]);assert.deepEqual(a,b);assert.equal(f.reads.length,3);
  clock+=7*86400000;assert.deepEqual(await f.research.publicKnowledge({query:question}),[]);
  assert.equal((await f.research.research({query:question})).status,'researched');assert.equal(f.reads.length,6);
  await f.repository.putUser('root',{status:'active',platformRole:'superadmin',memberships:{}});
  await f.repository.putUser('tenant',{status:'active',platformRole:'tenant',memberships:{}});
  const row=await f.repository.getCityResearchRecord(cityResearchTopic(question).id);
  await assert.rejects(()=>f.research.revokeAdmin('tenant',row.id,{expectedRevision:row.revision,note:'Teste'}),{code:'superadmin_required'});
  await assert.rejects(()=>f.research.revokeAdmin('root',row.id,{expectedRevision:'stale',note:'Teste'}),{code:'CITY_RESEARCH_CONFLICT'});
  await f.research.revokeAdmin('root',row.id,{expectedRevision:row.revision,note:'Fonte contestada no teste'});
  assert.deepEqual(await f.research.publicKnowledge({query:question}),[]);assert.equal(await f.research.current(a.facts.map(row=>row.id)),false);
  assert.equal((await f.research.research({query:question})).status,'revoked');assert.equal(f.reads.length,6);
});
test('search snippets, a different date or mayor and untrusted self links cannot become learned facts',async()=>{
  const repository=createMemoryRepository();let unsafe=0;
  const research=createCityResearch({repository,now,readJson:async value=>{
    const url=new URL(value);if(url.hostname==='pt.wikipedia.org')return {query:{pages:[]}};
    if(url.pathname.endsWith('search'))return [{id:1,title:'Primeiro prefeito de Pirenópolis',url:'https://pirenopolis.go.gov.br/prefeito/',_links:{self:[{href:'https://pirenopolis.go.gov.br/wp-json/wp/v2/pages/1'}]}},{id:2,title:'Primeiro prefeito',url:'https://pirenopolis.go.gov.br/another/',_links:{self:[{href:'https://127.0.0.1/secret'}]}}];
    if(url.hostname!=='pirenopolis.go.gov.br')unsafe++;
    return {title:{rendered:'Prefeito atual'},content:{rendered:'<p>O prefeito atual de Pirenópolis participou da agenda pública e apresentou os serviços da prefeitura nesta semana.</p>'},link:'https://pirenopolis.go.gov.br/prefeito/'};
  }});
  assert.deepEqual((await research.research({query:'Quem foi o primeiro prefeito de Pirenópolis?'})).facts,[]);assert.equal(unsafe,0);
});
test('secondary sources are never requested and legacy excerpts cannot be reused or revalidated',async()=>{
  const {repository,reads,research}=sourceFixture(),topic=cityResearchTopic(question);
  const legacy={id:'city-web-'+topic.id+'-abcdef123456-0',sourceKind:'encyclopedia',url:'https://pt.wikipedia.org/w/index.php?oldid=1234',title:'Joaquim Alves de Oliveira',excerpt:'Um texto arquivado da Wikipédia sobre Joaquim Alves de Oliveira em Pirenópolis.',sourceVersion:'1234'};
  await repository.updateCityResearchRecord(topic.id,()=>({id:topic.id,topic:topic.topic,terms:topic.words,revision:'11111111-aaaa-aaaa-aaaa-111111111111',status:'active',facts:[legacy],checkedAt:new Date(now()).toISOString(),expiresAt:new Date(now()+86400000).toISOString()}));
  assert.deepEqual(await research.publicKnowledge({query:question}),[]);
  assert.equal(await research.current([legacy.id]),false);
  const refreshed=await research.research({query:question});
  assert.equal(refreshed.status,'researched');assert.equal(refreshed.facts.length,1);
  assert.match(refreshed.facts[0].source,/Prefeitura/);
  assert.ok(reads.every(url=>['pirenopolis.go.gov.br','pirenopolis.go.leg.br'].includes(url.hostname)));
  await assert.rejects(readCitySourceJson('https://pt.wikipedia.org/w/api.php',{resolveHost:()=>assert.fail('no DNS')}));
});
test('chronological contradictions are marked and the impossible century is omitted, not promoted as learned truth',()=>{
  const museum={title:'Museu da Família Pompeu',excerpt:'O museu fica num casarão do século XVII, construído pelo comendador Joaquim Alves de Oliveira. Tem acervo histórico.',url:'https://pirenopolis.go.gov.br/museu/'};
  const life={title:'Joaquim Alves de Oliveira',excerpt:'Joaquim Alves de Oliveira (Pilar, 18 de agosto de 1770 — Meia Ponte, 4 de outubro de 1851) foi comerciante e proprietário rural.'};
  const result=consistentCitySources([museum,life]);assert.match(result[0].excerpt,/data omitida/);assert.ok(!result[0].excerpt.includes('XVII'));assert.match(result[0].sourceNote,/não foi confirmada/);assert.equal(result[1].excerpt,life.excerpt);
  const other={...museum,excerpt:museum.excerpt.replace('XVII','XVIII')};
  assert.ok(consistentCitySources([museum,other]).every(row=>row.sourceNote&&!/século\s+XVII/.test(row.excerpt)));
  assert.equal(consistentCitySources([other,life])[0].sourceNote,undefined);
  assert.equal(museum.excerpt.includes('XVII'),true,'does not mutate input evidence');
});
test('fixed source transport denies private DNS, redirects, unexpected content and oversized streams',async()=>{
  const resolveHost=async()=>[{address:'8.8.8.8',family:4}],url='https://pirenopolis.go.gov.br/wp-json/wp/v2/search?search=historia';let calls=0;
  const fetchImpl=async()=>{calls++;return Response.json([]);};
  await assert.rejects(()=>readCitySourceJson('https://evil.example/api',{fetchImpl,resolveHost}));
  await assert.rejects(()=>readCitySourceJson(url,{fetchImpl,resolveHost:async()=>[{address:'127.0.0.1',family:4}]}));assert.equal(calls,0);
  for(const response of [new Response('',{status:302,headers:{location:'http://localhost'}}),new Response('<html>blocked</html>',{headers:{'content-type':'text/html'}}),new Response('x'.repeat(513*1024),{headers:{'content-type':'application/json'}})])await assert.rejects(()=>readCitySourceJson(url,{resolveHost,fetchImpl:async()=>response}));
  assert.deepEqual(await readCitySourceJson(url,{resolveHost,fetchImpl}),[]);
  await assert.rejects(()=>readCitySourceJson(url,{resolveHost,timeoutMs:50,fetchImpl:()=>new Promise(()=>{})}));
});

function chatFixture({knowledge,fetchImpl,clock=now}){return createConfiguredPublicChat({knowledge,now:clock,catalogue:{listPublic:async()=>({businesses:[],total:0,pages:0})},env:{PIRIA_DEEPSEEK_API_KEY:'test-research-key-not-real'},demo:true,budget:createMemoryPublicChatBudget({demo:true}),fetchImpl});}
test('empty city context automatically researches before answering, then reuses memory without network',async()=>{
  const f=sourceFixture(),bodies=[],chat=chatFixture({knowledge:createCityKnowledge({research:f.research,now,records:[]}),fetchImpl:async(_,options)=>{bodies.push(JSON.parse(options.body));return Response.json({choices:[{message:{content:'Segundo a Prefeitura, Joaquim Alves de Oliveira foi comerciante em Meia Ponte.'}}]});}});
  const result=await chat.chat({message:question,requestId:'research-initial'});assert.equal(result.sources.length,0);assert.equal(result.knowledgeSources.length,1);assert.match(bodies[0].messages[0].content,/PESQUISA_DESTE_TURNO: researched/);assert.ok(!bodies[0].tools);
  await chat.chat({message:question,requestId:'research-reused'});assert.equal(f.reads.length,3);
});
test('insufficient references allow one query without model supplied URLs, then tools are removed',async()=>{
  let searches=0,calls=0;const prompts=[];
  const knowledge={publicKnowledge:async()=>[{id:'city-general',title:'Referência relacionada',content:'Não contém o nome solicitado.',source:'Prefeitura',validUntil:'2027-01-01'}],research:async args=>{searches++;assert.equal(args.query,'Quem foi o primeiro prefeito de Pirenópolis?');return {status:'empty',facts:[]};}};
  const chat=chatFixture({knowledge,fetchImpl:async(_,options)=>{const body=JSON.parse(options.body);prompts.push(body);return Response.json({choices:[{message:++calls===1?{tool_calls:[{id:'call_research',type:'function',function:{name:'pesquisar_pirenopolis',arguments:'{}'}}]}:{content:'Não consegui confirmar o primeiro prefeito nas fontes consultadas.'}}]});}});
  const result=await chat.chat({message:'Quem foi o primeiro prefeito de Pirenópolis?',requestId:'research-detail'});assert.equal(searches,1);assert.equal(calls,2);assert.ok(!prompts[1].tools);assert.match(result.reply,/Não consegui confirmar/);
  assert.ok(prompts[0].tools.some(tool=>tool.function.name==='pesquisar_pirenopolis'));
});
test('related references cannot suppress automatic deeper research and a model refusal triggers the available lookup',async()=>{
  const f=sourceFixture(),library=createCityKnowledge({research:f.research,now});
  assert.equal(library.needsResearch({query:question,facts:await library.publicKnowledge({query:question})}),true);
  const fetched=await f.research.research({query:question});assert.equal(library.needsResearch({query:question,facts:fetched.facts}),false);
  let searches=0,calls=0;
  const chat=chatFixture({knowledge:{publicKnowledge:async()=>[{id:'city-general',title:'Referência geral',content:'Informação pública relacionada.',source:'Prefeitura',validUntil:'2027-01-01'}],research:async()=>{searches++;return {status:'empty',facts:[]};}},fetchImpl:async()=>Response.json({choices:[{message:{content:++calls===1?'Não tenho esse detalhe. Quer que eu pesquise?':'Não consegui confirmar esse detalhe nas fontes consultadas.'}}]})});
  const answer=await chat.chat({message:question,requestId:'research-model-declined'});assert.equal(searches,1);assert.equal(calls,2);assert.ok(!answer.reply.includes('Quer que eu pesquise'));
});
test('research failure is honest context, and expiry or revocation during generation prevents stale answer',async()=>{
  const chat=chatFixture({knowledge:{publicKnowledge:async()=>[],research:async()=>{throw new Error('private-error');}},fetchImpl:async(_,options)=>{assert.match(JSON.parse(options.body).messages[0].content,/PESQUISA_DESTE_TURNO: unavailable/);return Response.json({choices:[{message:{content:'Não consegui confirmar esse detalhe agora.'}}]});}});
  assert.match((await chat.chat({message:question,requestId:'research-failure'})).reply,/Não consegui/);
  const f=sourceFixture(),library=createCityKnowledge({research:f.research,records:[],now});await f.research.research({query:question});
  const revoked=chatFixture({knowledge:library,fetchImpl:async()=>{await f.repository.putUser('root',{status:'active',platformRole:'superadmin',memberships:{}});const row=await f.repository.getCityResearchRecord(cityResearchTopic(question).id);await f.research.revokeAdmin('root',row.id,{expectedRevision:row.revision,note:'Fonte contestada'});return Response.json({choices:[{message:{content:'Não pode sair depois da revogação.'}}]});}});
  await assert.rejects(()=>revoked.chat({message:question,requestId:'research-race'}),{code:'CHAT_UNAVAILABLE'});
});
test('research administration requires persisted superadmin identity and origin; no public ingest exists',async t=>{
  const f=sourceFixture();await f.research.research({query:question});
  await f.repository.putUser('root',{status:'active',platformRole:'superadmin',memberships:{}});
  await f.repository.putUser('tenant',{status:'active',platformRole:'tenant',memberships:{}});
  const publicUrl='http://localhost:8096',auth={demo:true,verify:req=>f.repository.getUser(req.get('x-test-user')||'anonymous')};
  const {app}=createNagabotApp({repository:f.repository,auth,vault:createVault({masterKey:randomBytes(32)}),publicUrl,publicChatOptions:{demo:true}});
  const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));t.after(()=>{server.closeAllConnections();server.close();});
  const base='http://127.0.0.1:'+server.address().port,endpoint='/api/nagabot/admin/city-research';
  const call=async(path,{user='root',method='GET',origin=publicUrl,body}={})=>{const response=await fetch(base+path,{method,headers:{...(user?{'x-test-user':user}:{}),Origin:origin,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return {status:response.status,data:await response.json()};};
  assert.equal((await call(endpoint,{user:null})).status,401);assert.equal((await call(endpoint,{user:'tenant'})).status,403);
  const listing=await call(endpoint);assert.equal(listing.status,200);assert.equal(listing.data.records.length,1);const record=listing.data.records[0];
  const path=endpoint+'/'+record.id+'/revoke',body={expectedRevision:record.revision,note:'Fonte contestada no teste'};
  assert.equal((await call(path,{method:'POST',body,origin:'https://evil.example'})).status,403);
  assert.equal((await call(path,{method:'POST',body})).status,200);assert.deepEqual(await f.research.publicKnowledge({query:question}),[]);
  assert.equal((await call(endpoint+'/ingest',{method:'POST',body:{content:'inventado'}})).status,404);
});

test('when neither authority confirms a city question the model cannot supply its own answer',async()=>{
  const research=createCityResearch({repository:createMemoryRepository(),now,readJson:async()=>[]});
  const chat=chatFixture({knowledge:createCityKnowledge({research,now,records:[]}),fetchImpl:async()=>assert.fail('no unsupported generation')});
  const result=await chat.chat({message:question,requestId:'missing-official-source'});
  assert.match(result.reply,/Não consegui confirmar.*fonte oficial/);
  assert.equal(result.research.references,0);assert.deepEqual(result.sources,[]);
});

test('festival admission and next edition follow the event across a cultural digression, never a booking',async()=>{
 const history=[{role:'user',content:'Como surgiram as Cavalhadas de Pirenópolis?'},{role:'user',content:'E os mascarados, o que representam?'}];
 const ticket=cityReferenceIntent({message:'Quanto custa assistir?',history});
 assert.equal(ticket.isCityQuestion,true);
 assert.ok(cityResearchTopic(ticket.query)?.dynamic);
 assert.match(ticket.query,/cavalhadas.*ingressos/);
 history.push({role:'user',content:'Quanto custa assistir?'});
 const date=cityReferenceIntent({message:'E quando é a próxima?',history});
 assert.match(date.query,/cavalhadas.*próxima edição/);
 assert.equal(cityReferenceIntent({message:'Quanto custa assistir?',history:[...history,{role:'user',content:'Quero reservar na Vila Rica'}]}).isCityQuestion,false);
 assert.equal(cityResearchTopic('Cavalhadas preço de hotel e ingresso'),null);
 const old={id:'old',title:'Cavalhadas',source:'https://pirenopolis.go.gov.br/aviso/',content:'Ingressos da edição de 2023.'};
 const current={...old,id:'new',content:'Programação das Cavalhadas de 2027. Entrada gratuita.'};
 const knowledge=createCityKnowledge({now:()=>Date.parse('2026-12-18T10:00:00Z'),research:{available:true,publicKnowledge:async()=>[old,current],research:async()=>({facts:[old,current],status:'researched'})}});
 assert.deepEqual(await knowledge.publicKnowledge({query:ticket.query}),[current]);
 assert.deepEqual((await knowledge.research({query:ticket.query})).facts,[current]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemoryRepository} from '../src/nagabot/repository.js';
import {cityResearchTopic,createCityResearch,relevantPublication} from '../src/nagabot/city-research.js';
import {citySourceApi,officialPage,prefeitura,camara,statePortals} from '../src/nagabot/city-source-http.js';
import {cityReferenceIntent} from '../src/nagabot/city-reference-intent.js';

const now=()=>Date.parse('2026-12-17T18:00:00Z');
const search=readJson=>createCityResearch({repository:createMemoryRepository(),now,readJson});
test('a second discovery pass simplifies local search without changing the actual evidence needed',async()=>{
 const calls=[];
 const service=search(async value=>{
   const url=new URL(value);calls.push(url);
   if(url.origin!==prefeitura)return [];
   if(url.pathname.endsWith('/search'))return url.searchParams.get('search')==='coleta'?
    [{id:5,title:'Coleta seletiva',url:prefeitura+'/coleta/',_links:{self:[{href:prefeitura+'/wp-json/wp/v2/pages/5'}]}}]:[];
   return {title:{rendered:'Coleta seletiva'},link:prefeitura+'/coleta/',content:{rendered:'<p>A coleta seletiva de Pirenópolis recebe materiais recicláveis nos locais de entrega voluntária indicados.</p>'}};
 });
 const phases=[];
 const result=await service.research({query:'Como funciona a coleta seletiva em Piri?',onStatus:event=>phases.push(event.phase)});
 assert.equal(result.status,'researched');assert.equal(result.facts.length,1);
 assert.deepEqual(phases,['searching','ready']);
 assert.ok(calls.some(url=>url.searchParams.get('search')==='coleta seletiva'));
 assert.ok(calls.some(url=>url.searchParams.get('search')==='coleta'));
 assert.ok(calls.every(url=>citySourceApi(url)&&!url.href.includes('funciona')));
});
test('only local evidence from the matching state department can be learned',async()=>{
 const portal=statePortals.meioambiente;
 const page=(site,where)=>({link:site+'/visita/',title:{rendered:'Parque Estadual dos Pireneus'},date_gmt:'2026-11-03T12:00:00',content:{rendered:'No Parque Estadual dos Pireneus, o acesso às trilhas em '+where+' depende das condições climáticas do dia.'}});
 const research=search(async value=>{
   const url=new URL(value);
   assert.ok(citySourceApi(url));
   if(url.hostname!=='goias.gov.br')return [];
   assert.equal(url.pathname,'/meioambiente/wp-json/wp/v2/posts');
   return [page('https://example.com','Pirenópolis'),page(statePortals.cultura,'Pirenópolis'),page(portal,'outro município'),page(portal,'Pirenópolis')];
 });
 const result=await research.research({query:'O que é o Parque Estadual dos Pireneus?'});
 assert.equal(result.facts.length,1);assert.match(result.facts[0].source,/Semad/);
 assert.match(result.facts[0].content,/em Pirenópolis/);
 for(const address of ['https://goias.gov.br/outros/wp-json/wp/v2/posts',portal+'/wp-json/wp/v2/users',portal+'/wp-json/wp/v2/posts/77','http://goias.gov.br/cultura/wp-json/wp/v2/posts','https://goias.gov.br.fake.test/turismo/wp-json/wp/v2/posts'])
    assert.equal(citySourceApi(new URL(address)),false);
 assert.equal(officialPage(portal+'/noticia/',statePortals.cultura),'');
});
test('current schedules, legislative follow-ups, public facilities and protected queries are distinct',async()=>{
 const query='Qual a programação do festival em Pirenópolis hoje?';
 const topic=cityResearchTopic(query);
 assert.ok(topic?.dynamic);
 assert.equal(relevantPublication(topic,{title:'Calendário de festividades 2022'},now()),false);
 assert.ok(cityResearchTopic('Qual o horário da biblioteca municipal?'));
 assert.equal(cityResearchTopic('Quero reservar hotel perto da biblioteca municipal'),null);
 assert.equal(cityResearchTopic('Pesquise meu CPF para a coleta seletiva em Piri'),null);
 const next=cityReferenceIntent({message:'E os votos deles?',history:[{role:'user',content:'Fale sobre os vereadores'}]});
 assert.ok(next.isCityQuestion);
 const calls=[];const result=await search(async value=>{calls.push(value);return [];}).research(next);
 assert.equal(result.facts.length,0);assert.ok(calls.length);
 assert.ok(calls.every(value=>new URL(value).origin===camara));
});

test('technical documents are scoped to the correct landmark and distinguish a past service from a current schedule',async()=>{
 const {createCityKnowledge}=await import('../src/nagabot/city-knowledge.js');
 const library=createCityKnowledge({now});
 const facts=await library.publicKnowledge({query:'O que você sabe sobre a Ponte do Carmo em Pirenópolis?'});
 assert.ok(facts[0].source.endsWith('#page=230'));assert.match(facts[0].content,/1750/);
 assert.ok(!facts.some(item=>item.title.includes('Igreja do Carmo')||item.title.includes('Meia Ponte')));
 const recycling=await library.publicKnowledge({query:'Como funciona a coleta seletiva em Pirenópolis?'});
 assert.match(recycling[0].content,/2022/);assert.match(recycling[0].content,/não confirma/);
});

import test from 'node:test';import assert from 'node:assert/strict';
import {createMemoryRepository} from '../src/nagabot/repository.js';
import {createCityResearch} from '../src/nagabot/city-research.js';
import {createCityResearchSchedule} from '../src/nagabot/city-research-schedule.js';
const time=()=>Date.parse('2026-12-14T15:00:00Z');
test('server research claims one batch per local day across workers and rotates public subjects',async()=>{
 const repository=createMemoryRepository();await repository.putUser('root',{status:'active',platformRole:'superadmin',memberships:{}});
 let clock=time(),news=0,businesses=0;const queries=[];
 const options={repository,now:()=>clock,research:{available:true,refreshNews:async()=>{news++;return{status:'completed',records:2};},research:async({query})=>{queries.push(query);return{status:'researched',facts:[{}]};}},catalogueTriage:{runDue:async()=>{businesses++;}}};
 const first=createCityResearchSchedule(options),second=createCityResearchSchedule(options);
 const result=await Promise.all([first.runDue('root'),second.runDue('root')]);assert.equal(result.filter(row=>row.status==='completed').length,1);assert.equal(news,1);assert.equal(queries.length,4);assert.equal(businesses,1);
 assert.equal((await second.runDue('root')).status,'already_claimed');
 clock=Date.parse('2026-12-15T09:59:00Z');assert.equal((await first.runDue('root')).status,'not_due');
 clock=Date.parse('2026-12-15T10:01:00Z');assert.equal((await second.runDue('root')).status,'completed');assert.notEqual(queries[1],queries[5]);
 assert.equal((await repository.listBusinesses()).length,0);
});
test('dated public news is retained as evidence, expired/future posts are excluded and indexed paraphrases retrieve it',async()=>{
 const repository=createMemoryRepository(),page={id:12,title:{rendered:'Restauro do teatro municipal'},content:{rendered:'<p>A Prefeitura de Pirenópolis apresentou o restauro do teatro municipal em uma ação de preservação do patrimônio cultural da cidade.</p>'},link:'https://pirenopolis.go.gov.br/restauro-teatro/',modified:'2026-12-14T09:00:00',date_gmt:'2026-12-14T12:00:00'};
 const research=createCityResearch({repository,now:time,readJson:async()=>[page,{...page,id:13,date_gmt:'2020-01-01T12:00:00'},{...page,id:14,date_gmt:'2027-01-01T12:00:00'}]});
 assert.equal((await research.refreshNews()).records,1);
 const found=await research.publicKnowledge({query:'Qual o restauro do teatro em Pirenópolis?'});assert.equal(found.length,1);assert.match(found[0].content,/Notícia datada/);assert.match(found[0].content,/não confirma que o evento/);
 assert.equal(Date.parse(found[0].expiresAt)-time(),6*3600000);
});
test('schedule cannot run for a suspended operator and a failed feed does not invent new information',async()=>{
 const repository=createMemoryRepository();await repository.putUser('tenant',{status:'active',platformRole:'tenant',memberships:{}});await repository.putUser('root',{status:'active',platformRole:'superadmin',memberships:{}});
 const schedule=createCityResearchSchedule({repository,now:time,research:{available:true,refreshNews:async()=>{throw Error('no source');},research:async()=>({status:'empty',facts:[]})}});
 await assert.rejects(()=>schedule.runDue('tenant'),{code:'superadmin_required'});
 const result=await schedule.runDue('root');assert.equal(result.results.find(row=>row.kind==='news').status,'unavailable');assert.ok(result.results.filter(row=>row.kind==='city').every(row=>row.references===0));
});

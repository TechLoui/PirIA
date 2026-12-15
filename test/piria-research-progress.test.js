import test from 'node:test';import assert from 'node:assert/strict';
import {createChatResearchProgress} from '../src/nagabot/chat-research-progress.js';import {createCityResearch} from '../src/nagabot/city-research.js';import {createMemoryRepository} from '../src/nagabot/repository.js';
const key='web_'+'a'.repeat(32);
test('phase lookups are bounded, short-lived capabilities with no conversation data',()=>{
 let clock=Date.now();const service=createChatResearchProgress({now:()=>clock});assert.deepEqual(service.read(key),{research:{phase:'waiting'}});assert.throws(()=>service.read('guess'),{code:'CHAT_PROGRESS_INVALID'});
 service.update(key,{phase:'searching',elapsedMs:20,question:'private question',phone:'private number'});assert.equal(service.read(key).research.phase,'searching');assert.ok(!JSON.stringify(service.read(key)).includes('private'));
 clock+=120001;assert.equal(service.read(key).research.phase,'waiting');
});
test('a real source lookup emits searching then completion, while a negative cache does not pretend to search again',async()=>{
 const events=[],research=createCityResearch({repository:createMemoryRepository(),readJson:async url=>new URL(url).hostname==='pt.wikipedia.org'?{query:{pages:[]}}:[]});
 const query='Quem foi o primeiro prefeito de Pirenópolis?';await research.research({query,onStatus:event=>events.push(event.phase)});assert.deepEqual(events,['searching','not_found']);
 await research.research({query,onStatus:event=>events.push(event.phase)});assert.deepEqual(events,['searching','not_found']);
});
test('coalesced research informs both observers once and observer failures cannot break source retrieval',async()=>{
 const repository=createMemoryRepository(),first=[],second=[];
 const research=createCityResearch({repository,readJson:async url=>{await new Promise(resolve=>setTimeout(resolve,5));return new URL(url).hostname==='pt.wikipedia.org'?{query:{pages:[]}}:[];}});
 const query='Quem foi o primeiro prefeito de Pirenópolis?';await Promise.all([research.research({query,onStatus:event=>first.push(event.phase)}),research.research({query,onStatus:event=>second.push(event.phase)})]);assert.deepEqual(first,['searching','not_found']);assert.deepEqual(second,first);
 assert.equal((await research.research({query:'Qual arquitetura de Pirenópolis?',onStatus:()=>{throw Error('observer failure');}})).status,'empty');
});

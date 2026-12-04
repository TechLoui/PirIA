import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {normalizeBusiness,publicBusiness} from '../src/nagabot/catalogue.js';
import {evaluateCatalogueApproval} from '../src/nagabot/catalogue-approval.js';
const read=async name=>JSON.parse(await readFile(new URL('../data/pirenopolis/'+name,import.meta.url),'utf8'));

test('lote5 publishes only the individually named falls confirmed on operator pages, retaining the shared complex',async()=>{
 const records=await read('lote5-new-verified.json'),dossier=await read('lote5-research-dossier.json');
 const evidenceEntries=dossier.water.entries.filter(row=>row.researchStatus==='confirmed_own_site'&&!row.existingId);
 assert.equal(records.length,evidenceEntries.length);assert.ok(records.length>0);
 for(const record of records){
  assert.deepEqual(normalizeBusiness(record,record.id),record);
  const source=evidenceEntries.find(row=>row.proposedId===record.id);assert.ok(source);assert.equal(source.needReview,false);
  assert.ok(source.parentId);assert.ok(record.tags.includes('integra complexo'));
  assert.ok(record.sources.some(row=>new URL(row.url).hostname===new URL(record.website).hostname));
  const evidence=record.sources.map(row=>({url:row.url,checkedAt:row.checkedAt,kind:'official',identityConfirmed:true,localityConfirmed:true,fields:{name:record.name,category:record.category,address:record.address,phone:record.phone,website:record.website},summary:record.summary}));
  assert.equal(evaluateCatalogueApproval({...record,publicationStatus:'draft'},{evidence,now:Date.parse('2026-12-04T12:00:00Z')}).status,'ready');
  assert.equal(record.partner,false);assert.equal(record.bookingBenefit,false);assert.equal(record.tenantId,null);assert.deepEqual(record.photos,[]);
 }
 const landi=records.find(row=>row.id==='bonsucesso-cachoeira-landi');assert.match(landi.summary,/não há poço para banho/);
 assert.notEqual(landi.id,'abade-cachoeira-landi');
 assert.match(records.find(row=>row.id==='paraiso-cachoeira-laje').summary,/período seco/);
});

test('uncertain restaurants and historical/cartographic waterfalls stay private drafts without commercial claims',async()=>{
 const records=await read('lote5-new-candidates.json');assert.ok(records.length>0);
 for(const value of records){
  const record=normalizeBusiness(value,value.id);assert.equal(record.publicationStatus,'draft');assert.equal(record.verifiedAt,'');
  assert.equal(record.partner,false);assert.equal(record.bookingBenefit,false);assert.equal(record.tenantId,null);assert.deepEqual(record.photos,[]);
  assert.ok(record.sources.length>0);assert.ok(!Object.hasOwn(publicBusiness(record),'internalNotes'));
 }
 const gelato=records.find(row=>row.id==='research-valenttine-gelato-rosario');assert.ok(gelato);assert.match(gelato.internalNotes,/29|31/);
 const omni=records.find(row=>row.id==='cachoeira-omni-candidata');assert.ok(omni);assert.match(omni.internalNotes,/restrito/);
 assert.ok(!records.some(row=>/corumbá/i.test(row.name)));
});

test('the research dossier exposes limits and dates rather than claiming an exhaustive census',async()=>{
 const value=await read('lote5-research-dossier.json');assert.equal(value.completeTerritorialCensus,false);
 assert.equal(value.food.complete,false);assert.equal(value.sourceChecks.artaxRequests,0);assert.equal(value.sourceChecks.googleMapsApiRequests,0);
 assert.equal(value.sourceChecks.externalAiRequests,0);assert.equal(value.sourceChecks.automaticDailyLimitUnchanged,100);
 assert.ok(value.water.entries.filter(row=>row.suggestedAction==='research_lead_only').length>0);
 const newIds=[...await read('lote5-new-verified.json'),...await read('lote5-new-candidates.json')].map(row=>row.id);
 assert.equal(new Set(newIds).size,newIds.length);
});

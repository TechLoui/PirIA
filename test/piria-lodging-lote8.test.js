import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateLodgingListing} from '../scripts/import-piria-lodging-lote8.mjs';
const rows=JSON.parse(await readFile(new URL('../data/pirenopolis/lote8-lodging-new.json',import.meta.url),'utf8'));

test('lodging research contains distinct informational records with dated sources and no fabricated verification',()=>{
  assert.equal(rows.length,72);assert.equal(new Set(rows.map(x=>x.id)).size,72);
  for(const row of rows){
    const valid=validateLodgingListing(row);
    assert.equal(valid.verifiedAt,'');assert.equal(valid.verificationStatus,'unverified');
    assert.equal(valid.partner,false);assert.equal(valid.bookingBenefit,false);assert.equal(valid.tenantId,null);assert.deepEqual(valid.photos,[]);
    assert.ok(valid.sources.every(source=>source.checkedAt==='2026-12-10'));
  }
});

test('import validation rejects promotions, undocumented sources and invented verification dates',()=>{
  const row=rows[0];
  for(const patch of [{partner:true},{tenantId:'another-tenant'},{verifiedAt:'2026-12-10'},{verificationStatus:'documented'},{sources:[]},{sources:[{url:'https://www.destinopiri.com.br.evil.invalid/casa',title:'Not a source',checkedAt:'2026-12-10'}]}]){
    assert.throws(()=>validateLodgingListing({...row,...patch}));
  }
});

test('shipped directory has only public data and includes every new listing without losing the other categories',async()=>{
  const snapshot=JSON.parse(await readFile(new URL('../frontend-php/src/data/directory.json',import.meta.url),'utf8'));
  const ids=new Set(snapshot.businesses.map(x=>x.id));
  for(const row of rows)assert.ok(ids.has(row.id),row.id);
  assert.equal(new Set(snapshot.businesses.map(x=>x.category)).size,5);
  for(const row of snapshot.businesses)for(const key of ['tenantId','internalNotes','publicationStatus','createdAt','updatedBy','sealedCredentials'])assert.ok(!Object.hasOwn(row,key));
});

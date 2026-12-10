import test from 'node:test';import assert from 'node:assert/strict';
import {instagramProfile,whatsappContact,brazilianPhone,planPublicChannels} from '../src/nagabot/catalogue-public-channels.js';
import {writePublicChannelBatch} from '../scripts/enrich-piria-public-channels.mjs';
import {enrichmentFingerprint} from '../scripts/enrich-piria-hospedagem-lote7.mjs';
const row={id:'casa-nova',name:'Casa Nova',category:'hospedagem',publicationStatus:'published',verificationStatus:'unverified',verifiedAt:'',partner:false,bookingBenefit:false,tenantId:null,summary:'Informações da hospedagem a confirmar.',sources:[{url:'https://casa-nova.com.br/',title:'Cadastro inicial',checkedAt:'2026-12-02'}],photos:[],phone:'(62) 3331-1111'};
const proposal={id:row.id,name:row.name,channels:{instagram:'https://instagram.com/casa.nova/?igsh=tracking',website:'https://casa-nova.com.br/',whatsapp:'+5562999991111'},sources:[{url:'https://casa-nova.com.br/',title:'Site próprio e canais',checkedAt:'2026-12-10'}]};

test('public profiles and business phones are canonical without accepting posts or invalid numbers',()=>{
 assert.equal(instagramProfile(proposal.channels.instagram),'https://www.instagram.com/casa.nova/');
 for(const value of ['https://instagram.com/p/abc/','https://instagram.com/reel/abc/','https://instagram.com.evil.invalid/casa/','javascript:alert(1)'])assert.equal(instagramProfile(value),'');
 assert.equal(whatsappContact('https://api.whatsapp.com/send?phone=62999991111&text=oi'),'+5562999991111');
 assert.equal(brazilianPhone('(62) 3331-1111'),'+556233311111');
 assert.equal(brazilianPhone('(62) 9915-0545'),'');
 assert.equal(whatsappContact('https://example.org/send?phone=5562999991111'),'');
});
test('contacts can be filled independently of the voice number while all integration and verification fields remain unchanged',()=>{
 const plan=planPublicChannels(row,proposal);assert.equal(plan.action,'update');assert.equal(plan.record.phone,row.phone);assert.equal(plan.record.whatsapp,proposal.channels.whatsapp);
 for(const key of ['partner','tenantId','bookingBenefit','publicationStatus','verificationStatus','verifiedAt','summary'])assert.equal(plan.record[key],row[key]);
 assert.deepEqual(plan.record.photos,[]);assert.equal(planPublicChannels(plan.record,proposal).action,'unchanged');
});
test('managed profiles and existing links are preserved; promotions cannot be passed as channel updates',()=>{
 for(const patch of [{tenantId:'client-a'},{partner:true},{bookingBenefit:true},{publicationStatus:'draft'}])assert.equal(planPublicChannels({...row,...patch},proposal).action,'preserve');
 const existing={...row,instagram:'https://www.instagram.com/ownerchosen/',website:'https://ownerchosen.com.br/'};
 const plan=planPublicChannels(existing,proposal);assert.equal(plan.record.instagram,existing.instagram);assert.equal(plan.record.website,existing.website);
 assert.deepEqual(plan.conflicts,['website','instagram']);
 assert.throws(()=>planPublicChannels(row,{...proposal,channels:{...proposal.channels,isPartner:true}}));
});
test('only an explicit directory-link replacement is permitted and all new contacts need dated provenance',()=>{
 const directory={...row,website:'https://piri.com.br/melhor-de-piri/casa-nova/'};
 assert.equal(planPublicChannels(directory,proposal).record.website,directory.website);
 assert.equal(planPublicChannels(directory,{...proposal,replaceDirectoryWebsite:true}).record.website,proposal.channels.website);
 assert.throws(()=>planPublicChannels(row,{...proposal,sources:[]}));
 assert.throws(()=>planPublicChannels(row,{...proposal,sources:[{url:'https://example.org/?X-Amz-Signature=temporary',title:'Temporary',checkedAt:'2026-12-10'}]}));
});

function transactionFixture(current, {active=true}={}) {
 const writes=[];
 const root={collection:name=>({doc:id=>({path:name+'/'+id})})};
 const db={runTransaction:async work=>work({get:async()=>({exists:true,data:()=>({platformRole:'superadmin',status:active?'active':'inactive'})}),
   getAll:async()=>[{exists:true,data:()=>current}],update:(ref,patch)=>writes.push({path:ref.path,patch}),set:(ref,value)=>writes.push({path:ref.path,value})})};
 return {db,root,writes};
}
test('database writes include only reviewed channels and provenance, with no connection or booking changes',async()=>{
 const current={...row,profileVersion:3,internalNotes:'Owner notes'},plan=planPublicChannels(current,proposal),fixture=transactionFixture(current);
 await writePublicChannelBatch({...fixture,batch:[{current,next:plan.record,filled:plan.filled,expected:enrichmentFingerprint(current)}],actorUid:'admin',at:'2026-12-10T12:00:00Z',importId:'test',sourceSha256:'a'.repeat(64),offset:0});
 const update=fixture.writes.find(x=>x.patch);
 assert.deepEqual(Object.keys(update.patch).sort(),['instagram','profileVersion','sources','updatedAt','website','whatsapp']);
 assert.equal(update.patch.profileVersion,4);assert.equal(fixture.writes.filter(x=>x.patch).length,1);
 assert.ok(fixture.writes.every(x=>!x.path.startsWith('tenants/')&&!x.path.includes('integration')));
});
test('a changed record or revoked administrative access stops the batch before any write',async()=>{
 const plan=planPublicChannels(row,proposal),batch=[{current:row,next:plan.record,filled:plan.filled,expected:enrichmentFingerprint(row)}];
 for(const fixture of [transactionFixture({...row,summary:'Edited by the owner.'}),transactionFixture(row,{active:false})]){
   await assert.rejects(()=>writePublicChannelBatch({...fixture,batch,actorUid:'admin',at:'2026-12-10T12:00:00Z',importId:'test',sourceSha256:'a'.repeat(64),offset:0}));
   assert.equal(fixture.writes.length,0);
 }
});

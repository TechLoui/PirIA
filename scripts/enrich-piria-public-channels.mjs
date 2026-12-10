import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {createNagabotFirebase} from '../src/nagabot/firebase.js';
import {createFirestoreRepository} from '../src/nagabot/repository.js';
import {requireSuperadmin} from '../src/nagabot/policy.js';
import {activeActor} from './import-piria-research-lote6.mjs';
import {enrichmentFingerprint,applyHotelEnrichmentBatches} from './enrich-piria-hospedagem-lote7.mjs';
import {channelFields,planPublicChannels} from '../src/nagabot/catalogue-public-channels.js';

const fail=code=>Object.assign(Error(code),{code});
const coverage=rows=>Object.fromEntries(channelFields.map(field=>[field,rows.filter(row=>row.publicationStatus==='published'&&row[field]).length]));

export async function writePublicChannelBatch({db,root,batch,actorUid,at,importId,sourceSha256,offset}){
  return db.runTransaction(async tx=>{
    const actor=await tx.get(root.collection('users').doc(actorUid));
    if(!actor.exists||actor.data().status!=='active')throw fail('active_superadmin_required');
    requireSuperadmin(actor.data());
    const refs=batch.map(row=>root.collection('businesses').doc(row.current.id));
    const snapshots=await tx.getAll(...refs);
    for(let i=0;i<batch.length;i++)if(!snapshots[i].exists||enrichmentFingerprint(snapshots[i].data())!==batch[i].expected)throw fail('channel_snapshot_changed');
    batch.forEach((item,index)=>{
      const patch=Object.fromEntries([...item.filled,'sources'].map(key=>[key,item.next[key]]));
      const auditBefore=Object.fromEntries(item.filled.map(key=>[key,item.current[key]||'']));
      patch.updatedAt=at;
      if(Number.isSafeInteger(item.current.profileVersion))patch.profileVersion=item.current.profileVersion+1;
      tx.update(refs[index],patch);
      tx.set(root.collection('catalogueEnrichmentAudit').doc(importId+'-'+item.current.id),{
        importId,businessId:item.current.id,actorUid,at,sourceSha256,action:'public_channels.enriched',fields:item.filled,
        previousChannels:auditBefore,nextChannels:Object.fromEntries(item.filled.map(key=>[key,item.next[key]])),
        sourceUrls:item.next.sources.map(source=>source.url),expectedFingerprint:item.expected,
      });
    });
    tx.set(root.collection('catalogueState').doc('main'),{revision:importId+'-'+offset,updatedAt:at});
  });
}

export async function runPublicChannelEnrichment(args=process.argv.slice(2)){
  const apply=args.length===1&&args[0]==='--apply';
  if(args.length>1||args.length&&!apply)throw fail('invalid_arguments');
  const bytes=await readFile(new URL('../data/pirenopolis/lote9-public-channels.json',import.meta.url));
  const proposals=JSON.parse(bytes),sourceSha256=createHash('sha256').update(bytes).digest('hex');
  if(!Array.isArray(proposals)||proposals.length>2000||new Set(proposals.map(x=>x.id)).size!==proposals.length)throw fail('invalid_channel_inputs');
  const firebase=await createNagabotFirebase();
  try{
    if(firebase.db.projectId!=='fut-ia-97aeb')throw fail('wrong_project');
    const repository=createFirestoreRepository(firebase.db),actor=await activeActor(repository),root=firebase.db.collection('nagabot').doc('main');
    const before=await repository.listBusinesses(),byId=new Map(before.map(x=>[x.id,x]));
    const at=new Date().toISOString(),importId='public-channels-'+randomUUID(),approved=[],actions=[];
    for(const proposal of proposals){
      const current=byId.get(proposal.id);
      if(!current||current.name!==proposal.name){actions.push({id:proposal.id,action:'preserve',reason:'changed_identity_or_missing'});continue;}
      const plan=planPublicChannels(current,proposal);
      actions.push({id:proposal.id,name:current.name,action:plan.action,fields:plan.filled||[],conflicts:plan.conflicts||[],...(plan.reason?{reason:plan.reason}:{})});
      if(plan.action==='update')approved.push({current,next:plan.record,filled:plan.filled,expected:enrichmentFingerprint(current)});
    }
    await mkdir(new URL('../output/',import.meta.url),{recursive:true});
    let writes=0;
    if(apply){
      await writeFile(new URL('../output/'+importId+'-before.json',import.meta.url),JSON.stringify({at,businesses:before},null,2));
      const progress=await applyHotelEnrichmentBatches({db:firebase.db,root,approved,actorUid:actor.uid,at,importId,sourceSha256,
        checkpoint:value=>writeFile(new URL('../output/public-channels-progress.json',import.meta.url),JSON.stringify(value,null,2)),writeBatch:writePublicChannelBatch});
      writes=progress.confirmedBusinessWrites;
      await repository.appendAudit({action:'catalogue.public_channels.enriched',actorUid:actor.uid,importId,sourceSha256,at,writes,modelRequests:0,whatsappMessages:0,integrationWrites:0});
    }
    const after=apply?await repository.listBusinesses():before;
    const afterMap=new Map(after.map(x=>[x.id,x]));
    if(apply){
      for(const old of before){const actual=afterMap.get(old.id);if(!actual)throw fail('unexpected_record_removal');const planned=approved.find(x=>x.current.id===old.id);const permitted=new Set(planned?[...planned.filled,'sources','updatedAt',...(Number.isSafeInteger(old.profileVersion)?['profileVersion']:[])]:[]);
        for(const key of new Set([...Object.keys(old),...Object.keys(actual)]))if(!permitted.has(key)&&enrichmentFingerprint({value:old[key]??null})!==enrichmentFingerprint({value:actual[key]??null}))throw fail('unexpected_field_change');
      }
      if(after.length!==before.length)throw fail('unexpected_record_count');
      await writeFile(new URL('../output/'+importId+'-after.json',import.meta.url),JSON.stringify({at:new Date().toISOString(),businesses:after},null,2));
    }
    const report={at,importId,sourceSha256,applied:apply,complete:true,planned:approved.length,businessWrites:writes,examined:proposals.length,
      beforeTotal:before.length,afterTotal:after.length,beforeCoverage:coverage(before),afterCoverage:coverage(after),integrationWrites:0,modelRequests:0,whatsappMessages:0,actions};
    await writeFile(new URL('../output/public-channels-'+(apply?'applied':'preview')+'.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
    if(apply)await writeFile(new URL('../output/public-channels-progress.json',import.meta.url),JSON.stringify({...report,actions:undefined},null,2));
    console.log(JSON.stringify({...report,actions:undefined}));return report;
  }finally{await firebase.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await runPublicChannelEnrichment();

import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {createHash, randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {createNagabotFirebase} from '../src/nagabot/firebase.js';
import {createFirestoreRepository} from '../src/nagabot/repository.js';
import {normalizeBusiness} from '../src/nagabot/catalogue.js';
import {seedResearchCatalogue, RESEARCH_PROJECT} from '../src/nagabot/catalogue-seed.js';
import {activeActor, duplicateReasons, guardedSeedDb, planExistingPatch} from './import-piria-research-lote6.mjs';

/** Informational listings follow the open-publication policy: an unknown street
 * remains blank. A dated individual source is mandatory; verification is never inferred. */
export function validateLodgingListing(raw) {
  const row = normalizeBusiness(raw, raw.id);
  if (row.category !== 'hospedagem' || row.publicationStatus !== 'published' || row.verificationStatus !== 'unverified'
    || row.verifiedAt || row.partner || row.bookingBenefit || row.tenantId || row.photos.length
    || row.summary.length < 60 || !/confirm(?:e|ar)/i.test(row.summary)
    || !row.sources.some(source => ( /^https:\/\/www\.destinopiri\.com\.br\/[a-z0-9-]+$/.test(source.url)
      || /^https:\/\/www\.temporadapiri123\.com\.br\/pt\/apartment\/[A-Za-z0-9]+\/[a-z0-9-]+$/.test(source.url)
      || source.url === 'https://visitepirenopolis.com.br/casas-de-temporada/' ) && source.checkedAt === '2026-12-10')) throw Error('invalid_lodging_evidence');
  return row;
}

export async function runLodgingImport(args = process.argv.slice(2)) {
  if (args.length > 1 || args.length && args[0] !== '--apply') throw Error('invalid_arguments');
  const apply = args.includes('--apply');
  const files = ['lote8-lodging-new.json', 'lote8-lodging-patches.json'];
  const bytes = await Promise.all(files.map(name => readFile(new URL('../data/pirenopolis/' + name, import.meta.url))));
  const sourceSha256 = createHash('sha256').update(Buffer.concat(bytes)).digest('hex');
  const fresh = JSON.parse(bytes[0]).map(validateLodgingListing), patches = JSON.parse(bytes[1]);
  if (fresh.length > 200 || patches.length > 200 || new Set([...fresh.map(x=>x.id), ...patches.map(x=>x.proposal.id)]).size !== fresh.length + patches.length) throw Error('invalid_input_volume');
  const firebase = await createNagabotFirebase();
  try {
    if (firebase.db.projectId !== RESEARCH_PROJECT) throw Error('wrong_project');
    const repository = createFirestoreRepository(firebase.db), actor = await activeActor(repository);
    const before = await repository.listBusinesses(), root = firebase.db.collection('nagabot').doc('main');
    const aliases = JSON.parse(await readFile(new URL('../data/pirenopolis/aliases.json', import.meta.url)));
    const ids = [...fresh.map(x=>x.id), ...patches.map(x=>x.proposal.id)], expected = new Map();
    for (let i=0;i<ids.length;i+=20) {
      const group=ids.slice(i,i+20), refs=group.flatMap(id=>[root.collection('businesses').doc(id), root.collection('catalogueResearchMeta').doc(id)]);
      const snapshots=await firebase.db.getAll(...refs);
      group.forEach((id,j)=>expected.set(id,{previous:snapshots[j*2].exists?snapshots[j*2].data():null,metadata:snapshots[j*2+1].exists?snapshots[j*2+1].data():null}));
    }
    const records=[], actions=[];
    for(const row of fresh) {
      if(expected.get(row.id).previous){actions.push({id:row.id,action:'already_exists'});continue;}
      const conflicts=duplicateReasons(row,[...before,...records],aliases);
      if(conflicts.some(x=>x.severity==='block'))throw Error('duplicate_new_listing_'+row.id);
      records.push(row);actions.push({id:row.id,action:'create',conflicts});
    }
    for(const patch of patches){
      const current=expected.get(patch.proposal.id);
      if(!current.previous)throw Error('missing_patch_target');
      const result=planExistingPatch(current.previous,current.metadata,patch);
      if(!result.preserve&&result.changed)records.push(result.record);
      actions.push({id:patch.proposal.id,action:result.preserve?'preserve':result.changed?'update':'unchanged',conflicts:result.conflicts});
    }
    const at=new Date().toISOString(), importId='lodging-lote8-'+randomUUID();
    await mkdir(new URL('../output/',import.meta.url),{recursive:true});
    if(apply)await writeFile(new URL('../output/lodging-lote8-before-'+importId+'.json',import.meta.url),JSON.stringify({at,businesses:before},null,2));
    const seed=await seedResearchCatalogue({db:apply?guardedSeedDb(firebase.db,root,expected,actor.uid):firebase.db,records,importId,sourceSha256,apply,at,batchSize:20});
    const after=apply?await repository.listBusinesses():before;
    if(apply)await repository.appendAudit({action:'catalogue.lodging.lote8.import',actorUid:actor.uid,importId,sourceSha256,created:seed.create,updated:seed.update,sourceRequests:0,before:before.length,after:after.length});
    const report={at,importId,projectId:RESEARCH_PROJECT,sourceSha256,apply,seed,actions,before:before.length,after:after.length,published:after.filter(x=>x.publicationStatus==='published').length};
    await writeFile(new URL('../output/lodging-lote8-'+(apply?'applied':'preview')+'.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify({...report,actions:undefined}));
    return report;
  } finally {await firebase.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await runLodgingImport();

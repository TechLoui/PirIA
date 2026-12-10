import {mkdir, writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createNagabotFirebase} from '../src/nagabot/firebase.js';
import {createFirestoreRepository} from '../src/nagabot/repository.js';
import {createCatalogueService} from '../src/nagabot/catalogue.js';
import {RESEARCH_PROJECT} from '../src/nagabot/catalogue-seed.js';

/** Export only listPublic's allowlisted published fields, never raw Firestore documents. */
export async function exportPublicDirectory() {
  const firebase=await createNagabotFirebase();
  try {
    if(firebase.db.projectId!==RESEARCH_PROJECT)throw Error('wrong_project');
    const repository=createFirestoreRepository(firebase.db), catalogue=createCatalogueService({repository,seed:[]});
    const businesses=[];
    for(let page=1;;page++){
      const result=await catalogue.listPublic({page,pageSize:100});businesses.push(...result.businesses);
      if(page>=result.pages)break;
    }
    if(businesses.length>5000||new Set(businesses.map(x=>x.id)).size!==businesses.length)throw Error('invalid_export_volume');
    const privateFields=['tenantId','internalNotes','publicationStatus','createdAt','updatedAt','updatedBy','profileVersion','document','email'];
    if(businesses.some(row=>privateFields.some(field=>Object.hasOwn(row,field))))throw Error('unexpected_private_field');
    const snapshot={version:1,fetchedAt:Math.floor(Date.now()/1000),businesses};
    const directory=new URL('../frontend-php/src/data/',import.meta.url);
    await mkdir(directory,{recursive:true});
    await writeFile(new URL('directory.json',directory),JSON.stringify(snapshot,null,2)+'\n');
    console.log(JSON.stringify({exported:businesses.length,categories:businesses.reduce((result,row)=>(result[row.category]=(result[row.category]||0)+1,result),{}),partners:businesses.filter(x=>x.isPartner).length}));
    return snapshot;
  } finally {await firebase.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await exportPublicDirectory();

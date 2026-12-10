import{pathToFileURL}from'node:url';
import{createRequire}from'node:module';
const source=process.env.SERRA_CHECKOUT_SOURCE;if(!source)throw Error('serra_source_required');
const require=createRequire(source+'/server/firebase.mjs'),{getApps,deleteApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore');
const load=name=>import(pathToFileURL(source+'/server/'+name+'.mjs').href);
if(process.env.FIREBASE_PROJECT_ID!=='serra-do-jua')throw Error('wrong_project');
const{firebaseServices}=await load('firebase'),{createArtaxClient}=await load('artax-client');
const services=firebaseServices(),app=getApps().find(a=>a.name==='serra');if(!services||!app)throw Error('firebase_required');
try{
 const db=getFirestore(app),flows=await db.collection('checkoutTestFlows').orderBy('createdAt','desc').limit(5).get();
 console.log(JSON.stringify({flows:flows.docs.map(doc=>{const s=doc.data();return{id:doc.id,state:s.state,reference:s.reference,stay:s.stay,offer:{name:s.offer?.name,roomTypeId:s.offer?.roomTypeId,rateplanId:s.offer?.rateplanId,amountCents:s.offer?.amountCents},pmsBookingId:s.pmsBookingId||null,hasGuest:Boolean(s.guest),hasPix:Boolean(s.pix),pixExpired:s.pixExpiresAt?Date.now()>s.pixExpiresAt:null};})}));
 const artax=createArtaxClient(),rooms=await artax.roomTypes(),plans=await artax.rateplans();
 console.log(JSON.stringify({rooms:rooms.map(r=>({id:r.id,name:r.name,adultsMax:r.adults_max,kidsMax:r.kids_max,units:(r.units||[]).map(u=>({id:u.id,name:u.name}))})),rateplans:plans.map(r=>({id:r.id,name:r.name}))}));
}finally{await deleteApp(app);}

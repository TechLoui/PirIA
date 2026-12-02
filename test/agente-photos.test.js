import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { Readable } from 'node:stream';
import { mkdtemp, readdir, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import express from 'express';
import { createPhotoService, downloadPhoto, optimizePhoto, resolvePhotoAddress } from '../src/reservapiri/photo-service.js';
import { createReservaPiri } from '../src/reservapiri/routes.js';
import { defaultSettings } from '../src/reservapiri/store.js';

const red=await sharp({create:{width:2400,height:1800,channels:3,background:'#b9470b'}}).jpeg().toBuffer();
const publicLookup=async()=>[{address:'93.184.216.34',family:4}];
async function cacheDirectory(t){
 const directory=await mkdtemp(path.join(tmpdir(),'agente-photo-'));
 t.after(async()=>{for(const item of await readdir(directory,{withFileTypes:true})){if(item.isFile())await unlink(path.join(directory,item.name));}await rmdir(directory);});
 return directory;
}
function mockRequest(handler){
 return(url,options,callback)=>{
  const req=new EventEmitter();req.destroy=()=>{};
  queueMicrotask(()=>{
   const spec=handler(url,options),res=Readable.from(spec.chunks||[red]);
   res.statusCode=spec.status||200;res.headers=spec.headers||{'content-type':'image/jpeg'};callback(res);
  });
  return req;
 };
}

test('photo downloader pins a public DNS address and sends no cookies or authorization',async()=>{
 const result=await downloadPhoto('https://photos.example.com/casa.jpg',{lookup:publicLookup,request:mockRequest((url,options)=>{
  assert.equal(url.hostname,'photos.example.com');assert.equal(options.rejectUnauthorized,true);assert.equal(options.agent,false);
  assert.equal(options.headers.Authorization,undefined);assert.equal(options.headers.Cookie,undefined);
  options.lookup(url.hostname,{all:true},(error,addresses)=>{assert.equal(error,null);assert.deepEqual(addresses,[{address:'93.184.216.34',family:4}]);});
  return{};
 })});
 assert.deepEqual(result,red);
});

test('photo downloader blocks private, link local, mapped IPv6 and mixed DNS before connecting',async()=>{
 for(const [address,family] of [['127.0.0.1',4],['10.0.0.1',4],['169.254.169.254',4],['100.64.1.1',4],['192.168.0.2',4],['::1',6],['::2',6],['::ffff:127.0.0.1',6],['fe80::1',6],['2001:db8::1',6],['fc00::1',6]]){
  await assert.rejects(downloadPhoto('https://photos.example.com/x',{lookup:async()=>[{address,family}],request(){assert.fail('Private network must not be contacted');}}),/não é público/);
 }
 await assert.rejects(resolvePhotoAddress('photos.example.com',async()=>[{address:'93.184.216.34',family:4},{address:'127.0.0.1',family:4}]),/não é público/);
 assert.deepEqual(await resolvePhotoAddress('photos.example.com',async()=>[{address:'2606:4700:4700::1111',family:6}]),{address:'2606:4700:4700::1111',family:6});
 for(const url of ['http://photos.example.com/x','https://127.0.0.1/x','https://user:secret@photos.example.com/x','https://photos.example.com:444/x','https://local.internal/x'])await assert.rejects(downloadPhoto(url),/HTTPS público/);
});

test('redirects are revalidated and remote bodies are bounded by bytes and content type',async()=>{
 let calls=0;
 await assert.rejects(downloadPhoto('https://photos.example.com/x',{lookup:publicLookup,request:mockRequest(()=>{calls++;return{status:302,headers:{location:'https://127.0.0.1/private'}};})}),/HTTPS público/);
 assert.equal(calls,1);
 await assert.rejects(downloadPhoto('https://photos.example.com/x',{lookup:publicLookup,maxBytes:32,request:mockRequest(()=>({chunks:[Buffer.alloc(40)]}))}),/limite permitido/);
 await assert.rejects(downloadPhoto('https://photos.example.com/x',{lookup:publicLookup,request:mockRequest(()=>({headers:{'content-type':'text/html'},chunks:[Buffer.from('<script>secret</script>')]}))}),/carregar esta foto/);
});

test('real image optimization limits thumbnail and WhatsApp dimensions and rejects truncated images',async()=>{
 const thumbnail=await optimizePhoto(red,'thumbnail'),message=await optimizePhoto(red,'message');
 const thumbInfo=await sharp(thumbnail).metadata(),messageInfo=await sharp(message).metadata();
 assert.equal(thumbInfo.format,'webp');assert.ok(thumbInfo.width<=960&&thumbInfo.height<=720);
 assert.equal(messageInfo.format,'jpeg');assert.ok(messageInfo.width<=1600&&messageInfo.height<=1600);
 assert.ok(thumbnail.length<red.length);assert.ok(message.length<red.length);
 await assert.rejects(optimizePhoto(red.subarray(0,100),'thumbnail'),/incompleta/);
 await assert.rejects(optimizePhoto(Buffer.from('<svg></svg>'),'thumbnail'),/incompleta/);
});

test('concurrent requests share one download and optimized disk cache survives restart',async t=>{
 const directory=await cacheDirectory(t);let downloads=0,optimizations=0;
 const service=createPhotoService({directory,download:async()=>{downloads++;return red;},optimize:async(...args)=>{optimizations++;return optimizePhoto(...args);}});
 const results=await Promise.all(Array.from({length:8},()=>service.load('https://photos.example.com/elizabeth.jpg')));
 assert.equal(downloads,1);assert.equal(optimizations,1);assert.ok(results.every(r=>r.etag===results[0].etag));
 await service.close();
 const restored=createPhotoService({directory,download:async()=>assert.fail('Disk cache must avoid remote download')});
 assert.deepEqual((await restored.load('https://photos.example.com/elizabeth.jpg')).buffer,results[0].buffer);
 await restored.close();
});

test('photos remain separate by URL and variant, failures retry after a short cooldown',async t=>{
 const directory=await cacheDirectory(t);let downloads=0,clock=Date.now(),fail=true;
 const service=createPhotoService({directory,now:()=>clock,download:async url=>{downloads++;if(url.includes('broken')&&fail)throw Error('private upstream details');return Buffer.from(url);},optimize:async(bytes,variant)=>Buffer.from(`${bytes.toString()}:${variant}`)});
 const a=await service.load('https://photos.example.com/elizabeth.jpg'),b=await service.load('https://photos.example.com/jardim.jpg'),c=await service.load('https://photos.example.com/elizabeth.jpg',{variant:'message'});
 assert.notEqual(a.etag,b.etag);assert.notEqual(a.etag,c.etag);
 await assert.rejects(service.load('https://photos.example.com/broken.jpg'),/carregar esta foto/);
 await assert.rejects(service.load('https://photos.example.com/broken.jpg'),/carregar esta foto/);
 assert.equal(downloads,4);clock+=16000;fail=false;
 await service.load('https://photos.example.com/broken.jpg');assert.equal(downloads,5);
 await service.close();
});

test('photo processing concurrency and disk footprint are bounded',async t=>{
 const directory=await cacheDirectory(t);let active=0,peak=0;
 const service=createPhotoService({directory,concurrency:2,maxMemoryBytes:250,maxDiskBytes:250,maxEntries:2,
  download:async url=>{active++;peak=Math.max(active,peak);await new Promise(resolve=>setTimeout(resolve,5));active--;return Buffer.from(url);},optimize:async()=>Buffer.alloc(120)});
 await Promise.all(Array.from({length:7},(_,i)=>service.load(`https://photos.example.com/${i}.jpg`)));
 assert.ok(peak<=2);assert.ok(service.getStatus().memoryBytes<=250);
 assert.ok((await readdir(directory)).length<=2);await service.close();
});

test('admin photo endpoint requires authentication and resolves only the registered property image',async t=>{
 const calls=[],store={adminToken:'photo-http-test-only-token',data:{settings:defaultSettings(),conversations:[],bookings:[],messageIds:[]},save(){},close(){}};
 const photos={async load(url,options){calls.push({url,options});return{buffer:Buffer.from('test-only-photo'),contentType:'image/webp',etag:'"photo-test"'};},close(){}};
 const service=createReservaPiri({store,photoService:photos,publicUrl:'http://photos.example.com',authEnv:{},reconcile:false,mode:'demo',whatsapp:{getStatus:()=>({status:'disconnected'}),close(){}},payments:{mode:'demo',integrations:()=>({mode:'demo'})}});
 const app=express();app.use(service.router);const server=app.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));await service.close();});
 const base=`http://127.0.0.1:${server.address().port}/api/agente/admin/properties`;
 assert.equal((await fetch(`${base}/casa-elizabeth/photos/0`)).status,401);assert.equal(calls.length,0);
 const headers={Authorization:`Bearer ${store.adminToken}`};
 const response=await fetch(`${base}/casa-elizabeth/photos/0?variant=thumbnail&url=https://attacker.example/x`,{headers});
 assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'image/webp');assert.match(response.headers.get('cache-control'),/private/);
 assert.equal(calls[0].url,store.data.properties.find(p=>p.id==='casa-elizabeth').photos[0].url);
 assert.equal((await fetch(`${base}/casa-elizabeth/photos/0`,{headers:{...headers,'If-None-Match':'"photo-test"'}})).status,304);
 assert.equal((await fetch(`${base}/unknown-property/photos/0`,{headers})).status,404);
 assert.equal((await fetch(`${base}/casa-elizabeth/photos/99`,{headers})).status,404);
 assert.equal((await fetch(`${base}/casa-elizabeth/photos/0?variant=original`,{headers})).status,422);
});

test('WhatsApp uses cached photo buffers, skips one failed image and never persists binary photo data',async()=>{
 const sent=[],snapshots=[],store={adminToken:'photo-message-test-only-token',data:{settings:{...defaultSettings(),allowedPhones:[],deepseekApiKey:'unit-only-model-key'},conversations:[],bookings:[],messageIds:[]},save(){snapshots.push(JSON.stringify(store.data));},close(){}};
 let loads=0;
 const photos={async load(_url,{variant}){assert.equal(variant,'message');loads++;if(loads===2)throw Error('Photo source unavailable');return{buffer:Buffer.from(`optimized-photo-${loads}`)};},close(){}};
 const service=createReservaPiri({store,photoService:photos,authEnv:{},publicUrl:'http://photos.example.com',mode:'demo',reconcile:false,
  whatsapp:{getStatus:()=>({status:'connected'}),async send(_jid,payload){sent.push(payload);},close(){}},payments:{mode:'demo',integrations:()=>({mode:'demo'})},
  engineOptions:{allowedPhones:[],typingDelay:async()=>{},deepseek:async({execute})=>{await execute('photos',{propertyId:'casa-jardim-piri',limit:3});return'';}}});
 try{
  const result=await service.engine.receive({source:'whatsapp',jid:'5511900000000@s.whatsapp.net',text:'Pode me enviar algumas fotos?'});
  assert.equal(loads,3);assert.equal(sent.length,2);assert.ok(sent.every(payload=>Buffer.isBuffer(payload.imageBuffer)&&!payload.imageUrl));
  assert.ok(result.conversation.messages.some(message=>message.delivery==='partial'&&message.deliveredCount===2));
  assert.equal(result.conversation.propertyId,null,'Research photos must not select a reservation preference.');
  assert.ok(snapshots.every(value=>!value.includes('imageBuffer')&&!value.includes('optimized-photo-')));
 }finally{await service.close();}
});

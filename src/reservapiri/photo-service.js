import { get as httpsGet } from 'node:https';
import { lookup as dnsLookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const blocked4 = new BlockList(), blocked6 = new BlockList();
for (const [network, bits] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',4],['240.0.0.0',4]]) blocked4.addSubnet(network,bits,'ipv4');
for (const [network,bits] of [['::',128],['::1',128],['::ffff:0:0',96],['64:ff9b::',96],['100::',64],['2001:db8::',32],['2002::',16],['fc00::',7],['fe80::',10],['ff00::',8]]) blocked6.addSubnet(network,bits,'ipv6');
const fault = (message = 'Não foi possível carregar esta foto.', status = 502) => Object.assign(new Error(message), { code: 'AGENTE_PHOTO_UNAVAILABLE', status });
const digest = value => createHash('sha256').update(value).digest('hex');
const presets = { thumbnail: { width:960,height:720,format:'webp',contentType:'image/webp' }, message: { width:1600,height:1600,format:'jpeg',contentType:'image/jpeg' } };

function photoUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw fault('Endereço de foto inválido.',422); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port && url.port !== '443' || isIP(url.hostname) || /[:\[\]]/.test(url.hostname) || !url.hostname.includes('.') || /(^|\.)(localhost|local|internal|test|invalid)$/.test(url.hostname)) throw fault('A foto precisa de um endereço HTTPS público.',422);
  url.hash = '';
  return url;
}

export async function resolvePhotoAddress(hostname, lookup = dnsLookup) {
  let addresses;
  try { addresses = await lookup(hostname,{ all:true,verbatim:true }); } catch { throw fault(); }
  if (!addresses?.length || addresses.some(({address,family}) => ![4,6].includes(family) || !isIP(address) || family===6 && !/^[23][a-f0-9]{3}:/i.test(address) || (family === 4 ? blocked4 : blocked6).check(address,family === 4 ? 'ipv4' : 'ipv6'))) throw fault('O destino da foto não é público.',422);
  return addresses.find(item => item.family === 4) || addresses[0];
}

/** Public HTTPS only, pinned DNS per hop, no cookies/tokens, bounded redirects/body/time. */
export async function downloadPhoto(value, { lookup=dnsLookup, request=httpsGet, maxBytes=10*1024*1024, timeoutMs=12000, redirects=2, deadline=Date.now()+timeoutMs } = {}) {
  const url=photoUrl(value), remaining=deadline-Date.now();
  if (remaining<=0) throw fault();
  let timer;
  const pinned = await Promise.race([
    resolvePhotoAddress(url.hostname,lookup),
    new Promise((_,reject) => { timer=setTimeout(()=>reject(fault()),remaining); timer.unref?.(); }),
  ]).finally(()=>clearTimeout(timer));
  const timeLeft=deadline-Date.now();
  if (timeLeft<=0) throw fault();
  const result = await new Promise((resolve,reject) => {
    let req, settled=false;
    const finish=(error,result) => { if(settled)return;settled=true;clearTimeout(timeout);error?reject(error):resolve(result); };
    const timeout=setTimeout(()=>{req?.destroy();finish(fault());},timeLeft); timeout.unref?.();
    try {
      req=request(url,{
        agent:false, rejectUnauthorized:true, servername:url.hostname,
        headers:{ Accept:'image/jpeg,image/png,image/webp,image/avif', 'User-Agent':'AgenteZanotto-PropertyPhotos/1.0', 'Accept-Encoding':'identity' },
        lookup:(_host,options,callback)=>{ const cb=typeof options==='function'?options:callback;cb(null,options?.all?[pinned]:pinned.address,pinned.family); },
      },res=>{
        res.on('error',()=>finish(fault()));
        if([301,302,303,307,308].includes(res.statusCode)){
          res.destroy();req?.destroy();
          if(!res.headers.location || redirects<=0)return finish(fault());
          let location;try{location=new URL(res.headers.location,url).href;}catch{return finish(fault());}
          return finish(null,{redirect:location});
        }
        const mime=String(res.headers['content-type']||'').split(';')[0].trim().toLowerCase();
        if(res.statusCode!==200 || mime && !['image/jpeg','image/png','image/webp','image/avif','application/octet-stream'].includes(mime) || Number(res.headers['content-length']||0)>maxBytes){res.destroy();return finish(fault());}
        let size=0;const chunks=[];
        res.on('data',chunk=>{size+=chunk.length;if(size>maxBytes){res.destroy();req?.destroy();finish(fault('A foto excede o limite permitido.',422));}else chunks.push(chunk);});
        res.on('end',()=>finish(size ? null : fault(),Buffer.concat(chunks)));
        res.on('aborted',()=>finish(fault()));res.on('error',()=>finish(fault()));
      });
      req.on('error',()=>finish(fault()));
    } catch { finish(fault()); }
  });
  return result.redirect ? downloadPhoto(result.redirect,{lookup,request,maxBytes,timeoutMs,redirects:redirects-1,deadline}) : result;
}

export async function optimizePhoto(buffer, variant='thumbnail') {
  const preset=presets[variant];if(!preset)throw fault('Versão de foto inválida.',422);
  try {
    const jpeg=buffer.length>3&&buffer[0]===255&&buffer[1]===216&&buffer[2]===255;
    const png=buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
    const webp=buffer.toString('ascii',0,4)==='RIFF'&&buffer.toString('ascii',8,12)==='WEBP';
    const avif=buffer.toString('ascii',4,8)==='ftyp'&&buffer.subarray(8,32).includes(Buffer.from('avif'));
    if(!jpeg&&!png&&!webp&&!avif)throw fault();
    const image=sharp(buffer,{limitInputPixels:40_000_000,sequentialRead:true,failOn:'warning'});
    const metadata=await image.metadata();
    if(!['jpeg','png','webp','heif','avif'].includes(metadata.format) || (metadata.pages||1)>1)throw fault();
    const pipeline=image.rotate().resize({width:preset.width,height:preset.height,fit:'inside',withoutEnlargement:true});
    const output=await (preset.format==='webp'?pipeline.webp({quality:78,effort:3}):pipeline.jpeg({quality:83,mozjpeg:true})).toBuffer();
    if(output.length>10*1024*1024)throw fault();
    return output;
  } catch { throw fault('Esta foto está incompleta ou em formato não suportado.'); }
}

/** URL-addressed optimized variants; original images/bytes never enter Firestore. */
export function createPhotoService({directory,download=downloadPhoto,optimize=optimizePhoto,now=Date.now,ttlMs=86400000,maxMemoryBytes=24*1024*1024,maxDiskBytes=192*1024*1024,maxEntries=320,concurrency=2}={}) {
  if(!path.isAbsolute(directory||'') || path.resolve(directory)===path.parse(path.resolve(directory)).root)throw new Error('Use um diretório de cache de fotos exclusivo.');
  const memory=new Map(),pending=new Map(),originals=new Map(),negative=new Map(),waiters=[];
  let memoryBytes=0,active=0,closed=false,pruning,pruneRequested=false;
  const cacheDirectory=path.resolve(directory);
  const remember=(key,item)=>{
    if(memory.has(key))memoryBytes-=memory.get(key).buffer.length;
    memory.delete(key);memory.set(key,item);memoryBytes+=item.buffer.length;
    while(memoryBytes>maxMemoryBytes || memory.size>maxEntries){const first=memory.keys().next().value;memoryBytes-=memory.get(first).buffer.length;memory.delete(first);}
  };
  const limited=async fn=>{
    if(active>=concurrency){if(waiters.length>=80)throw fault('As fotos estão sendo preparadas. Tente novamente em instantes.',429);await new Promise(resolve=>waiters.push(resolve));}
    else active++;
    try{return await fn();}finally{const next=waiters.shift();if(next)next();else active--;}
  };
  const prune=()=> {pruneRequested=true;return pruning ||= (async()=>{do{pruneRequested=false;
    let entries;try{entries=await readdir(cacheDirectory,{withFileTypes:true});}catch{return;}
    const files=[];
    for(const entry of entries){if(!entry.isFile() || !/^[a-f0-9]{64}\.(webp|jpg)$/.test(entry.name))continue;const filename=path.join(cacheDirectory,entry.name);const info=await stat(filename).catch(()=>null);if(info)files.push({filename,size:info.size,time:info.mtimeMs});}
    files.sort((a,b)=>b.time-a.time);let bytes=0;
    for(let index=0;index<files.length;index++){const file=files[index];bytes+=file.size;if(index>=maxEntries || bytes>maxDiskBytes || now()-file.time>ttlMs)await unlink(file.filename).catch(()=>{});}
  }while(pruneRequested);})().finally(()=>{pruning=null;});};
  async function load(value,{variant='thumbnail'}={}) {
    if(closed)throw fault();
    const preset=presets[variant];if(!preset)throw fault('Versão de foto inválida.',422);
    const url=photoUrl(value).href,key=digest(`property-photo-v1:${variant}:${url}`);
    const hit=memory.get(key);
    if(hit && hit.expiresAt>now()){remember(key,hit);return {...hit,buffer:hit.buffer};}
    if(hit){memory.delete(key);memoryBytes-=hit.buffer.length;}
    if(negative.get(key)>now())throw fault();negative.delete(key);
    if(pending.has(key))return pending.get(key);
    const filename=path.join(cacheDirectory,`${key}.${preset.format==='webp'?'webp':'jpg'}`);
    const work=(async()=>{
      const info=await stat(filename).catch(()=>null);
      if(info?.isFile() && now()-info.mtimeMs<ttlMs && info.size>0 && info.size<10*1024*1024){
        const buffer=await readFile(filename);
        const item={buffer,contentType:preset.contentType,etag:`"${digest(buffer)}"`,expiresAt:info.mtimeMs+ttlMs};remember(key,item);return item;
      }
      return limited(async()=>{
        let original=originals.get(url);
        if(!original){original=download(url);originals.set(url,original);original.finally(()=>{if(originals.get(url)===original)originals.delete(url);}).catch(()=>{});}
        const buffer=await optimize(await original,variant);
        const item={buffer,contentType:preset.contentType,etag:`"${digest(buffer)}"`,expiresAt:now()+ttlMs};remember(key,item);
        const temporary=`${filename}.${randomUUID()}.tmp`;
        try{await mkdir(cacheDirectory,{recursive:true,mode:0o700});await writeFile(temporary,buffer,{flag:'wx',mode:0o600});await rename(temporary,filename);await prune();}catch{await unlink(temporary).catch(()=>{});/* Memory delivery remains usable when the optional cache disk is full. */}
        return item;
      });
    })().catch(error=>{negative.set(key,now()+15000);while(negative.size>maxEntries)negative.delete(negative.keys().next().value);throw error?.code==='AGENTE_PHOTO_UNAVAILABLE'?error:fault();}).finally(()=>pending.delete(key));
    pending.set(key,work);return work;
  }
  return {load,async close(){closed=true;await Promise.allSettled([...pending.values()]);await pruning;memory.clear();originals.clear();negative.clear();memoryBytes=0;},getStatus(){return{cached:memory.size,pending:pending.size,memoryBytes};}};
}

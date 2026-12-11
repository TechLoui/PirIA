import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
const origin='https://vagafogo.com.br',out=path.resolve(process.argv[2]||'output/vagafogo-site');
await fs.mkdir(out,{recursive:true});
const read=async url=>{const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('HTTP '+r.status);const b=Buffer.from(await r.arrayBuffer());if(b.length>12*1024*1024)throw Error('Oversized resource');return{bytes:b,type:r.headers.get('content-type')||''};};
const html=(await read(origin+'/')).bytes.toString('utf8');
const scripts=[...html.matchAll(/<script\b[^>]*src=["']([^"']+)["']/gi)].map(m=>new URL(m[1],origin)).filter(u=>u.origin===origin&&u.pathname.endsWith('.js'));
const assets=new Set(),seen=new Set();
for(let index=0;index<scripts.length&&index<50;index++){
 const u=scripts[index];if(seen.has(u.href))continue;seen.add(u.href);const js=(await read(u.href)).bytes.toString('utf8');
 for(const m of js.matchAll(/["'](\/assets\/[A-Za-z0-9_.-]+\.(?:webp|jpe?g|png))["']/g))if(/\/(?:hero|brunch|trilhaecologica|educacaoambiental|historia|logo|vagafogo)[-_]/i.test(m[1]))assets.add(m[1]);
 for(const m of js.matchAll(/["']((?:\/?assets\/|\.\/)[A-Za-z0-9_.-]+\.js)["']/g)){
  const chunk=new URL(m[1],m[1].startsWith('assets/')?origin+'/':u.href);
  if(chunk.origin===origin&&!/(?:Admin|Agente|Dashboard|Login|Reserva|Config)/i.test(path.basename(chunk.pathname))&&!seen.has(chunk.href)&&!scripts.some(s=>s.href===chunk.href))scripts.push(chunk);
 }
}
const rows=[];const paths=[...assets].slice(0,100);
for(let i=0;i<paths.length;i+=4){const results=await Promise.allSettled(paths.slice(i,i+4).map(async p=>{const resource=await read(origin+p);if(!/^image\//.test(resource.type))throw Error('Not an image');const filename=path.basename(p);await fs.writeFile(path.join(out,filename),resource.bytes);return{url:origin+p,file:filename,sizeBytes:resource.bytes.length,sha256:createHash('sha256').update(resource.bytes).digest('hex'),sourceUrl:origin+'/',attribution:'Foto de divulgação — Santuário Vagafogo',publicationStatus:'collected',checkedAt:new Date().toISOString()};}));for(let j=0;j<results.length;j++)rows.push(results[j].status==='fulfilled'?results[j].value:{url:origin+paths[i+j],error:results[j].reason.message});}
await fs.writeFile(path.join(out,'manifest.json'),JSON.stringify({at:new Date().toISOString(),source:origin,instagram:{url:'https://www.instagram.com/vagafogo/',status:'public_access_unavailable'},photos:rows},null,2));
console.log(JSON.stringify({output:out,downloaded:rows.filter(r=>r.file).length,failures:rows.filter(r=>r.error).length,bytes:rows.reduce((s,r)=>s+(r.sizeBytes||0),0)}));

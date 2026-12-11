import {createHash} from 'node:crypto';
import {load} from 'cheerio';

const MAX_BYTES=3*1024*1024;
const clean=(value,max=160)=>String(value||'').replace(/[\x00-\x1f\x7f\ufeff]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
const fold=value=>clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const unavailable=()=>Object.assign(new Error('O conteúdo oficial do Artax não pôde ser conferido.'),{code:'ARTAX_CONTENT_UNAVAILABLE',status:503});
export function officialArtaxOrigin(value){
  try{const u=new URL(value);if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&/^[a-z0-9]+(?:-[a-z0-9]+)*\.artaxnet\.com$/.test(u.hostname))return u.origin;}catch{}
  throw unavailable();
}
export function artaxPhotoUrl(value,origin){
  try{const u=new URL(value,origin);if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&u.hostname==='artaxnet-assets.s3.amazonaws.com'&&/^\/uploads\/(?:properties|roomTypes)\/[A-Za-z0-9/_.-]+\.(?:jpe?g|png|webp)$/i.test(u.pathname))return u.href;}catch{}
  return '';
}
function images($,root,origin){
  const found=[];
  for(const e of root.find('[x-data]').addBack('[x-data]').toArray()){
    const raw=$(e).attr('x-data')||'',match=raw.match(/\bimages:\s*JSON\.parse\('((?:[^'\\]|\\.)*)'\)/);
    if(!match||match[1].length>100000)continue;
    try{
      // Decode a quoted JSON string, never execute Alpine/JavaScript from upstream.
      const list=JSON.parse(JSON.parse('"'+match[1].replace(/"/g,'\\"').replace(/\\'/g,"'")+'"'));
      if(Array.isArray(list)&&list.length<=200)for(const value of list)if(typeof value==='string')found.push(artaxPhotoUrl(value,origin));
    }catch{}
  }
  if(!found.some(Boolean))for(const e of root.find('img[src]').toArray())found.push(artaxPhotoUrl($(e).attr('src'),origin));
  return [...new Set(found.filter(Boolean))].slice(0,80);
}
function document(html,{sourceUrl,expectedName}){
  const origin=officialArtaxOrigin(sourceUrl);
  if(typeof html!=='string'||Buffer.byteLength(html)>MAX_BYTES||!clean(expectedName))throw unavailable();
  const $=load(html);$('script,style,noscript,template,nav,header,footer').remove();
  const main=$('main').length?$('main'):$('body');
  if(!main.find('h1,h2,h3').toArray().some(e=>fold($(e).text())===fold(expectedName)))throw unavailable();
  return {$,main,origin};
}
export function parseArtaxPropertyContent(html,{sourceUrl,expectedName,now=Date.now()}={}){
  const {$,main,origin}=document(html,{sourceUrl,expectedName});
  const description=clean(main.find('.leading-relaxed').first().text(),1600);
  if(description.length<20)throw unavailable();
  const section=label=>main.find('h3,h4,h5').filter((_,e)=>fold($(e).text())===fold(label)).first().parent();
  const rules=section('Regras da casa').find('li').toArray().map(e=>clean($(e).text(),300));
  const cancellation=clean(section('Políticas de cancelamento').text().replace(/Políticas de cancelamento/i,''),500);
  const photos=images($,main,origin).filter(url=>new URL(url).pathname.startsWith('/uploads/properties/'));
  const content={provider:'artax',readOnly:true,propertyName:clean(expectedName),sourceUrl:origin+'/',description,houseRules:rules.slice(0,12),...(cancellation?{cancellationPolicyLabel:cancellation}:{}),photos:photos.map(url=>({url,caption:clean(expectedName),sourceUrl:origin+'/'})),checkedAt:new Date(now).toISOString()};
  return {...content,version:createHash('sha256').update(JSON.stringify({...content,checkedAt:undefined})).digest('hex')};
}
/** Static accommodation descriptions only: prices/stock shown for the sample stay are deliberately excluded. */
export function parseArtaxRoomContent(html,{sourceUrl,expectedName}={}){
  const {$,main,origin}=document(html,{sourceUrl,expectedName}),rooms=[];
  for(const e of main.find('div.border.rounded-xl').toArray()){
    const card=$(e),name=clean(card.find('h2').first().text());
    if(!name||fold(name)===fold(expectedName))continue;
    const description=clean(card.find('p.text-gray-700.leading-relaxed').first().text(),1200);
    const capacityText=clean(card.find('p').filter((_,p)=>/Capacidade máx\./i.test($(p).text())).first().text());
    const capacity=Number(capacityText.match(/\bx\s*(\d{1,3})\b/)?.[1]);
    const amenities=[...new Set(card.find('span.ml-2.min-w-0.truncate').toArray().map(e=>clean($(e).text(),100)).filter(Boolean))].slice(0,30);
    const photos=images($,card,origin).filter(url=>new URL(url).pathname.startsWith('/uploads/roomTypes/'));
    if(!description||!photos.length||rooms.some(r=>r.name===name))continue;
    rooms.push({name,description,...(capacity>=1&&capacity<=100?{maxGuests:capacity}:{}),amenities,photos:photos.map(url=>({url,caption:name,sourceUrl:origin+'/'}))});
    if(rooms.length>=40)break;
  }
  return rooms;
}
async function readHtml(response){
  if(!response.ok||response.redirected||!/^text\/html(?:\s*;|$)/i.test(response.headers.get('content-type')||'')||Number(response.headers.get('content-length'))>MAX_BYTES||!response.body?.getReader)throw unavailable();
  const reader=response.body.getReader(),chunks=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BYTES){void reader.cancel().catch(()=>{});throw unavailable();}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
  return Buffer.concat(chunks,size).toString('utf8');
}
export function createArtaxContentSource({fetchImpl=fetch,now=Date.now,timeoutMs=5000,cacheMs=600000}={}){
  if(typeof fetchImpl!=='function'||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>7000||!Number.isInteger(cacheMs)||cacheMs<0||cacheMs>3600000)throw unavailable();
  const cache=new Map(),pending=new Map();
  return {async getContent({tenantId,sourceUrl,expectedName,credentialVersion='',signal}={}){
    const origin=officialArtaxOrigin(sourceUrl);
    if(!/^[A-Za-z0-9_-]{1,128}$/.test(tenantId||'')||signal?.aborted)throw unavailable();
    const key=JSON.stringify([tenantId,credentialVersion,origin,expectedName]),cached=cache.get(key);
    if(cached&&cached.until>now())return structuredClone(cached.value);
    if(!pending.has(key)){
      if(pending.size>=6)throw unavailable();
      const work=(async()=>{
        const controller=new AbortController();let timer;
        try{
          const request=(async()=>{const response=await fetchImpl(origin+'/',{method:'GET',redirect:'error',signal:controller.signal,headers:{Accept:'text/html','Accept-Language':'pt-BR,pt;q=0.9'}});return parseArtaxPropertyContent(await readHtml(response),{sourceUrl:origin,expectedName,now:now()});})();
          const value=await Promise.race([request,new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(unavailable());},timeoutMs);})]);
          if(controller.signal.aborted)throw unavailable();
          cache.set(key,{value,until:now()+cacheMs});while(cache.size>100)cache.delete(cache.keys().next().value);return value;
        }catch{throw unavailable();}finally{clearTimeout(timer);}
      })();pending.set(key,work);void work.finally(()=>pending.delete(key)).catch(()=>{});
    }
    const value=await pending.get(key);if(signal?.aborted)throw unavailable();return structuredClone(value);
  }};
}

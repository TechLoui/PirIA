import test from 'node:test';
import assert from 'node:assert/strict';
import {createArtaxContentSource,officialArtaxOrigin,parseArtaxPropertyContent,parseArtaxRoomContent} from '../src/nagabot/adapters/artax-content.js';
const sourceUrl='https://hotel-a.artaxnet.com/',expectedName='Hotel A';
const photo='https://artaxnet-assets.s3.amazonaws.com/uploads/properties/2026-02/garden.jpg';
const roomPhoto='https://artaxnet-assets.s3.amazonaws.com/uploads/roomTypes/2026-02/suite.jpg';
const gallery=urls=>`<div x-data="{ images: JSON.parse('${JSON.stringify(urls).replace(/"/g,'&quot;')}') }"></div>`;
const html=`<main><h2>Hotel A</h2><div class="leading-relaxed">Hospedagem para casais. Café da manhã até às 11h.</div>${gallery([photo,'https://other.test/private.jpg'])}<div><h4>Regras da casa</h4><ul><li>Check-in após 14:00</li><li>Check-out antes das 12:00</li></ul></div><div><h5>Políticas de cancelamento</h5><p>Conforme tarifa</p></div></main>`;
const response=()=>new Response(html,{headers:{'content-type':'text/html; charset=UTF-8'}});
test('official content has bounded public facts and gallery, excludes other hosts, script instructions and inventory',()=>{
  const value=parseArtaxPropertyContent(html+'<script>secret_token="private"</script>',{sourceUrl,expectedName,now:0});
  assert.equal(value.provider,'artax');assert.equal(value.photos.length,1);assert.equal(value.photos[0].url,photo);assert.match(value.description,/11h/);assert.equal(value.houseRules.length,2);assert.equal(value.checkedAt,'1970-01-01T00:00:00.000Z');
  assert.ok(!JSON.stringify(value).includes('private'));assert.equal(value.available,undefined);assert.equal(value.price,undefined);
  for(const url of ['http://hotel-a.artaxnet.com','https://hotel-a.artaxnet.com.evil.test','https://localhost','https://u:p@hotel-a.artaxnet.com','https://127.0.0.1'])assert.throws(()=>officialArtaxOrigin(url));
  assert.throws(()=>parseArtaxPropertyContent(html,{sourceUrl,expectedName:'Hotel B'}));
});
test('room metadata includes description, capacity and photos without dated rates, quantities or hidden OTA prices',()=>{
  const body=html.replace('</main>',`<div class="border rounded-xl"><h2>Suíte Azul</h2><p>Capacidade máx. x 2</p><p class="text-gray-700 leading-relaxed">Suíte com varanda.</p><span class="ml-2 min-w-0 truncate">Cama King</span>${gallery([roomPhoto])}<p>Resta 1 quarto</p><span>R$ 999,00</span></div></main>`);
  const rooms=parseArtaxRoomContent(body,{sourceUrl,expectedName});assert.equal(rooms.length,1);assert.equal(rooms[0].maxGuests,2);assert.deepEqual(rooms[0].amenities,['Cama King']);assert.equal(rooms[0].photos[0].url,roomPhoto);assert.ok(!JSON.stringify(rooms).includes('999'));assert.equal(rooms[0].availableUnits,undefined);
});
test('content cache is tenant/source/credential scoped, coalesces, expires and sends no PMS credentials',async()=>{
  let time=0;const calls=[];const source=createArtaxContentSource({now:()=>time,cacheMs:100,fetchImpl:async(url,options)=>{calls.push({url,options});return response();}}),raw={tenantId:'a',sourceUrl,expectedName,credentialVersion:'v1'};
  const [one,two]=await Promise.all([source.getContent(raw),source.getContent(raw)]);assert.deepEqual(one,two);assert.equal(calls.length,1);assert.equal(calls[0].options.method,'GET');assert.equal(calls[0].options.redirect,'error');assert.equal(calls[0].options.headers.Authorization,undefined);
  await source.getContent({...raw,tenantId:'b'});await source.getContent({...raw,credentialVersion:'v2'});assert.equal(calls.length,3);time=101;await source.getContent(raw);assert.equal(calls.length,4);
});
test('source failure and hanging fetch time out without claiming empty content or executing upstream code',async()=>{
  const raw={tenantId:'a',sourceUrl,expectedName};
  for(const fetchImpl of [async()=>new Response('no',{status:500}),async()=>new Response(html,{headers:{'content-type':'application/json'}}),async()=>new Promise(()=>{})]){
    const s=createArtaxContentSource({fetchImpl,timeoutMs:15});await assert.rejects(s.getContent(raw),{code:'ARTAX_CONTENT_UNAVAILABLE'});
  }
  const source=createArtaxContentSource({fetchImpl:async()=>response()});const c=new AbortController();c.abort();await assert.rejects(source.getContent({...raw,signal:c.signal}));
});

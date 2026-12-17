import test from 'node:test';
import assert from 'node:assert/strict';
import { createCityWhatsApp } from '../src/nagabot/city-whatsapp.js';
import { businessCoordinates, straightLineMeters, directionsLink, mapsLink } from '../src/nagabot/city-navigation.js';

const phone = '5562999990011', point = { latitude: -15.852, longitude: -48.959 };
const photo = { provider: 'official_website', reviewStatus: 'approved', displayAllowed: true, url: 'https://photos.pousada.com/p.jpg', attribution: 'Acervo da pousada', sourceUrl: 'https://pousada.com/galeria' };
const place = (id = 'aurora', patch = {}) => ({ id, name: 'Pousada Aurora', category: 'hospedagem', address: 'Centro, Pirenópolis', verificationStatus: 'documented', location: point, website: 'https://pousada.com/', photos: [photo], ...patch });
function fixture(options = {}) {
  const sends = [], images = [], pins = [], calls = [], editorial = [], seen = new Set(); let seq = 0, clock = 1000000, authorized = true, records = [place()];
  const chat = { async chat(input) { calls.push(input); return { reply: 'Conheça a Pousada Aurora.', sources: records }; } };
  const adapter = createCityWhatsApp({ enabled: true, ambassadors: { async receiveTrusted(input) { editorial.push(input); const duplicate = seen.has(input.id); seen.add(input.id); return { role: 'ambassador', route: 'conversation', duplicate }; }, async isAuthorizedPhone() { return authorized; } }, publicChat: chat,
    sendText: async x => sends.push(x), sendImage: async x => images.push(x), sendLocation: async x => pins.push(x), loadPhoto: async () => Buffer.from([255, 216, 255, 217]), getBusiness: async id => records.find(row => row.id === id), now: () => clock, ...options });
  const event = (text, extra = {}) => adapter.receive({ phone, id: 'event-' + (++seq), jid: phone + '@s.whatsapp.net', text, ...extra });
  return { adapter, event, sends, images, pins, calls, editorial, setRecords: value => { records = value; }, advance: ms => { clock += ms; }, revoke: () => { authorized = false; } };
}
test('photos and pins follow the named public business, retain credits and never spend another model call for a follow-up', async () => {
  const f = fixture(); await f.event('Quero conhecer a Pousada Aurora'); await f.event('Manda uma foto dela');
  assert.equal(f.calls.length, 1); assert.equal(f.images.length, 1); assert.match(f.images[0].caption, /Acervo da pousada/); assert.match(f.images[0].caption, /Fonte: https:\/\/pousada.com\/galeria/);
  await f.event('Onde fica?'); assert.equal(f.calls.length, 1); assert.equal(f.pins.length, 1); assert.equal(f.pins[0].latitude, point.latitude);
  assert.match(f.sends[0].text, /Site: https:\/\/pousada.com/);assert.doesNotMatch(f.sends[0].text,/Mapa:/);
});
test('pending, disallowed, missing-credit photos and unreviewed coordinates are never sent', async () => {
  const f = fixture(); await f.event('Pousada Aurora');
  for (const patch of [{ reviewStatus: 'pending' }, { displayAllowed: false }, { provider: 'google_places' }, { attribution: '' }]) {
    f.setRecords([place('aurora', { photos: [{ ...photo, ...patch }], verificationStatus: 'unverified' })]); await f.event('Manda uma foto dela');
  }
  assert.equal(f.images.length, 0); assert.match(f.sends.at(-1).text, /foto autorizada/);
  await f.event('Onde fica?'); assert.equal(f.pins.length, 0); assert.match(f.sends.at(-1).text, /Confirme o endereço/);
});
test('unpublishing a business after the conversation removes its media from follow-ups', async () => {
  const f = fixture(); await f.event('Pousada Aurora'); f.setRecords([]); await f.event('Manda uma foto dela');
  assert.equal(f.images.length, 0); assert.equal(f.calls.length, 1);
});
test('a shared location is private, deduplicated, expires and can be forgotten before thirty minutes', async () => {
  const f = fixture(); await f.event('Pousada Aurora'); await f.event('Qual a distância?');
  assert.match(f.sends.at(-1).text, /compartilhe sua localização/i);
  const origin = { latitude: -15.86, longitude: -48.97 };
  const shared = { phone, id: 'location-one', jid: phone + '@s.whatsapp.net', text: '', location: origin };
  await f.adapter.receive(shared); const count = f.sends.length; await f.adapter.receive(shared); assert.equal(f.sends.length, count);
  assert.match(f.sends.at(-1).text, /em linha reta/); assert.ok(!JSON.stringify(f.calls).includes(String(origin.latitude))); assert.ok(!JSON.stringify(f.editorial).includes(String(origin.longitude)));
  assert.equal(f.editorial.at(-1).locationShared, true); assert.equal(f.calls.length, 1);
  await f.event('apague minha localização'); await f.event('Qual a distância?'); assert.match(f.sends.at(-1).text, /compartilhe sua localização/i);
  await f.event('', { location: origin }); f.advance(30 * 60000); await f.event('Qual a distância até Pousada Aurora?'); assert.match(f.sends.at(-1).text, /compartilhe sua localização/i);
});
test('production local routing uses the shared position in memory only',async()=>{
 const f=fixture({localRoutes:true});await f.event('Pousada Aurora');await f.event('Qual a distância?');
 await f.event('',{location:{latitude:-15.86,longitude:-48.97}});
 assert.match(f.sends.at(-1).text,/OpenStreetMap/);
 assert.ok(!JSON.stringify(f.calls).includes('-15.86'));
 await f.event('apague minha localização');
 await f.event('Qual a distância?');assert.match(f.sends.at(-1).text,/compartilhe sua localização/);
});
test('road distances and duration come only from the route provider; failure falls back honestly to a straight line', async () => {
  const requested = []; let failing = false;
  const f = fixture({ routes: { status: () => ({ configured: true }), async compute(input) { requested.push(input); if (failing) throw Error('private API key'); return { distanceMeters: 4321, durationSeconds: 602 }; } } });
  await f.event('Pousada Aurora'); await f.event('', { location: { latitude: -15.86, longitude: -48.97 } }); await f.event('Como chegar a pé?');
  assert.equal(requested.at(-1).mode, 'walking'); assert.match(f.sends.at(-1).text, /4,3 km a pé, aproximadamente 11 min/);
  failing = true; await f.event('Qual a distância?'); assert.match(f.sends.at(-1).text, /não representa a distância por estrada/); assert.ok(!f.sends.at(-1).text.includes('API key'));
});
test('multiple choices are clarified and a natural ordinal preserves the photo request', async () => {
  const f = fixture(); f.setRecords([place(), place('jardim', { name: 'Pousada Jardim', location: null })]);
  await f.event('Quero fotos das pousadas'); assert.equal(f.images.length, 0); assert.match(f.sends[0].text, /Qual desses lugares/);
  await f.event('a segunda'); assert.equal(f.images.length, 1); assert.match(f.images[0].caption, /Pousada Jardim/); assert.equal(f.calls.length, 1);
});
test('revocation during a photo download prevents the attachment', async () => {
  let f; f = fixture({ loadPhoto: async () => { f.revoke(); return Buffer.from([255, 216, 255, 217]); } });
  await f.event('Manda foto da Pousada Aurora'); assert.equal(f.images.length, 0);
});
test('revoking the photo approval during download suppresses its attachment', async () => {
  let f; f = fixture({ loadPhoto: async () => { f.setRecords([place('aurora', { photos: [{ ...photo, displayAllowed: false }] })]); return Buffer.from([255, 216, 255, 217]); } });
  await f.event('Manda foto da Pousada Aurora'); assert.equal(f.images.length, 0);
});
test('an explicit distance between places uses their points; multiple destinations use the visitor origin', async () => {
  const requested = [], routes = { status: () => ({ configured: true }), async compute(input) { requested.push(input); return { distanceMeters: 2000, durationSeconds: 300 }; } };
  const f = fixture({ routes }), second = place('jardim', { name: 'Pousada Jardim', location: { latitude: -15.855, longitude: -48.965 } }); f.setRecords([place(), second]);
  await f.event('Qual a distância entre Pousada Aurora e Pousada Jardim?'); assert.deepEqual(requested[0].origin, point); assert.deepEqual(requested[0].destination, second.location);
  await f.event('', { location: { latitude: -15.87, longitude: -48.98 } }); await f.event('Qual a distância até Pousada Aurora e Pousada Jardim?'); assert.equal(requested.length, 3); assert.equal(requested[1].origin.latitude, -15.87); assert.equal(requested[2].origin.latitude, -15.87);
});
test('map links encode destinations, zero coordinates are valid and malformed or distant business points are refused', () => {
  assert.equal(straightLineMeters({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 0 }), 0);
  assert.ok(Math.abs(straightLineMeters({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 }) - 111195) < 2);
  assert.equal(businessCoordinates(place('bad', { location: { latitude: 0, longitude: 0 } })), null);
  assert.equal(businessCoordinates(place('bad', { location: { latitude: '15', longitude: 48 } })), null);
  const url = new URL(directionsLink(place(), { latitude: 0, longitude: 0 }, 'walking')); assert.equal(url.searchParams.get('origin'), '0,0'); assert.equal(url.searchParams.get('travelmode'), 'walking');
  assert.ok(mapsLink(place('unsafe', { mapsUrl: 'javascript:alert(1)' })).startsWith('https://www.google.com/maps/search/'));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import sharp from 'sharp';
import { createCityPhotoLoader } from '../src/nagabot/city-photo.js';

const photo = { url: 'https://photos.pousada.com/image.png', provider: 'official_website', reviewStatus: 'approved', displayAllowed: true, attribution: 'Acervo autorizado' };
const resolveHost = async () => [{ address: '93.184.216.34', family: 4 }];
const requestFor = (bytes, { status = 200, mime = 'image/png', length = bytes.length } = {}, inspect = () => {}) => (url, options, callback) => {
  inspect(url, options); const req = new EventEmitter();
  queueMicrotask(() => { const stream = Readable.from([bytes]); stream.statusCode = status; stream.headers = { 'content-type': mime, 'content-length': String(length) }; callback(stream); });
  return req;
};
test('approved public photo is decoded, resized and sent as JPEG bytes with pinned DNS and no credentials', async () => {
  const input = await sharp({ create: { width: 1800, height: 500, channels: 3, background: '#0965db' } }).png().toBuffer();
  const load = createCityPhotoLoader({ resolveHost, request: requestFor(input, {}, (url, options) => {
    assert.equal(url.hostname, 'photos.pousada.com'); assert.equal(options.agent, false); assert.ok(!options.headers.Authorization); assert.ok(!options.headers.Cookie);
    options.lookup(url.hostname, { all: true }, (error, records) => { assert.equal(error, null); assert.deepEqual(records, [{ address: '93.184.216.34', family: 4 }]); });
  }) });
  const bytes = await load(photo), metadata = await sharp(bytes).metadata(); assert.equal(metadata.format, 'jpeg'); assert.equal(metadata.width, 1600); assert.equal(metadata.exif, undefined);
});
test('unapproved or internal URLs fail before DNS/network; private DNS, redirects and excessive responses are refused', async () => {
  let dns = 0, network = 0;
  const load = createCityPhotoLoader({ resolveHost: async () => { dns++; return [{ address: '127.0.0.1', family: 4 }]; }, request: () => { network++; } });
  for (const patch of [{ reviewStatus: 'pending' }, { attribution: '' }, { provider: 'google_places' }, { displayAllowed: false }, { url: 'http://photos.pousada.com/image' }, { url: 'https://127.0.0.1/image' }, { url: 'https://metadata.internal/image' }]) await assert.rejects(load({ ...photo, ...patch }));
  assert.equal(dns, 0); assert.equal(network, 0); await assert.rejects(load(photo)); assert.equal(network, 0);
  for (const options of [{ status: 302 }, { length: 6 * 1024 * 1024 }, { mime: 'text/html' }]) await assert.rejects(createCityPhotoLoader({ resolveHost, request: requestFor(Buffer.from('bad'), options) })(photo));
  await assert.rejects(createCityPhotoLoader({ resolveHost, request: requestFor(Buffer.from('not an image')) })(photo));
});

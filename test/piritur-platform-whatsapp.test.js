import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import { createMemoryRepository } from '../src/nagabot/repository.js';
import { createVault } from '../src/nagabot/vault.js';
import { createPlatformWhatsApp } from '../src/nagabot/platform-whatsapp.js';

const settle = async () => { for (let step = 0; step < 4; step++) await new Promise(resolve => setImmediate(resolve)); };
function clock() {
  let value = Date.parse('2026-12-03T12:00:00.000Z'), number = 0; const pending = new Map();
  return { now: () => value, set: next => { value = next; }, timers: { setTimeout(fn, delay) { const id = { number: ++number, unref() {} }; pending.set(id, { fn, at: value + delay }); return id; }, clearTimeout(id) { pending.delete(id); } }, async advance(ms) { value += ms; for (const [id, task] of [...pending]) if (task.at <= value) { pending.delete(id); task.fn(); } await settle(); }, count: () => pending.size };
}
function sdkFixture() {
  const sockets = [], sends = [], loads = []; let sendError = null, createCount = 0;
  const BufferJSON = { replacer: (_key, value) => Buffer.isBuffer(value) || value instanceof Uint8Array || value?.type === 'Buffer' ? { type: 'Buffer', data: Buffer.from(value?.data || value).toString('base64') } : value, reviver: (_key, value) => value?.type === 'Buffer' ? Buffer.from(value.data, 'base64') : value };
  const sdk = { logger: { trace() {}, debug() {}, info() {}, warn() {}, error() {}, child() { return this; } }, qrToDataURL: async value => 'data:image/png;base64,' + Buffer.from(value).toString('base64'), baileys: {
    BufferJSON, initAuthCreds: () => ({ registered: false, privateKey: Buffer.from('private-auth-unit-only'), generation: ++createCount }),
    proto: { Message: { AppStateSyncKeyData: { fromObject: value => ({ ...value, convertedBySdk: true }) } } },
    fetchLatestBaileysVersion: async () => ({ version: [2, 3000, 123456] }),
    Browsers: { ubuntu: value => ['Ubuntu', value, '1.0'] }, DisconnectReason: { loggedOut: 401, connectionReplaced: 440, badSession: 500, restartRequired: 515 },
    default(options) {
      const socket = { options, ev: new EventEmitter(), user: { id: '5562999999999:2@s.whatsapp.net' }, ended: 0, loggedOut: 0,
        async sendMessage(jid, body) { sends.push({ jid, body }); if (sendError) throw sendError; return { key: { id: 'MESSAGE_' + sends.length } }; },
        async logout() { this.loggedOut++; }, end() { this.ended++; } };
      sockets.push(socket); return socket;
    },
  } };
  return { sockets, sends, loads, sdk, loadSdk: async () => { loads.push(true); return sdk; }, failSend: value => { sendError = value; }, created: () => createCount };
}
function fixture(overrides = {}) {
  const repository = overrides.repository || createMemoryRepository(), vault = overrides.vault || createVault({ masterKey: randomBytes(32) }), time = overrides.time || clock(), transport = overrides.transport || sdkFixture();
  const whatsapp = createPlatformWhatsApp({ repository, vault, enabled: true, ...transport, now: time.now, timers: time.timers, ...overrides });
  return { repository, vault, time, transport, whatsapp };
}

test('native photos and map pins share durable idempotency and reject URL downloads and invalid coordinates', async () => {
  const transitions=[];
  const env = fixture({onConnection:(...args)=>transitions.push(args)}); await connected(env);
  assert.deepEqual(transitions,[['connected']]);
  const bytes = Buffer.from([255, 216, 1, 2, 255, 217]);
  const image = { phone: '62999990011', bytes, caption: 'Foto: acervo autorizado', idempotencyKey: 'photo-native-1' };
  const first = await env.whatsapp.sendImage(image); assert.deepEqual(await env.whatsapp.sendImage(image), first);
  assert.equal(env.transport.sends.length, 1); assert.ok(Buffer.isBuffer(env.transport.sends[0].body.image)); assert.equal(env.transport.sends[0].body.mimetype, 'image/jpeg');
  await assert.rejects(env.whatsapp.sendImage({ ...image, bytes: Buffer.from([255, 216, 3, 255, 217]) }), { code: 'PLATFORM_WHATSAPP_IDEMPOTENCY_CONFLICT' });
  await assert.rejects(env.whatsapp.sendText({ phone: image.phone, text: 'different type', idempotencyKey: image.idempotencyKey }), { code: 'PLATFORM_WHATSAPP_IDEMPOTENCY_CONFLICT' });
  await assert.rejects(env.whatsapp.sendImage({ ...image, bytes: { url: 'https://untrusted.com/photo' } }), { code: 'PLATFORM_WHATSAPP_INVALID_MESSAGE' });
  const location = { phone: image.phone, latitude: 0, longitude: 0, name: 'Ponto', idempotencyKey: 'map-native-1' };
  await env.whatsapp.sendLocation(location); await env.whatsapp.sendLocation(location); assert.equal(env.transport.sends.length, 2); assert.equal(env.transport.sends[1].body.location.degreesLatitude, 0);
  for (const latitude of [NaN, Infinity, 91, '15']) await assert.rejects(env.whatsapp.sendLocation({ ...location, latitude }), { code: 'PLATFORM_WHATSAPP_INVALID_MESSAGE' });
  env.transport.failSend(Error('network failed'));
  await assert.rejects(env.whatsapp.sendLocation({ ...location, idempotencyKey: 'uncertain-map' }), { code: 'PLATFORM_WHATSAPP_SEND_UNCERTAIN' });
  env.transport.failSend(null); const count = env.transport.sends.length;
  await assert.rejects(env.whatsapp.sendLocation({ ...location, idempotencyKey: 'uncertain-map' }), { code: 'PLATFORM_WHATSAPP_SEND_UNCERTAIN' }); assert.equal(env.transport.sends.length, count);
  await env.whatsapp.close();
});

test('documents are private, opt-in and downloaded lazily with size and origin checks',async()=>{
  const messages=[],downloads=[],transport=sdkFixture();
  transport.sdk.baileys.downloadContentFromMessage=async (message,kind,parameters)=>{
    downloads.push(kind);assert.equal(parameters.options.redirect,'error');
    return (async function*(){yield Buffer.from('%PDF-1.7');})();
  };
  const env=fixture({transport,receiveDocuments:true,onMessage:async event=>messages.push(event)});await connected(env);
  const emit=(id,extra={},jid='5562999990011@s.whatsapp.net')=>transport.sockets[0].ev.emit('messages.upsert',{type:'notify',messages:[{
    key:{id,remoteJid:jid},message:{documentWithCaptionMessage:{message:{documentMessage:{mimetype:'application/pdf',url:'https://mmg.whatsapp.net/file',caption:'Hidrografia',...extra}}}}
  }]});
  emit('one');emit('bad',{url:'https://other.example/file'});emit('large',{fileLength:5242881});emit('group',{},'123@g.us');
  await settle();assert.equal(messages.length,3);assert.equal(downloads.length,0);
  const event=messages.find(m=>m.id==='one');assert.equal(event.text,'Hidrografia');assert.equal(event.media.kind,'document');
  assert.equal((await event.media.load()).toString(),'%PDF-1.7');await event.media.load();
  for(const item of messages.filter(m=>m.id!=='one'))await assert.rejects(item.media.load());
  assert.deepEqual(downloads,['document']);await env.whatsapp.close();
});

test('only opted-in private static location notifications reach the trusted city callback', async () => {
  const messages = [], env = fixture({ receiveLocations: true, onMessage: async event => messages.push(event) }); await connected(env);
  const socket = env.transport.sockets[0], point = { degreesLatitude: -15.852, degreesLongitude: -48.959 };
  const emit = (id, message, key = {}, type = 'notify') => socket.ev.emit('messages.upsert', { type, messages: [{ key: { id, remoteJid: '5562999990011@s.whatsapp.net', ...key }, message }] });
  emit('static', { ephemeralMessage: { message: { locationMessage: point } } });
  emit('live', { liveLocationMessage: point }); emit('bad', { locationMessage: { ...point, degreesLatitude: 100 } });
  emit('group', { locationMessage: point }, { remoteJid: '123@g.us' }); emit('own', { locationMessage: point }, { fromMe: true }); emit('old', { locationMessage: point }, {}, 'append');
  await settle(); assert.equal(messages.length, 1); assert.deepEqual(messages[0].location, { latitude: -15.852, longitude: -48.959 }); assert.equal(messages[0].text, ''); await env.whatsapp.close();
  const disabled = fixture({ onMessage: async event => messages.push(event) }); await connected(disabled);
  disabled.transport.sockets[0].ev.emit('messages.upsert', { type: 'notify', messages: [{ key: { id: 'no-opt-in', remoteJid: '5562999990011@s.whatsapp.net' }, message: { locationMessage: point } }] });
  await settle(); assert.equal(messages.length, 1); await disabled.whatsapp.close();
});
async function connected(env) { await env.whatsapp.connect(); env.transport.sockets.at(-1).ev.emit('connection.update', { connection: 'open' }); await settle(); assert.equal(env.whatsapp.status().status, 'connected'); }

test('offline notifications are not held until reconnect and old catch-up messages never trigger replies',async()=>{
 const received=[],env=fixture({onMessage:async message=>received.push(message)});await env.whatsapp.connect();const socket=env.transport.sockets[0];
 const emit=(id,at)=>socket.ev.emit('messages.upsert',{type:'notify',messages:[{key:{id,remoteJid:'5562999990011@s.whatsapp.net'},messageTimestamp:at,message:{conversation:'Vila Rica'}}]});
 emit('before-ready',env.time.now()/1000);await settle();assert.equal(received.length,0);
 socket.ev.emit('connection.update',{connection:'open'});await settle();assert.equal(env.whatsapp.status().status,'connected');
 emit('old-notify',(env.time.now()-300000)/1000);emit('recent-but-before-resume',(env.time.now()-5000)/1000);emit('fresh',Math.floor(env.time.now()/1000));await settle();
 assert.equal(received.length,1);assert.equal(received[0].id,'fresh');assert.equal(received[0].sentAt,Math.floor(env.time.now()/1000)*1000);await env.whatsapp.close();
});

test('current Business hosted identities and millisecond timestamps reach only the trusted private callback',async()=>{
 const received=[],env=fixture({onMessage:async event=>received.push(event)});await connected(env);const socket=env.transport.sockets[0];
 for(const jid of ['5562999990011@s.whatsapp.net','5562999990011:4@hosted','998877665544@hosted.lid','998877665544@lid'])assert.equal(socket.options.shouldIgnoreJid(jid),false);
 for(const jid of ['123@g.us','status@broadcast','user@foreign.example','123@lid.attacker.example'])assert.equal(socket.options.shouldIgnoreJid(jid),true);
 const emit=(id,remoteJid,remoteJidAlt,at=env.time.now()/1000)=>socket.ev.emit('messages.upsert',{type:'notify',messages:[{key:{id,remoteJid,remoteJidAlt},messageTimestamp:at,message:{conversation:'teste PirIA'}}]});
 emit('hosted-pn','5562999990011:4@hosted');emit('hosted-lid','998877665544@hosted.lid','5562999990012@hosted');emit('milliseconds','5562999990013@s.whatsapp.net',undefined,env.time.now());emit('group','123@g.us');await settle();
 assert.deepEqual(received.map(row=>row.phone),['5562999990011','5562999990012','5562999990013']);assert.equal(env.whatsapp.status().diagnostics.skippedOld,0);await env.whatsapp.close();
});

test('technical bootstrap and LID sync remain enabled while full history and old replies stay blocked',async()=>{
 const received=[],env=fixture({onMessage:async event=>received.push(event)});env.transport.sdk.baileys.proto.HistorySync={HistorySyncType:{INITIAL_BOOTSTRAP:0,INITIAL_STATUS_V3:1,FULL:2,RECENT:3,PUSH_NAME:4,NON_BLOCKING_DATA:5,ON_DEMAND:6}};await connected(env);const socket=env.transport.sockets[0],types=env.transport.sdk.baileys.proto.HistorySync.HistorySyncType;
 assert.equal(socket.options.syncFullHistory,false);for(const [name,syncType]of Object.entries(types))assert.equal(socket.options.shouldSyncHistoryMessage({syncType}),name!=='FULL');assert.equal(socket.options.shouldSyncHistoryMessage({}),false);
 const message={key:{id:'sync-history',remoteJid:'5562999990011@s.whatsapp.net'},messageTimestamp:env.time.now()/1000,message:{conversation:'Mensagem antiga'}};socket.ev.emit('messages.upsert',{type:'append',messages:[message]});socket.ev.emit('messages.upsert',{type:'notify',messages:[{...message,messageTimestamp:(env.time.now()-120000)/1000}]});await settle();assert.equal(received.length,0);assert.equal(env.whatsapp.status().diagnostics.appendMessages,1);assert.equal(env.whatsapp.status().diagnostics.skippedOld,1);await env.whatsapp.close();
});

test('receive diagnostics show transport, wire and bounded SDK issue classes without private packets',async()=>{
 const env=fixture(),make=env.transport.sdk.baileys.default;env.transport.sdk.baileys.default=options=>{const socket=make(options);socket.ws=Object.assign(new EventEmitter(),{isOpen:true});socket.ev.isBuffering=()=>false;return socket;};await connected(env);const socket=env.transport.sockets[0];
 socket.ws.emit('CB:message',{attrs:{from:'5562999990011@hosted',t:String(env.time.now()/1000)},privatePacket:'PRIVATE-DATA'});
 socket.options.logger.child({privateKey:'PRIVATE-DATA'}).warn({credentials:'PRIVATE-DATA'},'failed to decrypt message');
 const diagnostic=env.whatsapp.status().diagnostics;assert.equal(diagnostic.transportOpen,true);assert.equal(diagnostic.eventBuffering,false);assert.equal(diagnostic.wireMessages,1);assert.equal(diagnostic.lastWireKind,'hosted_pn');assert.equal(diagnostic.lastWireAgeMs,0);assert.equal(diagnostic.sdkWarnings,1);assert.equal(diagnostic.lastSdkIssue,'decrypt');assert.ok(!JSON.stringify(diagnostic).includes('PRIVATE-DATA'));assert.ok(!JSON.stringify(diagnostic).includes('5562999990011'));await env.whatsapp.close();
});

test('pending authentication writes expose timing only and return to zero after durable completion',async()=>{
 const env=fixture();await connected(env);const update=env.repository.updatePlatformCommunicationRecord.bind(env.repository);let unblock;const gate=new Promise(resolve=>{unblock=resolve;});env.repository.updatePlatformCommunicationRecord=async(...args)=>{if(args[0]==='whatsapp-auth')await gate;return update(...args);};
 const pending=env.transport.sockets[0].options.auth.keys.set({'pre-key':{'pending-key':{value:'PRIVATE-KEY'}}});await settle();await env.time.advance(1200);assert.equal(env.whatsapp.status().diagnostics.authPendingWrites,1);assert.ok(env.whatsapp.status().diagnostics.authPendingAgeMs>=1200);unblock();await pending;assert.equal(env.whatsapp.status().diagnostics.authPendingWrites,0);assert.equal(env.whatsapp.status().diagnostics.authPendingAgeMs,0);await env.whatsapp.close();
});

test('large auth updates persist concurrently within the bound and survive a restart',async()=>{
 const repository=createMemoryRepository(),update=repository.updatePlatformCommunicationRecord.bind(repository);let active=0,maximum=0;
 repository.updatePlatformCommunicationRecord=async(...args)=>{if(args[0]!=='whatsapp-auth')return update(...args);active++;maximum=Math.max(maximum,active);try{await new Promise(resolve=>setImmediate(resolve));return await update(...args);}finally{active--;}};
 const env=fixture({repository});await connected(env);const socket=env.transport.sockets[0],keys=Object.fromEntries(Array.from({length:40},(_,i)=>['key-'+i,{keyData:Buffer.from([i])}]));
 await socket.options.auth.keys.set({'pre-key':keys});assert.ok(maximum>1&&maximum<=8);assert.deepEqual(await socket.options.auth.keys.get('pre-key',Object.keys(keys)),keys);
 socket.options.auth.creds.registered=true;socket.ev.emit('creds.update',{});await settle();await env.whatsapp.close();
 const restarted=fixture({repository,vault:env.vault,time:env.time});await restarted.whatsapp.resume();assert.deepEqual(await restarted.transport.sockets[0].options.auth.keys.get('pre-key',Object.keys(keys)),keys);await restarted.whatsapp.close();
});

test('a real-sized app-state map no longer stops WhatsApp and survives encrypted restart',async()=>{
 const env=fixture();await connected(env);const socket=env.transport.sockets[0],indexValueMap=Object.fromEntries(Array.from({length:1600},(_,i)=>['hash-'+String(i).padStart(5,'0'),{valueMac:Buffer.alloc(32,i%256)}])),value={version:1,indexValueMap};
 assert.ok(Buffer.byteLength(JSON.stringify(value,env.transport.sdk.baileys.BufferJSON.replacer))>65000);
 await socket.options.auth.keys.set({'app-state-sync-version':{regular:value}});assert.equal(env.whatsapp.status().status,'connected');assert.equal(env.whatsapp.status().diagnostics.lastFailureCode,null);
 socket.options.auth.creds.registered=true;socket.ev.emit('creds.update',{});await settle();await env.whatsapp.close();
 const next=fixture({repository:env.repository,vault:env.vault,time:env.time});await connected(next);assert.deepEqual((await next.transport.sockets[0].options.auth.keys.get('app-state-sync-version',['regular'])).regular,value);await next.whatsapp.close();
});

test('partner photo notifications stay lazy, reject view-once and groups, and bound the authenticated media stream', async () => {
  const received=[], downloads=[], transport=sdkFixture();
  transport.sdk.baileys.downloadContentFromMessage=async (image,type,options)=>{downloads.push({image,type,options});return Readable.from([Buffer.alloc(image.testSize||4)]);};
  const env=fixture({transport,receiveImages:true,onMessage:async e=>received.push(e)});await connected(env);
  const socket=transport.sockets[0],emit=(id,message,key={})=>socket.ev.emit('messages.upsert',{type:'notify',messages:[{key:{id,remoteJid:'556291150376@s.whatsapp.net',...key},message}]}),image={mimetype:'image/jpeg',url:'https://mmg.whatsapp.net/photo',directPath:'/v/t/test',caption:'Nossa trilha'};
  emit('plain',{ephemeralMessage:{message:{imageMessage:image}}});emit('once',{viewOnceMessageV2:{message:{imageMessage:image}}});emit('group',{imageMessage:image},{remoteJid:'123@g.us'});emit('own',{imageMessage:image},{fromMe:true});
  await settle();assert.equal(received.length,2);assert.equal(downloads.length,0);assert.equal(received[0].phone,'556291150376');assert.equal(received[0].text,'Nossa trilha');assert.equal(received[1].media.kind,'unsupported');
  assert.deepEqual(await received[0].media.load(),Buffer.alloc(4));await received[0].media.load();assert.equal(downloads.length,1);assert.equal(downloads[0].options.options.redirect,'error');
  emit('oversize',{imageMessage:{...image,testSize:8388609}});emit('host',{imageMessage:{...image,url:'https://whatsapp.net.attacker.example/photo'}});emit('type',{imageMessage:{...image,mimetype:'image/svg+xml'}});await settle();
  await assert.rejects(received[2].media.load());await assert.rejects(received[3].media.load());await assert.rejects(received[4].media.load());assert.equal(downloads.length,2);
  emit('after-close',{imageMessage:image});await settle();const lazy=received.at(-1).media;await env.whatsapp.close();await assert.rejects(lazy.load());assert.equal(downloads.length,2);
});

test('construction, status, disabled/demo and unused resume perform no SDK or network work', async () => {
  const env = fixture(); assert.equal(env.whatsapp.status().configured, true); assert.equal(env.transport.loads.length, 0);
  await env.whatsapp.resume(); assert.equal(env.transport.loads.length, 0); assert.equal(env.transport.sockets.length, 0);
  assert.equal(await env.repository.getPlatformCommunicationRecord('settings', 'platform-whatsapp-state'), null);
  for (const options of [{ enabled: false }, { demo: true }]) {
    const whatsapp = createPlatformWhatsApp({ repository: env.repository, vault: env.vault, loadSdk: env.transport.loadSdk, ...options });
    assert.equal(whatsapp.status().configured, false); await whatsapp.resume(); await assert.rejects(whatsapp.connect(), { code: 'PLATFORM_WHATSAPP_NOT_CONFIGURED' }); await whatsapp.close();
  }
  assert.equal(env.transport.loads.length, 0); await env.whatsapp.close();
});

test('concurrent connect creates one socket and stores encrypted credentials before awaiting a QR code', async () => {
  const env = fixture(); await Promise.all([env.whatsapp.connect(), env.whatsapp.connect(), env.whatsapp.connect()]);
  assert.equal(env.transport.loads.length, 1); assert.equal(env.transport.sockets.length, 1);
  assert.equal(env.whatsapp.status().status, 'connecting');
  const credentials = await env.repository.listPlatformCommunicationRecords('whatsapp-auth'); assert.equal(credentials.length, 1);
  assert.equal(JSON.stringify(credentials).includes('private-auth-unit-only'), false);
  assert.equal(env.transport.sockets[0].options.printQRInTerminal, false); assert.equal(env.transport.sockets[0].options.syncFullHistory, false);
  await env.whatsapp.close(); assert.equal(env.time.count(), 0);
});

test('QR remains memory-only, expires, and is cleared after a durable connected event with a masked phone', async () => {
  const env = fixture({ qrTtlMs: 40 }); await env.whatsapp.connect(); const current = env.transport.sockets[0];
  current.ev.emit('connection.update', { qr: 'private-qr-unit-only' }); await settle();
  assert.equal(env.whatsapp.status().status, 'qr'); assert.match(env.whatsapp.status().qrDataUrl, /^data:image\/png;base64,/);
  assert.equal(JSON.stringify(await env.repository.listPlatformCommunicationRecords('whatsapp-auth')).includes('private-qr-unit-only'), false);
  await env.time.advance(41); assert.equal(env.whatsapp.status().qrDataUrl, null); assert.equal(env.whatsapp.status().status, 'connecting');
  current.ev.emit('connection.update', { qr: 'another-private-qr' }); await settle(); current.ev.emit('connection.update', { connection: 'open' }); await settle();
  assert.equal(env.whatsapp.status().status, 'connected'); assert.equal(env.whatsapp.status().qrDataUrl, null); assert.equal(env.whatsapp.status().phoneMasked, '+** *****-9999');
  assert.equal(JSON.stringify(env.whatsapp.status()).includes('5562999999999'), false); await env.whatsapp.close();
});

test('pairing has a deadline and explicit cancellation clears QR, timers and persisted resumption',async()=>{
 const env=fixture();await env.whatsapp.connect();const socket=env.transport.sockets[0];socket.ev.emit('connection.update',{qr:'temporary-qr'});await settle();assert.equal(Date.parse(env.whatsapp.status().qrExpiresAt)-env.time.now(),60000);
 await env.whatsapp.disconnect();assert.equal(env.time.count(),0);assert.equal(env.whatsapp.status().qrDataUrl,null);await env.time.advance(300000);assert.equal(env.transport.sockets.length,1);assert.equal((await env.repository.getPlatformCommunicationRecord('settings','platform-whatsapp-state')).desiredConnection,false);await env.whatsapp.close();
 const expires=fixture();await expires.whatsapp.connect();expires.transport.sockets[0].ev.emit('connection.update',{qr:'expires-without-a-person'});await settle();await expires.time.advance(180001);assert.equal(expires.whatsapp.status().status,'disconnected');assert.match(expires.whatsapp.status().lastError,/tentativa.*expirou/);assert.equal(expires.time.count(),0);assert.equal((await expires.repository.getPlatformCommunicationRecord('settings','platform-whatsapp-state')).desiredConnection,false);await expires.whatsapp.close();
});

test('an unfinished QR does not resume after restart and a Business rejection never loops',async()=>{
 const env=fixture();await env.whatsapp.connect();await env.whatsapp.close();const next=fixture({repository:env.repository,vault:env.vault,time:env.time});await next.whatsapp.resume();assert.equal(next.transport.sockets.length,0);await next.whatsapp.close();
 const rejection=fixture();await rejection.whatsapp.connect();const before=await rejection.repository.getPlatformCommunicationRecord('settings','platform-whatsapp-state');rejection.transport.sockets[0].ev.emit('connection.update',{connection:'close',lastDisconnect:{error:{output:{statusCode:516}}}});await settle();assert.equal(rejection.whatsapp.status().lastDisconnectCode,516);assert.match(rejection.whatsapp.status().lastError,/recusou o pareamento/);await rejection.time.advance(300000);assert.equal(rejection.transport.sockets.length,1);const after=await rejection.repository.getPlatformCommunicationRecord('settings','platform-whatsapp-state');assert.notEqual(after.authGeneration,before.authGeneration);assert.equal(after.desiredConnection,false);await rejection.whatsapp.close();
});

test('keys and credential Buffers survive an encrypted restart; close releases lease without logging out', async () => {
  const env = fixture(); await connected(env); const first = env.transport.sockets[0];
  await first.options.auth.keys.set({ session: { 'unit-key:1': { bytes: Buffer.from([1,2,3]), counter: 2 } }, 'app-state-sync-key': { 'app-key': { keyData: Buffer.from([4,5,6]) } } });
  first.options.auth.creds.registered = true; first.ev.emit('creds.update', {}); await settle();
  const initialState = await env.repository.getPlatformCommunicationRecord('settings', 'platform-whatsapp-state');
  await env.whatsapp.close(); assert.equal(first.loggedOut, 0); assert.ok(first.ended > 0);
  const closedState = await env.repository.getPlatformCommunicationRecord('settings', 'platform-whatsapp-state'); assert.equal(closedState.desiredConnection, true); assert.equal(closedState.lease, null);
  const restarted = fixture({ repository: env.repository, vault: env.vault, time: env.time }); await restarted.whatsapp.resume();
  const next = restarted.transport.sockets[0]; assert.equal(next.options.auth.creds.registered, true); assert.deepEqual(next.options.auth.creds.privateKey, Buffer.from('private-auth-unit-only'));
  assert.equal(restarted.transport.created(), 0); assert.equal((await env.repository.getPlatformCommunicationRecord('settings', 'platform-whatsapp-state')).authGeneration, initialState.authGeneration);
  assert.deepEqual((await next.options.auth.keys.get('session', ['unit-key:1']))['unit-key:1'].bytes, Buffer.from([1,2,3]));
  const appKey = (await next.options.auth.keys.get('app-state-sync-key', ['app-key']))['app-key']; assert.equal(appKey.convertedBySdk, true); assert.deepEqual(appKey.keyData, Buffer.from([4,5,6]));
  await next.options.auth.keys.set({ session: { 'unit-key:1': null } }); assert.equal((await next.options.auth.keys.get('session', ['unit-key:1']))['unit-key:1'], null);
  await restarted.whatsapp.close();
});

test('a completed QR session resumes with its signed identity even when registered remains false',async()=>{
 const first=fixture();await first.whatsapp.connect();const socket=first.transport.sockets[0];Object.assign(socket.options.auth.creds,{registered:false,me:{id:'5562999999999:14@s.whatsapp.net'},account:{details:Buffer.from('verified-details'),accountSignatureKey:Buffer.alloc(32,1),accountSignature:Buffer.alloc(64,2),deviceSignature:Buffer.alloc(64,3)},signalIdentities:[{identifier:{name:'own-lid',deviceId:14},identifierKey:Buffer.alloc(33,4)}]});socket.ev.emit('creds.update',{});socket.ev.emit('connection.update',{connection:'open'});await settle();const before=await first.repository.getPlatformCommunicationRecord('settings','platform-whatsapp-state');await first.whatsapp.close();
 const next=fixture({repository:first.repository,vault:first.vault,time:first.time});await next.whatsapp.resume();assert.equal(next.transport.sockets.length,1);assert.equal(next.transport.created(),0);assert.equal(next.transport.sockets[0].options.auth.creds.registered,false);assert.equal(next.transport.sockets[0].options.auth.creds.me.id,'5562999999999:14@s.whatsapp.net');assert.equal((await first.repository.getPlatformCommunicationRecord('settings','platform-whatsapp-state')).authGeneration,before.authGeneration);await next.whatsapp.close();
});

test('a preliminary me value without the verified signed account does not resume after deployment',async()=>{
 for(const extra of [{me:{id:'5562999999999:14@s.whatsapp.net'}},{me:{id:'5562999999999:14@s.whatsapp.net'},account:{},signalIdentities:[]}]){
  const first=fixture();await first.whatsapp.connect();Object.assign(first.transport.sockets[0].options.auth.creds,extra);first.transport.sockets[0].ev.emit('creds.update',{});await settle();await first.whatsapp.close();const next=fixture({repository:first.repository,vault:first.vault,time:first.time});await next.whatsapp.resume();assert.equal(next.transport.sockets.length,0);assert.equal(next.transport.loads.length,0);await next.whatsapp.close();
 }
});

test('durable lease excludes another instance and a later lease fences stale auth writes and sends', async () => {
  const first = fixture(); await connected(first);
  const second = fixture({ repository: first.repository, vault: first.vault, time: first.time });
  await assert.rejects(second.whatsapp.connect(), { code: 'PLATFORM_WHATSAPP_LEASE_HELD' }); assert.equal(second.transport.loads.length, 0);
  const prior = await first.repository.getPlatformCommunicationRecord('settings', 'platform-whatsapp-state'); first.time.set(Date.parse(prior.lease.expiresAt) + 1);
  await second.whatsapp.connect(); second.transport.sockets[0].ev.emit('connection.update', { connection: 'open' }); await settle();
  await assert.rejects(first.transport.sockets[0].options.auth.keys.set({ session: { stale: { key: Buffer.from([9]) } } }), { code: 'PLATFORM_WHATSAPP_PERSISTENCE_FAILED' });
  assert.equal(first.whatsapp.status().status, 'error'); assert.ok(first.transport.sockets[0].ended > 0);
  await assert.rejects(first.whatsapp.sendText({ phone: '62999999999', text: 'Não enviar', idempotencyKey: 'stale-send' })); assert.equal(first.transport.sends.length, 0);
  assert.equal(second.whatsapp.status().status, 'connected'); await first.whatsapp.close(); await second.whatsapp.close();
});

test('auth persistence failure blocks connection and later sends without leaking provider errors', async () => {
  const env = fixture(), update = env.repository.updatePlatformCommunicationRecord.bind(env.repository);
  env.repository.updatePlatformCommunicationRecord = (kind, ...rest) => { if (kind === 'whatsapp-auth') throw Error('secret raw failure'); return update(kind, ...rest); };
  await env.whatsapp.connect(); assert.equal(env.transport.sockets.length, 0); assert.equal(env.whatsapp.status().status, 'error'); assert.equal(JSON.stringify(env.whatsapp.status()).includes('secret'), false);
  await assert.rejects(env.whatsapp.sendText({ phone: '62999999999', text: 'Não enviar', idempotencyKey: 'failed-auth' })); assert.equal(env.transport.sends.length, 0); await env.whatsapp.close();
});

test('send idempotency is durable, conflicts reject, and the ledger never exposes message text or phone', async () => {
  const env = fixture(); await connected(env);
  const input = { phone: '+55 62 99999-9999', text: 'Mensagem privada de teste', idempotencyKey: 'same-send-key' };
  const parallel = await Promise.allSettled([env.whatsapp.sendText(input), env.whatsapp.sendText(input)]);
  assert.ok(parallel.some(value => value.status === 'fulfilled')); assert.equal(env.transport.sends.length, 1);
  const result = await env.whatsapp.sendText(input); assert.deepEqual(result, { messageId: 'MESSAGE_1', accepted: true }); assert.equal(env.transport.sends.length, 1);
  await assert.rejects(env.whatsapp.sendText({ ...input, text: 'Outro texto' }), { code: 'PLATFORM_WHATSAPP_IDEMPOTENCY_CONFLICT' });
  const wire = JSON.stringify(await env.repository.listPlatformCommunicationRecords('whatsapp-auth')); assert.equal(wire.includes(input.text), false); assert.equal(wire.includes('5562999999999'), false);
  for (const phone of ['123@g.us', '+1 212 555 5555', 'abc']) await assert.rejects(env.whatsapp.sendText({ ...input, phone }));
  assert.equal(env.transport.sends.length, 1); await env.whatsapp.close();
});

test('uncertain sends remain reserved across restart and are never automatically repeated', async () => {
  const env = fixture(); await connected(env); env.transport.failSend(Error('wire outcome unknown'));
  const input = { phone: '62999999999', text: 'Cobrança de teste, sem envio externo', idempotencyKey: 'uncertain' };
  await assert.rejects(env.whatsapp.sendText(input), { code: 'PLATFORM_WHATSAPP_SEND_UNCERTAIN', requestMayHaveSucceeded: true });
  await assert.rejects(env.whatsapp.sendText(input), { code: 'PLATFORM_WHATSAPP_SEND_UNCERTAIN' }); assert.equal(env.transport.sends.length, 1);
  await env.whatsapp.close(); const restarted = fixture({ repository: env.repository, vault: env.vault, time: env.time }); await connected(restarted);
  await assert.rejects(restarted.whatsapp.sendText(input), { code: 'PLATFORM_WHATSAPP_SEND_UNCERTAIN' }); assert.equal(restarted.transport.sends.length, 0); await restarted.whatsapp.close();
});

test('explicit disconnect logs out, disables resume and replaces the reachable auth generation', async () => {
  const env = fixture(); await connected(env); const previous = await env.repository.getPlatformCommunicationRecord('settings', 'platform-whatsapp-state');
  await env.whatsapp.disconnect(); assert.equal(env.transport.sockets[0].loggedOut, 1); assert.equal(env.whatsapp.status().status, 'disconnected');
  const next = await env.repository.getPlatformCommunicationRecord('settings', 'platform-whatsapp-state'); assert.equal(next.desiredConnection, false); assert.notEqual(next.authGeneration, previous.authGeneration); assert.equal(next.lease, null);
  await env.whatsapp.resume(); assert.equal(env.transport.sockets.length, 1); await env.whatsapp.close();
});

test('reconnect is bounded and terminal logout clears the reachable session without starting another socket', async () => {
  const env = fixture(); await env.whatsapp.connect();
  for (const delay of [1000,2000,4000,8000]) { env.transport.sockets.at(-1).ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 408 } } } }); await settle(); await env.time.advance(delay); }
  assert.equal(env.transport.sockets.length, 5);
  env.transport.sockets.at(-1).ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 408 } } } }); await settle();
  assert.equal(env.whatsapp.status().status, 'disconnected'); assert.equal((await env.repository.getPlatformCommunicationRecord('settings', 'platform-whatsapp-state')).desiredConnection, false);
  await env.time.advance(30000); assert.equal(env.transport.sockets.length, 5); await env.whatsapp.close();
  const terminal = fixture(); await terminal.whatsapp.connect(); const before = await terminal.repository.getPlatformCommunicationRecord('settings', 'platform-whatsapp-state');
  terminal.transport.sockets[0].ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 401 } } } }); await settle();
  const after = await terminal.repository.getPlatformCommunicationRecord('settings', 'platform-whatsapp-state'); assert.notEqual(after.authGeneration, before.authGeneration); assert.equal(after.desiredConnection, false); assert.equal(terminal.whatsapp.status().status, 'disconnected');assert.equal(after.lastClosure.code,401);assert.equal(after.lastClosure.source,'whatsapp_sdk');assert.equal(after.lastClosure.terminal,true);assert.ok(Number.isFinite(Date.parse(after.lastClosure.at)));await terminal.whatsapp.close();
});

test('closing an instance during SDK loading cannot create a late socket or allow a simultaneous reconnect', async () => {
  const fixtureSdk = sdkFixture(); let release;
  const barrier = new Promise(resolve => { release = resolve; });
  const env = fixture({ transport: fixtureSdk, loadSdk: async () => { await barrier; return fixtureSdk.sdk; } });
  const connecting = env.whatsapp.connect(); await settle();
  const closing = env.whatsapp.close();
  await assert.rejects(env.whatsapp.connect(), { code: 'PLATFORM_WHATSAPP_BUSY' });
  release(); await connecting; await closing;
  assert.equal(fixtureSdk.sockets.length, 0); assert.equal(env.whatsapp.status().status, 'disconnected'); assert.equal(env.time.count(), 0);
  const persisted = await env.repository.getPlatformCommunicationRecord('settings', 'platform-whatsapp-state'); assert.equal(persisted.lease, null); assert.equal(persisted.desiredConnection, true);
});

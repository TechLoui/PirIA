import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { BufferJSON, initAuthCreds, proto } from '@whiskeysockets/baileys';
import { createFirestoreWhatsAppAuth, importLegacyWhatsAppSession, WHATSAPP_FIRESTORE_PATH } from '../src/reservapiri/whatsapp-firestore-auth.js';
import { createWhatsApp } from '../src/reservapiri/whatsapp.js';

const utils = { BufferJSON, initAuthCreds, proto }, key = Buffer.alloc(32, 23);
const clone = value => value === undefined ? undefined : structuredClone(value);
const gate = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
class Reference {
  constructor(db, location, collection = false, filter = null) { Object.assign(this, { db, path: location, isCollection: collection, filter }); this.id = location.split('/').at(-1); }
  doc(id) { return new Reference(this.db, `${this.path}/${id}`); }
  collection(id) { return new Reference(this.db, `${this.path}/${id}`, true); }
  where(name, operator, value) { assert.equal(operator, '=='); return new Reference(this.db, this.path, true, [name, value]); }
  async get() {
    if (this.isCollection && this.db.holdQuery) { const hold = this.db.holdQuery; this.db.holdQuery = null; hold.reached.resolve(); await hold.release.promise; }
    return this.db.snapshot(this);
  }
}
class FakeFirestore {
  projectId = 'grupo-zanotto';
  documents = new Map([['blog/keep', { title: 'Blog preservado' }], ['agenteZanotto/main', { app: 'business-manifest-preserved' }]]);
  commits = []; tail = Promise.resolve(); failNext = false; writeNumber = 0; failAt = 0; hold = null;
  collection(location) { return new Reference(this, location, true); }
  snapshot(ref) {
    if (ref.isCollection) return { docs: [...this.documents.keys()].filter(location => location.startsWith(`${ref.path}/`) && location.split('/').length === ref.path.split('/').length + 1)
      .map(location => this.snapshot(new Reference(this, location))).filter(doc => !ref.filter || doc.data()[ref.filter[0]] === ref.filter[1]) };
    const value = this.documents.get(ref.path); return { id: ref.id, ref, exists: value !== undefined, data: () => clone(value) };
  }
  runTransaction(callback) {
    const pending = this.tail.then(async () => {
      const writes = [], tx = { get: async ref => this.snapshot(ref), set: (ref, value) => writes.push({ ref, value: clone(value) }), delete: ref => writes.push({ ref, remove: true }) };
      const result = await callback(tx);
      assert.ok(writes.length <= 250, 'Transação excedeu o lote seguro de sessão');
      if (writes.length) {
        this.writeNumber++;
        if (this.hold) { const hold = this.hold; this.hold = null; hold.reached.resolve(); await hold.release.promise; }
        if (this.failNext || this.failAt === this.writeNumber) { this.failNext = false; throw new Error('Injected Firestore offline, private transport detail'); }
        for (const { ref, value, remove } of writes) if (remove) this.documents.delete(ref.path); else this.documents.set(ref.path, value);
        this.commits.push(writes);
        await this.afterCommit?.(writes);
      }
      return result;
    });
    this.tail = pending.catch(() => {}); return pending;
  }
}
async function fixture(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'agente-wpp-firebase-'));
  const db = new FakeFirestore(), handles = [];
  t.after(async () => { for (const handle of handles) await handle.close().catch(() => {}); await fs.rm(directory, { recursive: true, force: true }); });
  const open = async (extra = {}) => { const handle = await createFirestoreWhatsAppAuth({ db, encryptionKey: key, baileys: utils, env: {}, ...extra }); handles.push(handle); return handle; };
  return { directory, db, open };
}
async function legacy(directory, count = 1) {
  await fs.mkdir(directory, { recursive: true });
  const creds = initAuthCreds();
  await fs.writeFile(path.join(directory, 'creds.json'), JSON.stringify(creds, BufferJSON.replacer));
  await Promise.all(Array.from({ length: count - 1 }, (_value, index) => fs.writeFile(path.join(directory, `session-${index}.json`), JSON.stringify({ key: Buffer.from(`fixture-${index}`) }, BufferJSON.replacer))));
  return creds;
}

test('auth Firestore persiste BufferJSON, proto, exclusões e credenciais sem criar diretório local', async t => {
  const f = await fixture(t), missing = path.join(f.directory, 'absent'), auth = await f.open({ legacyDir: missing });
  await assert.rejects(fs.access(missing), { code: 'ENOENT' });
  await auth.state.keys.set({ session: { 'user/device:1': { key: Buffer.from('not-a-real-session') } }, 'app-state-sync-key': { app: { keyData: Buffer.alloc(32, 4), fingerprint: { rawId: 7 } } } });
  auth.state.creds.nextPreKeyId = 19; await auth.saveCreds(); await auth.close();
  const reopened = await f.open();
  assert.equal((await reopened.state.keys.get('session', ['user/device:1']))['user/device:1'].key.toString(), 'not-a-real-session');
  assert.ok(Buffer.isBuffer((await reopened.state.keys.get('app-state-sync-key', ['app'])).app.keyData));
  assert.equal(reopened.state.creds.nextPreKeyId, 19);
  await reopened.state.keys.set({ session: { 'user/device:1': null } });
  assert.equal((await reopened.state.keys.get('session', ['user/device:1']))['user/device:1'], null);
  const wire = JSON.stringify([...f.db.documents]);
  assert.ok(!wire.includes('not-a-real-session') && !wire.includes('advSecretKey') && !wire.includes('creds.json'));
});

test('importa 838 JSON em lotes e só ativa o manifesto após conferir todos os registros', async t => {
  const f = await fixture(t), source = path.join(f.directory, 'legacy'); await legacy(source, 838);
  const before = await fs.readFile(path.join(source, 'creds.json'));
  const result = await importLegacyWhatsAppSession({ db: f.db, encryptionKey: key, baileys: utils, legacyDir: source, env: {} });
  assert.equal(result.imported, true); assert.equal(result.records, 838);
  assert.ok(f.db.commits.length >= 5);
  assert.ok(f.db.commits.slice(0, -1).every(writes => writes.every(write => write.ref.path !== `${WHATSAPP_FIRESTORE_PATH}/primary`)));
  assert.equal((await fs.readdir(source)).length, 838);
  assert.deepEqual(await fs.readFile(path.join(source, 'creds.json')), before);
  assert.equal((await (await f.open()).state.keys.get('session', ['836']))['836'].key.toString(), 'fixture-836');
});

test('remoto prevalece, logout apaga apenas a sessão e tombstone impede reimportar o legado', async t => {
  const f = await fixture(t), source = path.join(f.directory, 'legacy'), original = await legacy(source, 3);
  const auth = await f.open({ legacyDir: source });
  await fs.writeFile(path.join(source, 'creds.json'), '{broken legacy after migration');
  const otherPath = `${WHATSAPP_FIRESTORE_PATH}/other/auth/preserved`; f.db.documents.set(otherPath, { preserve: true });
  const reopened = await f.open({ legacyDir: source });
  assert.equal(reopened.state.creds.registrationId, original.registrationId);
  await reopened.clear();
  assert.ok(f.db.documents.has(otherPath)); assert.ok(f.db.documents.has('blog/keep'));
  assert.deepEqual(f.db.documents.get('agenteZanotto/main'), { app: 'business-manifest-preserved' });
  assert.equal([...f.db.documents.keys()].filter(location => location.startsWith(`${WHATSAPP_FIRESTORE_PATH}/primary/auth/`)).length, 0);
  const fresh = await f.open({ legacyDir: source });
  assert.notDeepEqual(fresh.state.creds.noiseKey.public, original.noiseKey.public);
  assert.equal(fresh.getStatus().imported, false); await auth.close();
});

test('corrupção ou chave errada não substituem a sessão remota pelo legado', async t => {
  const f = await fixture(t), source = path.join(f.directory, 'legacy'); await legacy(source, 2);
  await f.open({ legacyDir: source });
  const count = f.db.documents.size;
  await assert.rejects(f.open({ encryptionKey: Buffer.alloc(32, 9), legacyDir: source }), { code: 'AGENTE_WHATSAPP_AUTH_INTEGRITY_FAILED' });
  assert.equal(f.db.documents.size, count);
  const record = [...f.db.documents.keys()].find(location => location.includes('/auth/'));
  f.db.documents.delete(record);
  await assert.rejects(f.open({ legacyDir: source }), { code: 'AGENTE_WHATSAPP_AUTH_INTEGRITY_FAILED' });
  assert.equal(f.db.documents.size, count - 1);
});

test('falha em staging preserva originais e mantém sessão sem manifesto ativo', async t => {
  const f = await fixture(t), source = path.join(f.directory, 'legacy'); await legacy(source, 838);
  f.db.failAt = 2;
  await assert.rejects(f.open({ legacyDir: source }), { code: 'AGENTE_WHATSAPP_AUTH_UNAVAILABLE' });
  assert.equal(f.db.documents.has(`${WHATSAPP_FIRESTORE_PATH}/primary`), false);
  assert.equal((await fs.readdir(source)).length, 838);
  f.db.failAt = 0;
  const recovered = await f.open({ legacyDir: source });
  assert.equal(recovered.getStatus().records, 838);
});

test('snapshot legado alterado durante staging não pode ativar a sessão remota', async t => {
  const f = await fixture(t), source = path.join(f.directory, 'legacy'); await legacy(source, 2);
  f.db.afterCommit = async () => { f.db.afterCommit = null; await fs.writeFile(path.join(source, 'session-0.json'), JSON.stringify({ key: 'changed by fixture' })); };
  await assert.rejects(f.open({ legacyDir: source }), { code: 'AGENTE_WHATSAPP_AUTH_LEGACY_CHANGED' });
  assert.equal(f.db.documents.has(`${WHATSAPP_FIRESTORE_PATH}/primary`), false);
  assert.equal((await fs.readdir(source)).length, 2);
});

test('updates serializam, leitura espera confirmação e falha bloqueia novas operações', async t => {
  const f = await fixture(t), auth = await f.open();
  const hold = { reached: gate(), release: gate() }; f.db.hold = hold;
  const first = auth.state.keys.set({ session: { a: { key: Buffer.from('a') } } });
  await hold.reached.promise;
  const second = auth.state.keys.set({ session: { b: { key: Buffer.from('b') } } });
  let readFinished = false; const reading = auth.state.keys.get('session', ['a', 'b']).then(value => { readFinished = true; return value; });
  await Promise.resolve(); assert.equal(readFinished, false);
  hold.release.resolve(); await Promise.all([first, second]);
  assert.equal((await reading).b.key.toString(), 'b');
  f.db.failNext = true;
  await assert.rejects(auth.state.keys.set({ session: { c: { key: Buffer.from('c') } } }), { code: 'AGENTE_WHATSAPP_AUTH_UNAVAILABLE' });
  await assert.rejects(auth.flush(), { code: 'AGENTE_WHATSAPP_AUTH_UNAVAILABLE' });
  await assert.rejects(auth.state.keys.get('session', ['a']), { code: 'AGENTE_WHATSAPP_AUTH_UNAVAILABLE' });
  assert.equal(auth.getStatus().healthy, false);
  const recovered = await f.open(); assert.equal((await recovered.state.keys.get('session', ['c'])).c, null);
});

test('revisão concorrente não pode sobrescrever nem limpar uma sessão mais recente', async t => {
  const f = await fixture(t), first = await f.open(), stale = await f.open();
  await first.state.keys.set({ session: { confirmed: { key: Buffer.from('confirmed') } } });
  await assert.rejects(stale.state.keys.set({ session: { stale: { key: Buffer.from('stale') } } }), { code: 'AGENTE_WHATSAPP_AUTH_REVISION_CONFLICT' });
  await assert.rejects(stale.clear(), { code: 'AGENTE_WHATSAPP_AUTH_REVISION_CONFLICT' });
  const reopened = await f.open(), keys = await reopened.state.keys.get('session', ['confirmed', 'stale']);
  assert.equal(keys.confirmed.key.toString(), 'confirmed'); assert.equal(keys.stale, null);
});

test('cleanup de logout não apaga a geração aberta por outro adapter após o tombstone', async t => {
  const f = await fixture(t), old = await f.open();
  await old.state.keys.set({ session: { old: { key: Buffer.from('old generation') } } });
  const hold = { reached: gate(), release: gate() }; f.db.holdQuery = hold;
  const clearing = old.clear();
  await hold.reached.promise;
  const current = await f.open();
  await current.state.keys.set({ session: { current: { key: Buffer.from('new generation') } } });
  const currentPublicKey = Buffer.from(current.state.creds.noiseKey.public);
  hold.release.resolve();
  await assert.rejects(clearing, { code: 'AGENTE_WHATSAPP_AUTH_REVISION_CONFLICT' });
  const reopened = await f.open(), keys = await reopened.state.keys.get('session', ['current', 'old']);
  assert.deepEqual(reopened.state.creds.noiseKey.public, currentPublicKey);
  assert.equal(keys.current.key.toString(), 'new generation');
  assert.equal(keys.old, null);
  assert.equal(reopened.getStatus().healthy, true);
});

test('createWhatsApp usa Firestore por padrão sem auth local e bloqueia envio após erro de chaves', async t => {
  const f = await fixture(t), authDir = path.join(f.directory, 'never-created'), sockets = [], sent = [];
  const adapter = createWhatsApp({ authDir, env: {} }, { firestoreAuthOptions: { db: f.db, encryptionKey: key }, loadSdk: async () => ({ logger: {}, baileys: { ...utils,
    useMultiFileAuthState() { assert.fail('Firestore não pode gravar auth em disco'); },
    fetchLatestWaWebVersion: async () => ({ version: [2, 3000, 1] }), Browsers: { ubuntu: () => ['test'] }, makeCacheableSignalKeyStore: value => value,
    default(options) { const socket = { options, ev: new EventEmitter(), user: { id: '5511000000000@s.whatsapp.net' }, end() {}, logout: async () => {}, sendMessage: async () => { sent.push(true); return { key: { id: 'unit-message' } }; } }; sockets.push(socket); return socket; },
  } }) });
  t.after(() => adapter.close().catch(() => {}));
  await adapter.connect(); let socket = sockets[0];
  socket.ev.emit('connection.update', { connection: 'open' });
  for (let i = 0; i < 30; i++) await Promise.resolve();
  assert.equal(adapter.getStatus().status, 'connected');
  await assert.rejects(fs.access(authDir), { code: 'ENOENT' });
  await adapter.send('5511000000000@s.whatsapp.net', { text: 'Fixture only, no network.' }); assert.equal(sent.length, 1);
  f.db.failNext = true; socket.options.auth.creds.nextPreKeyId = 99; socket.ev.emit('creds.update', {});
  await assert.rejects(adapter.send('5511000000000@s.whatsapp.net', { text: 'Credentials must persist first.' }), { code: 'AGENTE_WHATSAPP_AUTH_UNAVAILABLE' });
  assert.equal(sent.length, 1);
  await adapter.connect(); socket = sockets.at(-1); socket.ev.emit('connection.update', { connection: 'open' });
  for (let i = 0; i < 30; i++) await Promise.resolve();
  assert.equal(adapter.getStatus().status, 'connected');
  assert.notEqual(socket.options.auth.creds.nextPreKeyId, 99);
  f.db.failNext = true;
  await assert.rejects(socket.options.auth.keys.set({ session: { blocked: { key: Buffer.from('fixture') } } }));
  await assert.rejects(adapter.send('5511000000000@s.whatsapp.net', { text: 'Must not reach socket.' }), { code: 'AGENTE_WHATSAPP_AUTH_UNAVAILABLE' });
  assert.equal(sent.length, 1); assert.equal(adapter.getStatus().status, 'disconnected');
});

test('produção recusa auth JSON e provedor inválido sem iniciar a sessão', () => {
  const authDir = path.resolve(os.tmpdir(), 'agente-whatsapp-no-disk');
  assert.throws(() => createWhatsApp({ authDir, env: { NODE_ENV: 'production', AGENTE_STORE: 'json' } }), { code: 'AGENTE_WHATSAPP_AUTH_INVALID_PROVIDER' });
  assert.throws(() => createWhatsApp({ authDir, env: { AGENTE_STORE: 'unknown' } }), { code: 'AGENTE_WHATSAPP_AUTH_INVALID_PROVIDER' });
});

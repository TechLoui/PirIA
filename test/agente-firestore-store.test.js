import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { createFirestoreStore, prepareLegacyImport, FIRESTORE_NAMESPACE } from '../src/reservapiri/firestore-store.js';
import { defaultSettings } from '../src/reservapiri/store.js';
import { jardimPiriProperty } from '../src/reservapiri/jardim-piri.js';

const key = Buffer.alloc(32, 42);
const adminToken = 'unit-test-admin-token-never-production';
const copy = value => value === undefined ? undefined : structuredClone(value);
const state = () => ({ version: 1, settings: defaultSettings(), conversations: [], bookings: [], messageIds: [] });
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const canonicalFixture = value => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map(name => [name, item[name]])) : item);
const fixtureStateHash = value => createHash('sha256').update(canonicalFixture(value)).digest('hex');
function encryptFixture(value, location) {
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`${FIRESTORE_NAMESPACE}:1:${location}`));
  const ciphertext = Buffer.concat([cipher.update(canonicalFixture(value), 'utf8'), cipher.final()]);
  return { algorithm: 'aes-256-gcm', iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64') };
}
function decryptFixture(value, location) {
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(value.iv, 'base64'));
  decipher.setAAD(Buffer.from(`${FIRESTORE_NAMESPACE}:1:${location}`));
  decipher.setAuthTag(Buffer.from(value.tag, 'base64'));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(value.ciphertext, 'base64')), decipher.final()]).toString('utf8'));
}

/** In-memory public Firestore API fake; never imports Admin SDK or uses network. */
class FakeFirestore {
  projectId = 'grupo-zanotto';
  documents = new Map([['blog/preserved-post', { title: 'Official blog untouched' }]]);
  operations = [];
  transactions = [];
  tail = Promise.resolve();
  failNext = false;
  failNextLease = false;
  throwAfterCommit = false;
  holdNext = null;
  collection(location) { return new Collection(this, location); }
  snapshot(location) {
    this.operations.push({ type: 'get', path: location });
    const value = this.documents.get(location);
    return { id: location.split('/').at(-1), exists: value !== undefined, data: () => copy(value) };
  }
  runTransaction(callback) {
    const operation = this.tail.then(async () => {
      const staged = [], transaction = {
        get: async reference => this.snapshot(reference.path),
        set: (reference, value) => { staged.push({ type: 'set', path: reference.path, value: copy(value) }); return transaction; },
        delete: reference => { staged.push({ type: 'delete', path: reference.path }); return transaction; },
      };
      const result = await callback(transaction);
      const isBusiness = staged.some(entry => entry.path === FIRESTORE_NAMESPACE);
      if (!isBusiness && this.failNextLease && staged.some(entry => entry.type === 'set' && entry.path.endsWith('/private/writer-lease'))) {
        this.failNextLease = false; throw new Error('Injected lease renewal unavailable');
      }
      if (isBusiness && this.holdNext) {
        const hold = this.holdNext; this.holdNext = null;
        hold.reached.resolve(); await hold.release.promise;
      }
      if (isBusiness && this.failNext) { this.failNext = false; throw new Error('Injected unavailable fake transport'); }
      for (const entry of staged) {
        if (entry.type === 'delete') this.documents.delete(entry.path);
        else this.documents.set(entry.path, entry.value);
      }
      this.operations.push(...staged);
      this.transactions.push(staged);
      if (isBusiness && this.throwAfterCommit) { this.throwAfterCommit = false; throw new Error('Injected lost commit acknowledgement'); }
      return result;
    });
    this.tail = operation.catch(() => {});
    return operation;
  }
}
class Collection {
  constructor(db, location) { this.db = db; this.path = location; }
  doc(id) { return new Document(this.db, `${this.path}/${id}`); }
  async get() {
    this.db.operations.push({ type: 'query', path: this.path });
    return { docs: [...this.db.documents.keys()].filter(location => location.startsWith(`${this.path}/`) && location.split('/').length === this.path.split('/').length + 1).map(location => this.db.snapshot(location)) };
  }
}
class Document {
  constructor(db, location) { this.db = db; this.path = location; this.id = location.split('/').at(-1); }
  collection(id) { return new Collection(this.db, `${this.path}/${id}`); }
  async get() { return this.db.snapshot(this.path); }
}

function fixture(t, options = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'agente-firestore-unit-'));
  const db = options.db || new FakeFirestore();
  const stores = [];
  t.after(async () => {
    for (const store of stores.reverse()) try { await store.close(); } catch { /* Expected failed-flush tests preserve their journal until teardown. */ }
    fs.rmSync(directory, { recursive: true, force: true });
  });
  return { directory, db, async open(extra = {}) {
    const store = await createFirestoreStore({ db, directory, encryptionKey: key, adminToken, localJournal: true, heartbeatMs: 0, autoFlushMs: -1, env: {}, ...options, ...extra });
    stores.push(store); return store;
  } };
}

test('cloud-only mode writes no JSON or token and restores solely from Firebase', async t => {
  const f = fixture(t, { localJournal: false, adminToken: undefined });
  let store = await f.open();
  store.data.leads.push({ id: 'cloud-only', name: 'Private cloud guest' }); store.save();
  assert.deepEqual(fs.readdirSync(f.directory), []);
  f.db.failNext = true;
  await assert.rejects(store.flush(), { code: 'AGENTE_STORE_UNAVAILABLE' });
  assert.equal(store.getStatus().pending, true);
  assert.deepEqual(fs.readdirSync(f.directory), []);
  await store.flush(); await store.close(); store = await f.open();
  assert.equal(store.data.leads[0].id, 'cloud-only');
  assert.equal(store.getStatus().localJournal, false);
  assert.deepEqual(fs.readdirSync(f.directory), []);
});

test('legacy transfer is encrypted, additive, atomic and idempotent', async t => {
  const f = fixture(t, { localJournal: false });
  let store = await f.open();
  store.data.properties[0].brief = 'Cloud knowledge preserved'; store.save(); await store.flush(); await store.close();
  const source = state();
  source.conversations.push({ id: 'legacy-conversation', name: 'Private legacy guest', messages: [{ id: 'old-message', role: 'user', content: 'Private legacy message' }] });
  source.bookings.push({ id: 'legacy-booking', mode: 'demo', status: 'paid', token: 'private-token' });
  source.messageIds.push('already-seen');
  const prepared = prepareLegacyImport(source, { encryptionKey: key });
  assert.ok(!JSON.stringify(prepared).includes('Private legacy'));
  f.db.documents.set(`${FIRESTORE_NAMESPACE}/imports/${prepared.id}`, prepared.wire);
  store = await f.open();
  assert.equal(store.data.conversations[0].messages[0].id, 'old-message');
  assert.equal(store.data.bookings[0].property.id, 'casa-elizabeth');
  assert.equal(store.data.properties[0].brief, 'Cloud knowledge preserved');
  assert.deepEqual(store.data.messageIds, ['already-seen']);
  assert.equal(f.db.documents.get(`${FIRESTORE_NAMESPACE}/imports/${prepared.id}`).status, 'applied');
  const transaction = f.db.transactions.find(entries => entries.some(entry => entry.path.endsWith(`/imports/${prepared.id}`)));
  assert.ok(transaction.some(entry => entry.path === FIRESTORE_NAMESPACE));
  await store.close(); store = await f.open();
  assert.equal(store.data.bookings.length, 1); assert.equal(store.data.conversations.length, 1);
  assert.deepEqual(fs.readdirSync(f.directory), []);
});

test('project and encryption key are validated before any Firebase access', async t => {
  const f = fixture(t);
  await assert.rejects(f.open({ projectId: 'another-project' }), { code: 'AGENTE_STORE_PROJECT_MISMATCH' });
  await assert.rejects(f.open({ encryptionKey: null }), { code: 'AGENTE_STORE_ENCRYPTION_KEY_REQUIRED' });
  f.db.projectId = 'another-project';
  await assert.rejects(f.open(), { code: 'AGENTE_STORE_PROJECT_MISMATCH' });
  assert.equal(f.db.operations.length, 0);
});

test('business records round-trip in separate encrypted documents without touching the blog', async t => {
  const f = fixture(t), store = await f.open();
  store.data.settings.deepseekApiKey = 'private-deepseek-unit-key';
  store.data.propertySecrets['casa-elizabeth'] = { apiKey: 'private-artax-unit-key', publicKey: 'private-public-key', writeEnabled: false };
  store.data.leads.push({ id: 'lead-1', phone: '5562000000000', name: 'Private Guest', email: 'guest@example.test' });
  store.data.conversations.push({ id: 'conversation-1', source: 'whatsapp', propertyId: 'casa-elizabeth', name: 'Private Guest', createdAt: '2026-12-02T12:00:00Z', messages: [
    { id: 'message/with/slash', role: 'user', content: 'Private conversation content', createdAt: '2026-12-02T12:00:00Z', propertyId: 'casa-elizabeth' },
  ] });
  store.data.bookings.push({ id: 'booking-1', propertyId: 'casa-elizabeth', property: { id: 'casa-elizabeth' }, mode: 'demo', token: 'private-checkout-token', guest: { name: 'Private Guest' } });
  store.save();
  assert.equal(store.getStatus().pending, true);
  assert.ok(fs.existsSync(store.journalFile));
  const wire = JSON.stringify([...f.db.documents]);
  assert.ok(!wire.includes('private-deepseek-unit-key'));
  assert.ok(!wire.includes('Private Guest'));
  assert.ok(!fs.readFileSync(store.journalFile, 'utf8').includes('private-deepseek-unit-key'));
  await store.flush();
  assert.equal(store.getStatus().pending, false);
  assert.ok(!fs.existsSync(store.journalFile));
  assert.deepEqual(f.db.documents.get('blog/preserved-post'), { title: 'Official blog untouched' });
  const serialized = JSON.stringify([...f.db.documents]);
  for (const secret of ['private-deepseek-unit-key', 'private-artax-unit-key', 'Private Guest', 'private-checkout-token', 'Private conversation content']) assert.ok(!serialized.includes(secret), secret);
  const expected = structuredClone(store.data);
  await store.close();
  const reopened = await f.open();
  assert.deepEqual(reopened.data, expected);
  assert.equal(reopened.adminToken, adminToken);
  assert.ok(f.db.operations.every(operation => operation.path === FIRESTORE_NAMESPACE || operation.path.startsWith(`${FIRESTORE_NAMESPACE}/`)));
  const commit = f.db.transactions.find(entries => entries.some(entry => entry.path.endsWith('/bookings/Ym9va2luZy0x')));
  assert.ok(commit.some(entry => entry.path === FIRESTORE_NAMESPACE));
  assert.ok(commit.some(entry => entry.path.endsWith('/private/writer-lease')));
});

test('save journals synchronously, flush waits for the whole atomic commit and drains concurrent saves', async t => {
  const f = fixture(t), store = await f.open();
  await store.flush(); await store.flush(); // No-op barriers must not cache a settled flush.
  const originalVersion = store.getStatus().committedVersion;
  store.data.settings.agentName = 'First pending name'; store.save();
  assert.equal(f.db.documents.get(FIRESTORE_NAMESPACE).committedVersion, originalVersion);
  const hold = { reached: deferred(), release: deferred() }; f.db.holdNext = hold;
  let settled = false;
  const flushing = store.flush().then(() => { settled = true; });
  await hold.reached.promise;
  assert.equal(settled, false);
  store.data.settings.agentName = 'Latest pending name'; store.save();
  hold.release.resolve(); await flushing;
  assert.equal(store.getStatus().pending, false);
  await store.close();
  const reopened = await f.open();
  assert.equal(reopened.data.settings.agentName, 'Latest pending name');
});

test('a failed remote transaction preserves journal and all previous documents; explicit flush can retry', async t => {
  const f = fixture(t), store = await f.open();
  store.data.settings.agentName = 'Durable after retry'; store.save();
  const before = copy([...f.db.documents]);
  f.db.failNext = true;
  await assert.rejects(store.flush(), { code: 'AGENTE_STORE_UNAVAILABLE' });
  assert.deepEqual([...f.db.documents], before);
  assert.ok(fs.existsSync(store.journalFile));
  assert.equal(store.getStatus().pending, true);
  await store.flush();
  assert.equal(store.getStatus().pending, false);
  assert.ok(!fs.existsSync(store.journalFile));
});

test('failed synchronous journal save stays pending and blocks reads/flush until explicit valid regeneration', async t => {
  const f = fixture(t), store = await f.open();
  const before = copy([...f.db.documents]), originalRename = fs.renameSync;
  store.data.settings.agentName = 'Must remain blocked until durable';
  try {
    fs.renameSync = (source, destination) => {
      if (destination === store.journalFile) throw Object.assign(new Error('Injected disk failure containing private diagnostics'), { code: 'ENOSPC' });
      return originalRename(source, destination);
    };
    assert.throws(() => store.save(), error => error.code === 'AGENTE_STORE_JOURNAL_FAILED' && error.status === 503 && !error.message.includes('private diagnostics'));
  } finally { fs.renameSync = originalRename; }
  assert.equal(store.getStatus().pending, true);
  assert.equal(store.getStatus().lastError, 'AGENTE_STORE_JOURNAL_FAILED');
  assert.throws(() => store.assertHealthy(), { code: 'AGENTE_STORE_JOURNAL_FAILED' });
  await assert.rejects(store.flush(), { code: 'AGENTE_STORE_JOURNAL_FAILED' });
  await assert.rejects(store.flush(), { code: 'AGENTE_STORE_JOURNAL_FAILED' });
  assert.deepEqual([...f.db.documents], before);
  store.save(); // Explicitly regenerate the complete local journal after fixing disk access.
  assert.equal(store.getStatus().pending, true);
  await store.flush(); store.assertHealthy();
  assert.equal(store.getStatus().pending, false);
  await store.close();
  const reopened = await f.open();
  assert.equal(reopened.data.settings.agentName, 'Must remain blocked until durable');
});

test('journal failure during a cloud flush blocks commit and cannot be cleared by a no-op retry', async t => {
  const f = fixture(t), store = await f.open();
  store.data.settings.agentName = 'Pending flush journal'; store.save();
  const before = copy([...f.db.documents]), originalRename = fs.renameSync;
  try {
    fs.renameSync = (source, destination) => {
      if (destination === store.journalFile) throw Object.assign(new Error('Injected disk failure'), { code: 'ENOSPC' });
      return originalRename(source, destination);
    };
    await assert.rejects(store.flush(), { code: 'AGENTE_STORE_JOURNAL_FAILED' });
  } finally { fs.renameSync = originalRename; }
  assert.deepEqual([...f.db.documents], before);
  await assert.rejects(store.flush(), { code: 'AGENTE_STORE_JOURNAL_FAILED' });
  store.save(); await store.flush();
  assert.equal(store.getStatus().pending, false);
});

test('an older in-flight cloud acknowledgement cannot clear a concurrent failed journal save', async t => {
  const f = fixture(t), store = await f.open();
  store.data.settings.agentName = 'Older committed revision'; store.save();
  const hold = { reached: deferred(), release: deferred() }; f.db.holdNext = hold;
  const flushing = store.flush(); await hold.reached.promise;
  const originalRename = fs.renameSync;
  store.data.settings.agentName = 'Newer local state awaiting journal';
  try {
    fs.renameSync = (source, destination) => {
      if (destination === store.journalFile) throw Object.assign(new Error('Injected disk failure'), { code: 'ENOSPC' });
      return originalRename(source, destination);
    };
    assert.throws(() => store.save(), { code: 'AGENTE_STORE_JOURNAL_FAILED' });
  } finally { fs.renameSync = originalRename; }
  hold.release.resolve();
  await assert.rejects(flushing, { code: 'AGENTE_STORE_JOURNAL_FAILED' });
  assert.equal(store.getStatus().pending, true);
  assert.throws(() => store.assertHealthy(), { code: 'AGENTE_STORE_JOURNAL_FAILED' });
  store.save(); await store.flush();
  await store.close();
  assert.equal((await f.open()).data.settings.agentName, 'Newer local state awaiting journal');
});

test('restart recovers the encrypted local journal instead of silently discarding unflushed changes', async t => {
  const f = fixture(t), first = await f.open();
  first.data.settings.agentName = 'Recovered pending setting'; first.save();
  f.db.failNext = true;
  await assert.rejects(first.close(), { code: 'AGENTE_STORE_UNAVAILABLE' });
  assert.ok(fs.existsSync(first.journalFile));
  const reopened = await f.open();
  assert.equal(reopened.data.settings.agentName, 'Recovered pending setting');
  assert.equal(reopened.getStatus().pending, false);
  assert.ok(!fs.existsSync(reopened.journalFile));
});

test('restart migrates an authenticated old-seed journal after verifying its raw hash and preserves pending payment state', async t => {
  const f = fixture(t), first = await f.open();
  const oldState = copy(first.data);
  await first.close();
  const legacy = JSON.parse(fs.readFileSync(new URL('./fixtures/jardim-piri-v1.json', import.meta.url), 'utf8'));
  const location = `properties/${Buffer.from(legacy.id).toString('base64url')}`;
  const wire = f.db.documents.get(`${FIRESTORE_NAMESPACE}/${location}`);
  const record = decryptFixture(wire.encrypted, location);
  const oldGarden = { ...record.value, ...legacy };
  oldState.properties[oldState.properties.findIndex(property => property.id === legacy.id)] = oldGarden;
  // Represent the committed state and manifest written by the previous release.
  f.db.documents.set(`${FIRESTORE_NAMESPACE}/${location}`, { ...wire, encrypted: encryptFixture({ ...record, value: oldGarden }, location) });
  const manifest = { ...f.db.documents.get(FIRESTORE_NAMESPACE), stateHash: fixtureStateHash(oldState) };
  f.db.documents.set(FIRESTORE_NAMESPACE, manifest);
  const pending = copy(oldState);
  pending.settings.agentName = 'Pending operator setting before the knowledge upgrade';
  const booking = {
    id: 'old-journal-booking', propertyId: legacy.id, property: copy(oldGarden), mode: 'demo',
    token: 'old-journal-checkout-unit-only', guest: { name: 'Example Guest' },
    quote: { propertyId: legacy.id, totalCents: 202400, source: 'demo', ages: [7] },
    payment: { id: 'unit-only-processing-payment', status: 'processing', amountCents: 202400, simulated: true },
  };
  pending.bookings.push(booking);
  const journal = {
    data: pending, stateHash: fixtureStateHash(pending), baseVersion: manifest.committedVersion,
    baseStateHash: manifest.stateHash, inFlight: null, migration: manifest.migration,
  };
  fs.writeFileSync(first.journalFile, JSON.stringify({ schema: 1, projectId: 'grupo-zanotto', namespace: FIRESTORE_NAMESPACE, encrypted: encryptFixture(journal, 'local-journal') }));

  const reopened = await f.open();
  assert.equal(reopened.data.settings.agentName, pending.settings.agentName);
  assert.deepEqual(reopened.data.bookings, [booking]);
  for (const field of ['brief', 'description', 'photos', 'policies', 'sources']) {
    assert.deepEqual(reopened.data.properties.find(property => property.id === legacy.id)[field], jardimPiriProperty[field]);
  }
  assert.equal(reopened.getStatus().pending, false);
  assert.ok(reopened.getStatus().committedVersion > manifest.committedVersion);
  assert.ok(!fs.existsSync(reopened.journalFile));
  const expected = copy(reopened.data);
  await reopened.close();
  assert.deepEqual((await f.open()).data, expected);
  assert.deepEqual(f.db.documents.get('blog/preserved-post'), { title: 'Official blog untouched' });
});

test('an authenticated journal with altered raw state and an unchanged claimed hash is rejected without overwriting data', async t => {
  const f = fixture(t), first = await f.open();
  first.data.settings.agentName = 'Legitimate pending setting'; first.save();
  f.db.failNext = true;
  await assert.rejects(first.close(), { code: 'AGENTE_STORE_UNAVAILABLE' });
  const wire = JSON.parse(fs.readFileSync(first.journalFile, 'utf8'));
  const journal = decryptFixture(wire.encrypted, 'local-journal');
  journal.data.settings.agentName = 'Altered data with stale state hash';
  const changed = Buffer.from(JSON.stringify({ ...wire, encrypted: encryptFixture(journal, 'local-journal') }));
  fs.writeFileSync(first.journalFile, changed);
  const before = copy([...f.db.documents]);
  await assert.rejects(f.open(), { code: 'AGENTE_STORE_INVALID_JOURNAL' });
  assert.deepEqual([...f.db.documents], before);
  assert.deepEqual(fs.readFileSync(first.journalFile), changed);
});

test('a lost commit response plus a newer local save recovers the known committed ancestor', async t => {
  const f = fixture(t), first = await f.open();
  first.data.settings.agentName = 'Committed but acknowledgement lost'; first.save();
  const hold = { reached: deferred(), release: deferred() }; f.db.holdNext = hold; f.db.throwAfterCommit = true;
  const flushing = first.flush();
  await hold.reached.promise;
  first.data.settings.agentName = 'Newer locally journalled setting'; first.save();
  hold.release.resolve();
  await assert.rejects(flushing, { code: 'AGENTE_STORE_UNAVAILABLE' });
  // Simulate shutdown while the next cloud attempt cannot be acknowledged.
  f.db.failNext = true;
  await assert.rejects(first.close(), { code: 'AGENTE_STORE_UNAVAILABLE' });
  const reopened = await f.open();
  assert.equal(reopened.data.settings.agentName, 'Newer locally journalled setting');
  assert.ok(!fs.existsSync(reopened.journalFile));
});

test('a second writer is refused; an expired writer cannot commit or delete the replacement lease', async t => {
  let clock = 100_000;
  const f = fixture(t, { now: () => clock, leaseMs: 10_000 });
  const first = await f.open({ ownerId: 'first-writer' });
  const secondDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'agente-firestore-other-'));
  t.after(() => fs.rmSync(secondDirectory, { recursive: true, force: true }));
  await assert.rejects(f.open({ directory: secondDirectory, ownerId: 'second-writer' }), { code: 'AGENTE_STORE_LEASE_BUSY' });
  first.data.settings.agentName = 'Old writer must never win'; first.save();
  clock += 10_001;
  const second = await f.open({ directory: secondDirectory, ownerId: 'second-writer' });
  second.data.settings.agentName = 'New writer wins'; second.save(); await second.flush();
  await assert.rejects(first.flush(), { code: 'AGENTE_STORE_LEASE_LOST' });
  await assert.rejects(first.close(), { code: 'AGENTE_STORE_LEASE_LOST' });
  assert.equal(f.db.documents.get(`${FIRESTORE_NAMESPACE}/private/writer-lease`).ownerId, 'second-writer');
  assert.throws(() => first.save(), { code: 'AGENTE_STORE_CLOSED' });
});

test('heartbeat renews the exclusive lease and fails closed if renewal becomes unavailable', async t => {
  let clock = 100_000;
  const lost = deferred(), f = fixture(t, { now: () => clock, leaseMs: 1000 });
  const store = await f.open({ heartbeatMs: 20, onLeaseLost: lost.resolve });
  const initialExpiry = f.db.documents.get(`${FIRESTORE_NAMESPACE}/private/writer-lease`).expiresAtMs;
  clock += 200;
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.ok(f.db.documents.get(`${FIRESTORE_NAMESPACE}/private/writer-lease`).expiresAtMs > initialExpiry);
  f.db.failNextLease = true;
  const timeout = setTimeout(() => lost.resolve(new Error('Heartbeat notification timeout')), 1000);
  const failure = await lost.promise; clearTimeout(timeout);
  assert.equal(failure.code, 'AGENTE_STORE_LEASE_LOST');
  assert.equal(store.getStatus().lease, 'lost');
  assert.throws(() => store.save(), { code: 'AGENTE_STORE_LEASE_LOST' });
  await assert.rejects(store.flush(), { code: 'AGENTE_STORE_LEASE_LOST' });
});

test('legacy JSON migration is backed up and idempotent; later local JSON edits cannot replace Firestore', async t => {
  const f = fixture(t), legacy = state();
  legacy.settings.agentName = 'ReservaPiri'; legacy.settings.deepseekApiKey = 'legacy-private-key';
  legacy.messageIds = ['already-handled-message'];
  legacy.conversations.push({ id: 'legacy-contact', source: 'whatsapp', messages: [{ role: 'user', content: 'Preserved old message', createdAt: '2026-12-01T12:00:00Z' }] });
  const filename = path.join(f.directory, 'state.json');
  const original = JSON.stringify(legacy); fs.writeFileSync(filename, original);
  const first = await f.open();
  assert.equal(first.data.settings.agentName, 'Agente Zanotto');
  assert.equal(first.data.settings.deepseekApiKey, 'legacy-private-key');
  assert.deepEqual(first.data.messageIds, ['already-handled-message']);
  const backups = fs.readdirSync(f.directory).filter(name => name.startsWith('state.firestore-backup-'));
  assert.equal(backups.length, 1);
  assert.equal(fs.readFileSync(path.join(f.directory, backups[0]), 'utf8'), original);
  assert.equal(fs.readFileSync(filename, 'utf8'), original);
  first.data.settings.agentName = 'Remote authoritative value'; first.save(); await first.close();
  fs.writeFileSync(filename, JSON.stringify({ ...legacy, settings: { ...legacy.settings, agentName: 'Stale local JSON' } }));
  const second = await f.open();
  assert.equal(second.data.settings.agentName, 'Remote authoritative value');
  assert.equal(second.data.conversations[0].messages[0].content, 'Preserved old message');
  assert.equal(fs.readdirSync(f.directory).filter(name => name.startsWith('state.firestore-backup-')).length, 1);
});

test('migration too large for one transaction leaves no partial business import or ready manifest', async t => {
  const f = fixture(t), legacy = state();
  legacy.leads = Array.from({ length: 10 }, (_, index) => ({ id: `lead-${index}`, name: `Lead ${index}` }));
  const original = JSON.stringify(legacy); fs.writeFileSync(path.join(f.directory, 'state.json'), original);
  await assert.rejects(f.open({ maxMutations: 8 }), { code: 'AGENTE_STORE_TRANSACTION_TOO_LARGE' });
  assert.equal(f.db.documents.has(FIRESTORE_NAMESPACE), false);
  assert.equal([...f.db.documents.keys()].filter(location => location.startsWith(`${FIRESTORE_NAMESPACE}/`)).length, 0);
  assert.equal(fs.readFileSync(path.join(f.directory, 'state.json'), 'utf8'), original);
  assert.ok(fs.existsSync(path.join(f.directory, 'state.firestore-journal.json')));
  const recovered = await f.open();
  assert.equal(recovered.data.leads.length, 10);
});

test('large conversation history is split by message; oversize records and transactions fail atomically', async t => {
  const f = fixture(t), store = await f.open();
  store.data.conversations.push({ id: 'large-history', source: 'simulator', propertyId: 'casa-elizabeth', createdAt: '2026-12-02T12:00:00Z',
    messages: Array.from({ length: 3 }, (_, index) => ({ id: `large-${index}`, role: 'user', content: 'x'.repeat(400_000), propertyId: 'casa-elizabeth' })) });
  store.save(); await store.flush();
  const remoteMessages = [...f.db.documents].filter(([location]) => location.includes('/messages/'));
  assert.equal(remoteMessages.length, 3);
  assert.ok(remoteMessages.every(([, wire]) => Buffer.byteLength(JSON.stringify(wire)) < 900_000));
  const before = copy([...f.db.documents]);
  store.data.conversations[0].messages[0].content = 'y'.repeat(710_000); store.save();
  await assert.rejects(store.flush(), { code: 'AGENTE_STORE_DOCUMENT_TOO_LARGE' });
  assert.deepEqual([...f.db.documents], before);
  store.data.conversations[0].messages[0].content = 'x'.repeat(400_000); store.save(); await store.flush();
  store.data.conversations = []; store.save(); await store.flush();
  assert.equal([...f.db.documents.keys()].filter(location => location.includes('/messages/')).length, 0);
  assert.deepEqual(f.db.documents.get('blog/preserved-post'), { title: 'Official blog untouched' });
});

test('too many changes are refused before any business write', async t => {
  const f = fixture(t), store = await f.open({ maxMutations: 8 });
  const before = copy([...f.db.documents]);
  store.data.leads.push(...Array.from({ length: 7 }, (_, index) => ({ id: `new-${index}`, name: `Lead ${index}` })));
  store.save();
  await assert.rejects(store.flush(), { code: 'AGENTE_STORE_TRANSACTION_TOO_LARGE' });
  assert.deepEqual([...f.db.documents], before);
  store.data.leads = []; store.save(); await store.flush();
});

test('prepending to 300 persisted leads changes only the new document and preserves order on reopen', async t => {
  const f = fixture(t), legacy = state();
  legacy.leads = Array.from({ length: 300 }, (_, index) => ({ id: `lead-${index}`, name: `Lead ${index}` }));
  fs.writeFileSync(path.join(f.directory, 'state.json'), JSON.stringify(legacy));
  const store = await f.open();
  const originalLeadDocuments = new Map([...f.db.documents].filter(([location]) => location.startsWith(`${FIRESTORE_NAMESPACE}/leads/`)));
  store.data.leads.unshift({ id: 'newest-lead', name: 'New contact' }); store.save(); await store.flush();
  const commit = f.db.transactions.at(-1);
  assert.ok(commit.length < 10, `Expected a small diff; got ${commit.length} mutations`);
  assert.equal(commit.filter(entry => entry.path.startsWith(`${FIRESTORE_NAMESPACE}/leads/`)).length, 1);
  for (const [location, document] of originalLeadDocuments) assert.deepEqual(f.db.documents.get(location), document);
  const expectedIds = store.data.leads.map(lead => lead.id);
  await store.close();
  const reopened = await f.open();
  assert.deepEqual(reopened.data.leads.map(lead => lead.id), expectedIds);
  reopened.data.leads.unshift({ id: 'even-newer-lead', name: 'Another contact' }); reopened.save(); await reopened.flush();
  assert.ok(f.db.transactions.at(-1).length < 10);
  await reopened.close();
  assert.deepEqual((await f.open()).data.leads.map(lead => lead.id), ['even-newer-lead', ...expectedIds]);
});

test('stable ranks support insertion between anchors, append, deletion and intentional reordering', async t => {
  const f = fixture(t), store = await f.open();
  store.data.leads = ['a', 'b', 'c'].map(id => ({ id, name: id })); store.save(); await store.flush();
  const before = new Map([...f.db.documents].filter(([location]) => location.startsWith(`${FIRESTORE_NAMESPACE}/leads/`)));
  store.data.leads.splice(1, 0, { id: 'between', name: 'Between existing contacts' });
  store.data.leads.push({ id: 'last', name: 'Last contact' }); store.save(); await store.flush();
  assert.equal(f.db.transactions.at(-1).filter(entry => entry.path.startsWith(`${FIRESTORE_NAMESPACE}/leads/`)).length, 2);
  for (const [location, document] of before) assert.deepEqual(f.db.documents.get(location), document);
  await store.close();
  const reordered = await f.open();
  assert.deepEqual(reordered.data.leads.map(lead => lead.id), ['a', 'between', 'b', 'c', 'last']);
  reordered.data.leads.reverse(); reordered.save(); await reordered.flush();
  reordered.data.leads.splice(1, 1); reordered.save(); await reordered.flush();
  assert.equal(f.db.transactions.at(-1).filter(entry => entry.path.startsWith(`${FIRESTORE_NAMESPACE}/leads/`)).length, 1);
  const expected = reordered.data.leads.map(lead => lead.id);
  await reordered.close();
  assert.deepEqual((await f.open()).data.leads.map(lead => lead.id), expected);
});

test('incompatible namespace, invalid legacy JSON and wrong encryption key fail without overwriting data', async t => {
  const f = fixture(t);
  f.db.documents.set(FIRESTORE_NAMESPACE, { owner: 'someone-else' });
  await assert.rejects(f.open(), { code: 'AGENTE_STORE_NAMESPACE_OCCUPIED' });
  assert.deepEqual(f.db.documents.get(FIRESTORE_NAMESPACE), { owner: 'someone-else' });
  f.db.documents.delete(FIRESTORE_NAMESPACE);
  fs.writeFileSync(path.join(f.directory, 'state.json'), '{broken-json');
  await assert.rejects(f.open(), { code: 'AGENTE_STORE_INVALID_LEGACY' });
  assert.equal(fs.readFileSync(path.join(f.directory, 'state.json'), 'utf8'), '{broken-json');
  fs.unlinkSync(path.join(f.directory, 'state.json'));
  const store = await f.open(); await store.close();
  const businessBefore = [...f.db.documents].filter(([location]) => !location.endsWith('/writer-lease'));
  await assert.rejects(f.open({ encryptionKey: Buffer.alloc(32, 1) }), { code: 'AGENTE_STORE_DECRYPT_FAILED' });
  assert.deepEqual([...f.db.documents].filter(([location]) => !location.endsWith('/writer-lease')), businessBefore);
});

test('a stale local journal is quarantined when another writer has committed a different revision', async t => {
  const f = fixture(t), first = await f.open();
  first.data.settings.agentName = 'Unflushed original host'; first.save();
  f.db.failNext = true; await assert.rejects(first.close(), { code: 'AGENTE_STORE_UNAVAILABLE' });
  const journal = fs.readFileSync(first.journalFile);
  const otherDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'agente-firestore-conflict-'));
  t.after(() => fs.rmSync(otherDirectory, { recursive: true, force: true }));
  const other = await f.open({ directory: otherDirectory });
  other.data.settings.agentName = 'Different committed host'; other.save(); await other.close();
  const before = copy([...f.db.documents]);
  await assert.rejects(f.open(), { code: 'AGENTE_STORE_JOURNAL_CONFLICT' });
  assert.deepEqual([...f.db.documents], before);
  assert.deepEqual(fs.readFileSync(first.journalFile), journal);
});

test('close flushes pending changes, releases only its lease and rejects further saves', async t => {
  const f = fixture(t), store = await f.open();
  store.data.settings.agentName = 'Saved on close'; store.save();
  await store.close(); await store.close();
  assert.equal(f.db.documents.has(`${FIRESTORE_NAMESPACE}/private/writer-lease`), false);
  assert.equal(store.getStatus().lease, 'closed');
  assert.throws(() => store.save(), { code: 'AGENTE_STORE_CLOSED' });
  const reopened = await f.open(); assert.equal(reopened.data.settings.agentName, 'Saved on close');
});

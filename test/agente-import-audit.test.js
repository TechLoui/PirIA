import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createFirestoreStore, prepareLegacyImport } from '../src/reservapiri/firestore-store.js';

const key = Buffer.alloc(32, 21), namespace = 'agenteZanotto/main';
class Database {
  projectId = 'grupo-zanotto'; documents = new Map(); failBusiness = false;
  snapshot(location) { return { id: location.split('/').at(-1), exists: this.documents.has(location), data: () => structuredClone(this.documents.get(location)) }; }
  document(location) { return { path: location, get: async () => this.snapshot(location), collection: name => this.collection(`${location}/${name}`) }; }
  collection(location) { return { doc: id => this.document(`${location}/${id}`), get: async () => ({ docs: [...this.documents.keys()].filter(key => key.startsWith(`${location}/`) && key.split('/').length === location.split('/').length + 1).map(key => this.snapshot(key)) }) }; }
  async runTransaction(work) {
    const staged = [], result = await work({ get: async reference => this.snapshot(reference.path), set: (reference, value) => staged.push({ path: reference.path, value: structuredClone(value) }), delete: reference => staged.push({ path: reference.path, remove: true }) });
    if (this.failBusiness && staged.some(entry => entry.path === namespace)) { this.failBusiness = false; throw new Error('Injected atomic commit failure'); }
    for (const entry of staged) if (entry.remove) this.documents.delete(entry.path); else this.documents.set(entry.path, entry.value);
    return result;
  }
}
function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'agente-import-audit-')), db = new Database(), opened = [];
  t.after(async () => { for (const store of opened.reverse()) try { await store.close(); } catch {} fs.rmSync(directory, { recursive: true, force: true }); });
  return { db, directory, async open() {
    const store = await createFirestoreStore({ db, directory, encryptionKey: key, env: {}, adminToken: 'unit-admin-only-not-production', localJournal: false, heartbeatMs: 0, autoFlushMs: -1 }); opened.push(store); return store;
  }, queue(source) { const prepared = prepareLegacyImport(source, { encryptionKey: key }); const location = `${namespace}/imports/${prepared.id}`; db.documents.set(location, prepared.wire); return location; } };
}
const timestamp = '2026-12-02T12:00:00.000Z';

test('a failed migration transaction leaves both business state and archive acknowledgement unchanged, then retries exactly once', async t => {
  const f = fixture(t), initial = await f.open(), source = structuredClone(initial.data); await initial.close();
  source.conversations.push({ id: 'migrated-c', propertyId: 'casa-elizabeth', createdAt: timestamp, messages: [{ id: 'migrated-m', propertyId: 'casa-elizabeth', createdAt: timestamp, role: 'user', content: 'Unit historical content' }] });
  source.bookings.push({ id: 'migrated-b', propertyId: 'casa-elizabeth', createdAt: timestamp, mode: 'live', payment: { status: 'processing', tid: 'unit-bank-reference' }, artax: { status: 'submitting', writeAttempted: true, requestReference: 'migrated-b' } });
  const location = f.queue(source), manifestBefore = structuredClone(f.db.documents.get(namespace));
  f.db.failBusiness = true;
  await assert.rejects(f.open(), { code: 'AGENTE_STORE_UNAVAILABLE' });
  assert.deepEqual(f.db.documents.get(namespace), manifestBefore);
  assert.equal(f.db.documents.get(location).status, 'pending');
  assert.ok(![...f.db.documents.keys()].some(key => key.startsWith(`${namespace}/bookings/`)));
  const recovered = await f.open();
  assert.equal(recovered.data.bookings.length, 1); assert.equal(recovered.data.conversations.length, 1);
  assert.deepEqual(recovered.data.bookings[0].payment, source.bookings[0].payment);
  assert.deepEqual(recovered.data.bookings[0].artax, source.bookings[0].artax);
  assert.equal(f.db.documents.get(location).status, 'applied');
  await recovered.close();
  const restarted = await f.open(); assert.equal(restarted.data.bookings.length, 1); assert.equal(restarted.data.conversations.length, 1);
  assert.deepEqual(fs.readdirSync(f.directory), []);
});

test('conflicting IDs stop migration without overwriting cloud records or acknowledging the archive', async t => {
  const f = fixture(t), initial = await f.open();
  initial.data.conversations.push({ id: 'same-id', propertyId: 'casa-elizabeth', createdAt: timestamp, messages: [{ id: 'message-id', propertyId: 'casa-elizabeth', role: 'user', content: 'Current cloud content' }] });
  initial.save(); await initial.flush(); const source = structuredClone(initial.data); await initial.close();
  source.conversations[0].messages[0].content = 'Different legacy content';
  const location = f.queue(source), before = structuredClone(f.db.documents.get(namespace));
  await assert.rejects(f.open(), { code: 'AGENTE_STORE_IMPORT_CONFLICT' });
  assert.deepEqual(f.db.documents.get(namespace), before); assert.equal(f.db.documents.get(location).status, 'pending');
  assert.deepEqual(fs.readdirSync(f.directory), []);
});

test('invalid encrypted import cannot alter the manifest or be marked applied', async t => {
  const f = fixture(t), initial = await f.open(), source = structuredClone(initial.data); await initial.close();
  const location = f.queue(source), before = structuredClone(f.db.documents.get(namespace));
  const wire = f.db.documents.get(location); wire.encrypted.tag = Buffer.alloc(16, 0).toString('base64');
  await assert.rejects(f.open(), { code: 'AGENTE_STORE_DECRYPT_FAILED' });
  assert.deepEqual(f.db.documents.get(namespace), before); assert.equal(f.db.documents.get(location).status, 'pending');
  assert.deepEqual(fs.readdirSync(f.directory), []);
});

test('migration imports credentials for a new property while preserving cloud credentials and explicit clearing', async t => {
  const f = fixture(t), initial = await f.open();
  const cloudCredentials = { apiKey: 'unit-cloud-key-preserved', publicKey: 'unit-cloud-public-key', writeEnabled: false };
  initial.data.propertySecrets['casa-elizabeth'] = cloudCredentials;
  initial.data.propertySecrets['casa-jardim-piri'] = {}; // Explicit operator clearing must win over legacy secrets.
  initial.save(); await initial.flush();
  const source = structuredClone(initial.data); await initial.close();
  source.properties.push({ ...source.properties[0], id: 'imported-property', slug: 'imported-property', name: 'Imported Property', publicBookingUrl: 'https://imported-property.artaxnet.com' });
  const importedCredentials = { apiKey: 'unit-imported-property-key', publicKey: 'unit-imported-public-key', writeEnabled: false };
  source.propertySecrets['imported-property'] = importedCredentials;
  source.propertySecrets['casa-elizabeth'] = { apiKey: 'unit-stale-elizabeth-key', writeEnabled: true };
  source.propertySecrets['casa-jardim-piri'] = { apiKey: 'unit-cleared-garden-key', writeEnabled: true };
  const location = f.queue(source), migrated = await f.open();
  assert.ok(migrated.data.properties.some(property => property.id === 'imported-property'));
  assert.deepEqual(migrated.data.propertySecrets['imported-property'], importedCredentials);
  assert.deepEqual(migrated.data.propertySecrets['casa-elizabeth'], cloudCredentials);
  assert.deepEqual(migrated.data.propertySecrets['casa-jardim-piri'], {});
  assert.equal(f.db.documents.get(location).status, 'applied');
  await migrated.close();
  const restarted = await f.open();
  assert.deepEqual(restarted.data.propertySecrets['imported-property'], importedCredentials);
  assert.deepEqual(restarted.data.propertySecrets['casa-elizabeth'], cloudCredentials);
  assert.deepEqual(restarted.data.propertySecrets['casa-jardim-piri'], {});
  assert.deepEqual(fs.readdirSync(f.directory), []);
});

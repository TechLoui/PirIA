import test from 'node:test';
import assert from 'node:assert/strict';
import { createRuntimeStore } from '../src/reservapiri/runtime-store.js';

test('runtime seleciona Firestore grupo-zanotto explicitamente, sem abrir JSON como fallback', async () => {
  const expected = { provider: 'fake-firestore' };
  const result = await createRuntimeStore({ env: { AGENTE_STORE: 'firestore', AGENTE_FIREBASE_PROJECT_ID: 'grupo-zanotto' }, directory: '.test-agent-data',
    localFactory() { assert.fail('A falha do Firebase não pode escolher outro banco silenciosamente'); },
    async firestoreFactory(options) { assert.equal(options.projectId, 'grupo-zanotto'); return expected; } });
  assert.equal(result, expected);
});

test('runtime propaga erro de credenciais e rejeita provider desconhecido', async () => {
  const localFactory = () => assert.fail('Fallback local não autorizado');
  await assert.rejects(() => createRuntimeStore({ env: { AGENTE_STORE: 'firestore' }, localFactory,
    async firestoreFactory() { throw Object.assign(new Error('Projeto incorreto'), { code: 'AGENTE_STORE_PROJECT_MISMATCH' }); } }), { code: 'AGENTE_STORE_PROJECT_MISMATCH' });
  await assert.rejects(() => createRuntimeStore({ env: { AGENTE_STORE: 'desconhecido' }, localFactory }), { code: 'AGENTE_STORE_INVALID_PROVIDER' });
});

test('runtime defaults to Firebase and refuses JSON in production', async () => {
  let selected;
  await createRuntimeStore({ env: {}, async firestoreFactory(options) { selected = options; return {}; }, localFactory() { assert.fail('JSON must be explicitly selected outside production'); } });
  assert.equal(selected.localJournal, false); assert.equal(selected.projectId, 'grupo-zanotto');
  await assert.rejects(createRuntimeStore({ env: { NODE_ENV: 'production', AGENTE_STORE: 'json' } }), { code: 'AGENTE_STORE_FIRESTORE_REQUIRED' });
});

test('runtime aguarda lease anterior durante reinício e tem limite de espera', async () => {
  let clock = 0, attempts = 0;
  const common = { env: { AGENTE_STORE: 'firestore' }, now: () => clock, wait: async ms => { clock += ms; }, leaseWaitMs: 5000 };
  const result = await createRuntimeStore({ ...common, async firestoreFactory() {
    if (++attempts < 3) throw Object.assign(new Error('Lease ativo'), { code: 'AGENTE_STORE_LEASE_BUSY' });
    return { connected: true };
  } });
  assert.equal(result.connected, true); assert.equal(clock, 4000);
  clock = 0;
  await assert.rejects(() => createRuntimeStore({ ...common, async firestoreFactory() { throw Object.assign(new Error('Lease ativo'), { code: 'AGENTE_STORE_LEASE_BUSY' }); } }), { code: 'AGENTE_STORE_LEASE_BUSY' });
  assert.equal(clock, 5000);
});

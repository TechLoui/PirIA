import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { randomBytes } from 'node:crypto';
import { createMemoryRepository } from '../src/nagabot/repository.js';
import { createTenantWhatsApp } from '../src/nagabot/tenant-whatsapp.js';
import { createVault } from '../src/nagabot/vault.js';
import { allowBusinessWhatsApp } from './helpers/tenant-business-whatsapp.js';

const STATE_ID = 'platform-whatsapp-state';
const settle = async () => { for (let index = 0; index < 8; index++) await new Promise(resolve => setImmediate(resolve)); };
async function pairedFirst(env){await env.first.whatsapp.connect('a');const socket=env.first.sdk.sockets[0];socket.options.auth.creds.registered=true;socket.ev.emit('creds.update',{});socket.ev.emit('connection.update',{connection:'open'});await settle();}
function clock() {
  let time = Date.parse('2026-12-04T12:00:00Z'), sequence = 0;
  const tasks = new Map();
  return {
    now: () => time,
    timers: { setTimeout(fn, delay) { const id = { sequence: ++sequence, unref() {} }; tasks.set(id, { fn, at: time + delay }); return id; }, clearTimeout(id) { tasks.delete(id); } },
    async advance(ms) { time += ms; for (const [id, task] of [...tasks]) if (task.at <= time) { tasks.delete(id); task.fn(); } await settle(); },
    count: () => tasks.size,
  };
}
function transport() {
  const sockets = []; let loads = 0;
  return { sockets, loads: () => loads, loadSdk: async () => { loads++; return {
    logger: { trace() {}, debug() {}, info() {}, warn() {}, error() {}, child() { return this; } },
    qrToDataURL: async () => 'data:image/png;base64,dGVzdA==',
    baileys: {
      BufferJSON: { replacer: (_key, value) => value, reviver: (_key, value) => value },
      initAuthCreds: () => ({ registered: false }), fetchLatestBaileysVersion: async () => ({ version: [2, 3000, 123] }),
      default(options) { const socket = { options, ev: new EventEmitter(), end() {}, async logout() {} }; sockets.push(socket); return socket; },
    },
  }; } };
}
async function fixture() {
  const repository = createMemoryRepository(), vault = createVault({ masterKey: randomBytes(32) }), time = clock();
  for (const id of ['a', 'b']) await repository.createTenant({ id, name: 'Cliente ' + id, status: 'active', modules: { whatsapp: true } });
  for (const id of ['a', 'b']) await allowBusinessWhatsApp(repository, id);
  const make = (storage = repository, options = {}) => {
    const sdk = transport();
    return { sdk, whatsapp: createTenantWhatsApp({ repository: storage, vault, enabled: true, loadSdk: sdk.loadSdk, now: time.now, timers: time.timers, ...options }) };
  };
  const first = make();
  return { repository, vault, time, make, first };
}

test('rolling deploy resumes the prior tenant session after release, without connecting unused tenants or duplicating retries', async () => {
  const env = await fixture(), next = env.make();
  try {
    await pairedFirst(env);
    await next.whatsapp.resume(); await next.whatsapp.resume();
    assert.equal(next.sdk.loads(), 0);
    assert.equal(env.time.count(), 2); // Existing heartbeat and exactly one resume retry.
    await env.first.whatsapp.close();
    await env.time.advance(14999); assert.equal(next.sdk.loads(), 0);
    await env.time.advance(1); assert.equal(next.sdk.loads(), 1); assert.equal(next.sdk.sockets.length, 1);
    assert.equal((await env.repository.getTenantWorkspaceRecord('a', 'whatsapp-settings', STATE_ID)).desiredConnection, true);
    assert.equal(await env.repository.getTenantWorkspaceRecord('b', 'whatsapp-settings', STATE_ID), null);
    assert.equal((await next.whatsapp.status('b')).status, 'disconnected');
  } finally { await env.first.whatsapp.close(); await next.whatsapp.close(); }
  assert.equal(env.time.count(), 0);
});

test('a held lease is retried only six times at 15 second intervals and never loads a competing SDK', async () => {
  const env = await fixture(); let reads = 0;
  const storage = { ...env.repository, getTenantWorkspaceRecord: async (tid, kind, id) => { if (tid === 'a' && kind === 'whatsapp-settings' && id === STATE_ID) reads++; return env.repository.getTenantWorkspaceRecord(tid, kind, id); } };
  const next = env.make(storage);
  try {
    await pairedFirst(env); await next.whatsapp.resume(); assert.equal(reads, 1);
    for (let retry = 1; retry <= 6; retry++) { await env.time.advance(15000); assert.equal(reads, retry + 1); }
    await env.time.advance(15000); assert.equal(reads, 7); assert.equal(next.sdk.loads(), 0);
    assert.equal((await next.whatsapp.status('a')).status, 'error');
    await env.first.whatsapp.close(); await env.time.advance(15000); assert.equal(next.sdk.loads(), 0);
  } finally { await env.first.whatsapp.close(); await next.whatsapp.close(); }
  assert.equal(env.time.count(), 0);
});

test('manual disconnect cancels a pending resume and persists the disconnected intention', async () => {
  const env = await fixture(), next = env.make();
  try {
    await pairedFirst(env); await next.whatsapp.resume(); await env.first.whatsapp.close();
    await next.whatsapp.disconnect('a');
    assert.equal((await env.repository.getTenantWorkspaceRecord('a', 'whatsapp-settings', STATE_ID)).desiredConnection, false);
    await env.time.advance(120000); await next.whatsapp.resume();
    assert.equal(next.sdk.loads(), 0); assert.equal(env.time.count(), 0);
  } finally { await env.first.whatsapp.close(); await next.whatsapp.close(); }
});

test('disconnect during a held lease prevents later automatic acquisition even when the disconnect must be retried manually', async () => {
  const env = await fixture(), next = env.make();
  try {
    await pairedFirst(env); await next.whatsapp.resume();
    await assert.rejects(next.whatsapp.disconnect('a'), { code: 'PLATFORM_WHATSAPP_LEASE_HELD' });
    await env.first.whatsapp.close(); await env.time.advance(120000); await next.whatsapp.resume();
    assert.equal(next.sdk.loads(), 0); assert.equal(env.time.count(), 0);
    await next.whatsapp.connect('a'); assert.equal(next.sdk.loads(), 1); // Explicit reconnect remains available.
  } finally { await env.first.whatsapp.close(); await next.whatsapp.close(); }
});

test('resume rereads shared desiredConnection and tenant permission before a scheduled retry', async () => {
  for (const change of ['disconnect', 'suspend', 'disable']) {
    const env = await fixture(), next = env.make();
    try {
      await pairedFirst(env); await next.whatsapp.resume();
      if (change === 'disconnect') await env.first.whatsapp.disconnect('a');
      else {
        await env.first.whatsapp.close();
        await env.repository.updateTenant('a', tenant => ({ ...tenant, ...(change === 'suspend' ? { status: 'suspended' } : { modules: { ...tenant.modules, whatsapp: false } }) }));
      }
      await env.time.advance(15000); await env.time.advance(120000);
      assert.equal(next.sdk.loads(), 0, change); assert.equal(env.time.count(), 0, change);
    } finally { await env.first.whatsapp.close(); await next.whatsapp.close(); }
  }
});

test('close cancels waiting retries and an in-flight state read cannot create a socket after shutdown', async () => {
  const env = await fixture(), next = env.make();
  await pairedFirst(env); await next.whatsapp.resume(); await next.whatsapp.close(); await env.first.whatsapp.close();
  await env.time.advance(120000); await next.whatsapp.resume(); assert.equal(next.sdk.loads(), 0); assert.equal(env.time.count(), 0);
  await assert.rejects(next.whatsapp.connect('b'), { code: 'tenant_whatsapp_closed' });

  const race = await fixture(); await pairedFirst(race); await race.first.whatsapp.close();
  let release, started; const readStarted = new Promise(resolve => { started = resolve; }), barrier = new Promise(resolve => { release = resolve; });
  const storage = { ...race.repository, async getTenantWorkspaceRecord(tid, kind, id) { if (tid === 'a' && kind === 'whatsapp-settings' && id === STATE_ID) { started(); await barrier; } return race.repository.getTenantWorkspaceRecord(tid, kind, id); } };
  const delayed = race.make(storage), resuming = delayed.whatsapp.resume();
  await readStarted; await delayed.whatsapp.close(); release(); await resuming; await race.time.advance(120000);
  assert.equal(delayed.sdk.loads(), 0); assert.equal(race.time.count(), 0);
});

test('disabled/demo, absent persisted intentions and malformed state do not start sockets or schedule retries', async () => {
  const env = await fixture();
  for (const options of [{ enabled: false }, { demo: true }, {}]) {
    const runtime = env.make(env.repository, options); await runtime.whatsapp.resume();
    assert.equal(runtime.sdk.loads(), 0); assert.equal(env.time.count(), 0); await runtime.whatsapp.close();
  }
  await env.repository.updateTenantWorkspaceRecord('a', 'whatsapp-settings', STATE_ID, () => ({ id: STATE_ID, tenantId: 'a', desiredConnection: true, authGeneration: 'invalid@state', leaseEpoch: 0, lease: null }), { internal: true });
  const malformed = env.make(); await malformed.whatsapp.resume();
  assert.equal(malformed.sdk.loads(), 0); assert.equal(env.time.count(), 0); await malformed.whatsapp.close(); await env.first.whatsapp.close();
});

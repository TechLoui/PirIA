import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createMemoryRepository, createFirestoreRepository } from '../src/nagabot/repository.js';
import { createTenantBookingNotifications, DEFAULT_BOOKING_CONFIRMATION_TEMPLATE, validateBookingConfirmationTemplate } from '../src/nagabot/booking-notifications.js';

const hash = value => createHash('sha256').update(value).digest('hex');
function firestore() {
  const records = new Map(), queries = []; let queue = Promise.resolve();
  const snapshot = path => ({ id: path.split('/').at(-1), exists: records.has(path), data: () => structuredClone(records.get(path)) });
  const doc = path => ({ path, id: path.split('/').at(-1), collection: name => collection(path + '/' + name), get: async () => snapshot(path), create: async value => { if (records.has(path)) throw Error('exists'); records.set(path, structuredClone(value)); } });
  const collection = (path, options = {}) => ({
    path, doc: id => doc(path + '/' + id),
    limit: limit => collection(path, { ...options, limit }),
    where: (field, comparison, value) => { assert.equal(comparison, '=='); return collection(path, { ...options, filter: { field, value } }); },
    orderBy: (field, direction) => collection(path, { ...options, order: { field, direction } }),
    get: async () => {
      queries.push({ path, ...options });
      let entries = [...records].filter(([key]) => key.startsWith(path + '/') && key.split('/').length === path.split('/').length + 1);
      if (options.filter) entries = entries.filter(([, value]) => value[options.filter.field] === options.filter.value);
      if (options.order) entries.sort((a, b) => String(a[1][options.order.field]).localeCompare(String(b[1][options.order.field])) * (options.order.direction === 'desc' ? -1 : 1));
      const docs = entries.slice(0, options.limit ?? Infinity).map(([key]) => snapshot(key)); return { docs, size: docs.length };
    },
  });
  return { records, queries, db: { collection, runTransaction(work) {
    const running = queue.then(async () => {
      const writes = []; let wrote = false;
      const result = await work({ get: async ref => { assert.equal(wrote, false); return ref.get(); }, set(ref, value) { wrote = true; writes.push([ref.path, structuredClone(value)]); } });
      for (const [path, value] of writes) records.set(path, value); return result;
    }); queue = running.catch(() => {}); return running;
  } } };
}

async function fixture({ repository = createMemoryRepository(), configured = true } = {}) {
  let clock = Date.parse('2026-12-04T15:00:00.000Z'), online = true;
  const calls = [], reads = [], statusReads = [];
  for (const id of ['a', 'b']) await repository.createTenant({ id, name: 'Pousada ' + id.toUpperCase(), status: 'active', mode: 'hospedagem', modules: { atendimento: true, whatsapp: true, reservas: true } });
  await repository.putUser('owner', { status: 'active', memberships: { a: 'admin' } });
  await repository.putUser('operator', { status: 'active', memberships: { a: 'operator' } });
  await repository.putUser('foreign', { status: 'active', memberships: { b: 'admin' } });
  await repository.putUser('general', { status: 'active', platformRole: 'superadmin', memberships: {} });
  const settings = async (tid = 'a', patch = {}) => repository.updateTenantWorkspaceRecord(tid, 'settings', 'main', previous => ({ ...previous, id: 'main', tenantId: tid, bookingNotifications: { enabled: true, template: DEFAULT_BOOKING_CONFIRMATION_TEMPLATE, version: 'v1', ...previous?.bookingNotifications, ...patch } }), { internal: true });
  await settings('a'); await settings('b');
  const booking = input => ({ ...input, status: 'confirmed', guestName: 'Ana Silva', phone: '+5562991111111', arrival: '2027-01-10', departure: '2027-01-12', roomName: 'Suíte Jardim' });
  let read = async input => booking(input), send = async () => ({ accepted: true, messageId: 'SENT_' + calls.length });
  const verifyBooking = async input => { reads.push(input); return read(input); };
  const whatsapp = { status: async tid => { statusReads.push(tid); return { status: online ? 'connected' : 'disconnected' }; }, sendText: async (tid, value) => { calls.push({ tid, ...value }); return send(tid, value); } };
  const make = () => createTenantBookingNotifications({ repository, whatsapp, ...(configured ? { verifyBooking } : {}), now: () => clock });
  const service = make();
  const confirm = (bookingId = 'booking-1', tenantId = 'a') => service.confirmReference({ tenantId, bookingId });
  return { repository, service, make, calls, reads, statusReads, settings, booking, confirm, advance: ms => { clock += ms; }, setOnline: value => { online = value; }, setRead: value => { read = value; }, setSend: value => { send = value; }, jobs: (tid = 'a', options) => repository.listTenantBookingNotificationRecords(tid, options) };
}

test('template validation accepts only documented variables, bounds text, and requires the reference and dates', () => {
  assert.equal(validateBookingConfirmationTemplate('  ' + DEFAULT_BOOKING_CONFIRMATION_TEMPLATE + '  '), DEFAULT_BOOKING_CONFIRMATION_TEMPLATE);
  for (const value of ['', 'Olá {nome}', DEFAULT_BOOKING_CONFIRMATION_TEMPLATE + '{pago}', DEFAULT_BOOKING_CONFIRMATION_TEMPLATE + '{{nome}}', DEFAULT_BOOKING_CONFIRMATION_TEMPLATE + '{', DEFAULT_BOOKING_CONFIRMATION_TEMPLATE + '\x00', 'x'.repeat(1801)]) assert.throws(() => validateBookingConfirmationTemplate(value), { code: 'booking_notification_invalid_template' });
});

test('unconfigured source, disabled settings and non-confirmed statuses cannot queue or send', async () => {
  const missing = await fixture({ configured: false });
  assert.deepEqual(missing.service.status(), { configured: false });
  await assert.rejects(missing.confirm(), { status: 503, code: 'booking_notification_source_unavailable' });
  await assert.rejects(missing.service.dispatchPending('a'), { status: 503 });
  assert.equal((await missing.jobs()).length, 0); assert.equal(missing.calls.length, 0);
  const env = await fixture(); await env.settings('a', { enabled: false });
  assert.deepEqual(await env.confirm(), { queued: false, reason: 'disabled' }); assert.equal(env.reads.length, 0);
  await env.settings('a', { enabled: true });
  for (const status of ['pending', 'cancelled', 'paid', 2, undefined]) {
    env.setRead(async input => ({ ...env.booking(input), status }));
    assert.equal((await env.confirm()).queued, false);
  }
  assert.equal((await env.jobs()).length, 0); assert.equal(env.calls.length, 0);
});

for (const backend of ['memory', 'firestore']) test(backend + ': concurrent references and dispatchers retain at-most-once delivery across restarts', async () => {
  const wire = firestore(), env = await fixture({ repository: backend === 'memory' ? createMemoryRepository() : createFirestoreRepository(wire.db) });
  const conversationId = 'wa-' + hash('5562991111111');
  for (const tid of ['a', 'b']) await env.repository.updateTenantWorkspaceRecord(tid, 'conversations', conversationId, () => ({ id: conversationId, tenantId: tid, phone: '+5562991111111', channel: 'whatsapp', status: 'open', mode: 'human', messages: [], notes: [], receipts: {} }), { internal: true });
  const received = await Promise.all(Array.from({ length: 16 }, () => env.confirm()));
  assert.equal(received.filter(value => value.queued).length, 1); assert.equal((await env.jobs()).length, 1);
  env.setSend(async () => { const stored = (await env.jobs())[0]; assert.equal(stored.status, 'sending'); assert.equal(typeof stored.claimToken, 'string'); return { accepted: true, messageId: 'SENT_1' }; });
  const other = env.make(); await Promise.all([env.service.dispatchPending('a'), other.dispatchPending('a')]);
  assert.equal(env.calls.length, 1); assert.equal(env.calls[0].tid, 'a'); assert.equal(env.calls[0].to, '+5562991111111');
  assert.match(env.calls[0].text, /Ana Silva/); assert.match(env.calls[0].text, /Pousada A/); assert.match(env.calls[0].text, /10\/01\/2027/); assert.match(env.calls[0].text, /Suíte Jardim/);
  assert.equal(/pago|pagamento|quitado/i.test(env.calls[0].text), false);
  const restarted = env.make(); await restarted.confirmReference({ tenantId: 'a', bookingId: 'booking-1' }); await restarted.dispatchPending('a'); assert.equal(env.calls.length, 1);
  const privateJob = (await env.jobs())[0]; assert.equal(privateJob.status, 'sent'); assert.equal(privateJob.messageId, 'SENT_1'); assert.equal(privateJob.delivery.text, env.calls[0].text);
  assert.equal((await env.repository.getTenantWorkspaceRecord('a', 'conversations', conversationId)).messages.length, 1);
  assert.equal((await env.repository.getTenantWorkspaceRecord('b', 'conversations', conversationId)).messages.length, 0);
  const readCount = env.reads.length, statusCount = env.statusReads.length;
  const listing = await restarted.list({ uid: 'owner' }, 'a');
  assert.equal(listing.notifications[0].bookingCode, 'booking-1'); assert.equal(listing.notifications[0].phoneMasked, '+•••••••••1111');
  const safe = JSON.stringify(listing); for (const secret of ['+5562991111111', 'claimToken', 'idempotencyKey', 'SENT_1', 'Suíte Jardim', 'Ana Silva']) assert.equal(safe.includes(secret), false);
  assert.equal(env.reads.length, readCount); assert.equal(env.statusReads.length, statusCount);
  if (backend === 'firestore') {
    const scoped = wire.queries.filter(value => value.path.endsWith('workspace_booking-notifications'));
    assert.ok(scoped.some(value => value.filter?.value === 'queued' && value.limit === 10));
    assert.ok(scoped.some(value => !value.filter && value.order?.field === 'createdAt' && value.order.direction === 'desc' && value.limit === 50));
    assert.ok(scoped.every(value => value.path.includes('/tenants/a/') && value.limit <= 50));
  }
});

test('confirmation only accepts an internal reference and a complete, owning PMS response', async () => {
  const env = await fixture();
  await assert.rejects(env.service.confirmReference({ tenantId: 'a', bookingId: 'booking-1', phone: '+14155552671' }), { code: 'booking_notification_invalid_reference' });
  await assert.rejects(env.confirm('../foreign'), { code: 'invalid_id' });
  for (const patch of [{ tenantId: 'b' }, { bookingId: 'foreign-booking' }, { phone: '123@g.us' }, { phone: '' }, { phone: '62991111111' }, { phone: '5562991111111' }, { arrival: '2027-02-30' }, { departure: '2027-01-09' }, { roomName: '' }, { guestName: '{pago}' }]) {
    env.setRead(async input => ({ ...env.booking(input), ...patch })); await assert.rejects(env.confirm());
  }
  assert.equal((await env.jobs()).length, 0); assert.equal(env.calls.length, 0);
  env.setRead(async () => { throw Error('private PMS token must not leak'); });
  await assert.rejects(env.confirm(), error => error.status === 503 && !error.message.includes('private PMS token'));
  await env.repository.updateTenant('a', tenant => ({ ...tenant, mode: 'experiencias' })); await assert.rejects(env.confirm(), { status: 403 });
});

test('accepted confirmations create the owning private inbox thread and preserve international numbers', async () => {
  for (const assistant of [false, true]) {
    const env = await fixture();
    await env.repository.updateTenant('a', tenant => ({ ...tenant, modules: { ...tenant.modules, ia: assistant } }));
    await env.repository.updateTenantWorkspaceRecord('a', 'settings', 'main', previous => ({ ...previous, ai: { enabled: true } }), { internal: true });
    env.setRead(async input => ({ ...env.booking(input), phone: '+1 (415) 555-2671' }));
    await env.confirm(); await env.service.dispatchPending('a');
    assert.equal(env.calls[0].to, '+14155552671');
    const inbox = await env.repository.listTenantWorkspaceRecords('a', 'conversations');
    assert.equal(inbox.length, 1); assert.equal(inbox[0].phone, '+14155552671'); assert.equal(inbox[0].contactName, 'Ana Silva');
    assert.equal(inbox[0].mode, assistant ? 'assistant' : 'human'); assert.equal(inbox[0].status, 'open'); assert.equal(inbox[0].messages[0].delivery, 'sent');
    assert.equal(inbox[0].messages[0].source, 'booking_confirmation'); assert.deepEqual(inbox[0].notes, []); assert.deepEqual(inbox[0].receipts, {});
    assert.equal((await env.repository.listTenantWorkspaceRecords('b', 'conversations')).length, 0);
    await env.make().dispatchPending('a'); assert.equal((await env.repository.listTenantWorkspaceRecords('a', 'conversations'))[0].messages.length, 1);
  }
});

test('dispatch re-verifies ownership, status, recipient, stay data and template before sending', async () => {
  for (const scenario of [
    { patch: { status: 'cancelled' }, status: 'cancelled' },
    { patch: { phone: '+14155552671' }, status: 'requires_review' },
    { patch: { roomName: 'Outro quarto' }, status: 'requires_review' },
    { patch: { arrival: '2027-01-11' }, status: 'requires_review' },
    { patch: { tenantId: 'b' }, status: 'requires_review' },
    { patch: { phone: '' }, status: 'requires_review' },
  ]) {
    const env = await fixture(); await env.confirm();
    env.setRead(async input => ({ ...env.booking(input), ...scenario.patch }));
    await env.service.dispatchPending('a'); assert.equal(env.calls.length, 0); assert.equal((await env.jobs())[0].status, scenario.status);
    await env.service.dispatchPending('a'); assert.equal(env.calls.length, 0);
  }
  const changed = await fixture(); await changed.confirm(); await changed.settings('a', { version: 'v2' }); await changed.service.dispatchPending('a');
  assert.equal((await changed.jobs())[0].status, 'requires_review'); assert.equal(changed.calls.length, 0);
  const down = await fixture(); await down.confirm(); down.setRead(async () => { throw Error('private provider error'); }); await down.service.dispatchPending('a');
  assert.equal((await down.jobs())[0].status, 'queued'); assert.equal(down.calls.length, 0);
});

test('pauses, suspended tenants, disabled modules and known disconnections prevent delivery', async () => {
  const env = await fixture(); await env.confirm(); env.setOnline(false);
  const initialReads = env.reads.length; await env.service.dispatchPending('a'); assert.equal(env.reads.length, initialReads); assert.equal((await env.jobs())[0].status, 'queued');
  env.setOnline(true); await env.settings('a', { enabled: false }); await env.service.dispatchPending('a'); assert.equal(env.calls.length, 0);
  await env.settings('a', { enabled: true }); env.setRead(async input => { await env.settings('a', { enabled: false }); return env.booking(input); });
  await env.service.dispatchPending('a'); assert.equal((await env.jobs())[0].status, 'queued'); assert.equal(env.calls.length, 0);
  await env.settings('a', { enabled: true }); env.setRead(async input => { env.setOnline(false); return env.booking(input); }); await env.service.dispatchPending('a'); assert.equal(env.calls.length, 0);
  env.setOnline(true); await env.repository.updateTenant('a', tenant => ({ ...tenant, modules: { ...tenant.modules, reservas: false } }));
  await assert.rejects(env.service.dispatchPending('a'), { code: 'module_disabled' }); assert.equal(env.calls.length, 0);
  await env.repository.updateTenant('a', tenant => ({ ...tenant, status: 'suspended' })); await assert.rejects(env.service.dispatchPending('a'), { code: 'tenant_suspended' });
  const pausedIntake = await fixture(); pausedIntake.setRead(async input => { await pausedIntake.settings('a', { enabled: false }); return pausedIntake.booking(input); });
  assert.equal((await pausedIntake.confirm()).queued, false); assert.equal((await pausedIntake.jobs()).length, 0);
});

test('uncertain adapter results are review-only and cannot be replayed automatically', async () => {
  for (const send of [async () => { throw Error('private transport error'); }, async () => ({ accepted: false, messageId: 'REJECTED' }), async () => ({ accepted: true }), async () => ({ accepted: true, messageId: 'bad\nidentifier' })]) {
    const env = await fixture(); env.setSend(send); await env.confirm(); await env.service.dispatchPending('a');
    assert.equal((await env.jobs())[0].status, 'requires_review'); assert.equal(env.calls.length, 1);
    const restarted = env.make(); await restarted.confirmReference({ tenantId: 'a', bookingId: 'booking-1' }); await restarted.dispatchPending('a'); assert.equal(env.calls.length, 1);
    assert.equal(JSON.stringify(await restarted.list('owner', 'a')).includes('private transport error'), false);
  }
});

test('an inbox write failure preserves accepted private queue history and never repeats transport', async () => {
  const env = await fixture(); await env.confirm(); const original = env.repository.updateTenantWorkspaceRecord;
  env.repository.updateTenantWorkspaceRecord = (tid, collection, ...args) => {
    if (collection === 'conversations') throw Error('inbox storage unavailable');
    return original(tid, collection, ...args);
  };
  assert.equal((await env.service.dispatchPending('a')).sent, 1);
  const job = (await env.jobs())[0]; assert.equal(job.status, 'sent'); assert.equal(job.delivery.text, env.calls[0].text);
  await env.make().dispatchPending('a'); assert.equal(env.calls.length, 1);
});

test('a crash after transport leaves a durable non-retryable claim and later requires review', async () => {
  const env = await fixture(); await env.confirm();
  const original = env.repository.updateTenantWorkspaceRecord;
  env.repository.updateTenantWorkspaceRecord = (tid, collection, id, fn, options) => original(tid, collection, id, async (previous, context) => {
    const next = await fn(previous, context);
    if (collection === 'booking-notifications' && previous?.status === 'sending' && ['sent', 'requires_review'].includes(next.status)) throw Error('simulated crash while saving result');
    return next;
  }, options);
  await assert.rejects(env.service.dispatchPending('a'), { code: 'booking_notification_persistence_unavailable' });
  assert.equal((await env.jobs())[0].status, 'sending'); assert.equal(env.calls.length, 1);
  env.repository.updateTenantWorkspaceRecord = original;
  await env.make().dispatchPending('a'); assert.equal(env.calls.length, 1); assert.equal((await env.jobs())[0].status, 'sending');
  env.advance(600001); await env.make().dispatchPending('a'); assert.equal((await env.jobs())[0].status, 'requires_review'); assert.equal(env.calls.length, 1);
});

for (const backend of ['memory', 'firestore']) test(backend + ': historical receipts do not block new jobs and each batch sends at most ten', async () => {
  const wire = firestore(), env = await fixture({ repository: backend === 'memory' ? createMemoryRepository() : createFirestoreRepository(wire.db) });
  const oldIds = [];
  for (let index = 0; index < 115; index++) {
    const result = await env.confirm('old-' + index); oldIds.push(result.notification.id);
    await env.repository.updateTenantWorkspaceRecord('a', 'booking-notifications', result.notification.id, value => ({ ...value, status: 'sent', sentAt: '2026-12-04T14:00:00.000Z' }), { internal: true });
    env.advance(1000);
  }
  for (let index = 0; index < 13; index++) { await env.confirm('new-' + index); env.advance(1000); }
  await env.service.dispatchPending('a'); assert.equal(env.calls.length, 10);
  assert.equal((await env.jobs('a', { status: 'queued' })).length, 3);
  const listing = await env.service.list('owner', 'a'); assert.equal(listing.notifications.length, 50); assert.equal(listing.notifications[0].bookingCode, 'new-12');
  await env.make().dispatchPending('a'); assert.equal(env.calls.length, 13);
  await env.make().confirmReference({ tenantId: 'a', bookingId: 'old-0' }); await env.make().dispatchPending('a'); assert.equal(env.calls.length, 13);
  assert.equal((await env.repository.getTenantWorkspaceRecord('a', 'booking-notifications', oldIds[0])).status, 'sent');
  await assert.rejects(env.jobs('a', { limit: 51 }), { code: 'invalid_booking_notification_query' });
  await assert.rejects(env.jobs('a', { status: 'anything' }), { code: 'invalid_booking_notification_query' });
});

test('listing resolves persisted roles, keeps tenant scope and causes no model, PMS or WhatsApp calls', async () => {
  const env = await fixture(); await env.confirm(); await env.confirm('private-b', 'b');
  const reads = env.reads.length;
  for (const actor of ['owner', 'operator', 'general']) assert.equal((await env.service.list(actor, 'a')).notifications.length, 1);
  await assert.rejects(env.service.list({ uid: 'foreign', platformRole: 'superadmin', memberships: { a: 'admin' } }, 'a'), { status: 403 });
  await env.repository.putUser('operator', { status: 'suspended', memberships: { a: 'operator' } }); await assert.rejects(env.service.list('operator', 'a'), { status: 403 });
  await env.repository.putUser('owner', { status: 'active', memberships: {} }); await assert.rejects(env.service.list('owner', 'a'), { status: 403 });
  assert.equal(env.reads.length, reads); assert.equal(env.statusReads.length, 0); assert.equal(env.calls.length, 0);
});

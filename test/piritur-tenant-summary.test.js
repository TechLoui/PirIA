import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryTenantRecords, createFirestoreTenantRecords } from '../src/nagabot/tenant-records.js';
import { createTenantWorkspaceService } from '../src/nagabot/tenant-workspace.js';

const clone = value => value == null ? null : structuredClone(value), at = '2026-12-03T12:00:00.000Z';
const expected = {
  leads: ['id', 'tenantId', 'createdAt', 'stage'],
  conversations: ['id', 'tenantId', 'createdAt'],
  properties: ['id', 'tenantId', 'status', 'inventory'],
  requests: ['id', 'tenantId', 'createdAt', 'status'],
  usage: ['id', 'tenantId', 'day', 'count'],
};
const common = (tenantId, id) => ({ id, tenantId, createdAt: at, updatedAt: at, createdBy: 'admin', updatedBy: 'admin' });
function fixture(provider, { supportsSelect = true } = {}) {
  const records = new Map(), selections = [], transfers = [], users = new Map([['admin', { uid: 'admin', status: 'active', platformRole: null, memberships: { a: 'admin' } }]]), tenants = new Map(['a', 'b'].map(id => [id, { id, name: 'Negócio ' + id, status: 'active', modules: { atendimento: true, leads: true, relatorios: true, reservas: true, propriedades: true } }]));
  const key = (tid, kind, id) => `${tid}/${kind}/${id}`;
  for (const tid of ['a', 'b']) {
    records.set(key(tid, 'conversations', 'c1'), { ...common(tid, 'c1'), contactName: 'PRIVATE-PERSON-' + tid, phone: '5562999999999', email: 'private-person@example.test', channel: 'manual', status: 'open', mode: 'human', lastMessage: 'PRIVATE-LAST-MESSAGE', messages: Array.from({ length: 100 }, (_, index) => ({ id: String(index), text: 'PRIVATE-TRANSCRIPT-' + 'x'.repeat(1000) })), notes: ['PRIVATE-INTERNAL-NOTE'], receipts: { secret: true }, whatsappJid: 'private-provider-id' });
    records.set(key(tid, 'leads', 'l1'), { ...common(tid, 'l1'), name: 'PRIVATE-LEAD', stage: 'qualified', phone: 'private-phone', email: 'private-email', history: ['PRIVATE-HISTORY'], notes: 'PRIVATE-LEAD-NOTES' });
    records.set(key(tid, 'properties', 'p1'), { ...common(tid, 'p1'), name: 'PRIVATE-PROPERTY', status: 'active', inventory: 3, capacity: 2, services: ['PRIVATE-SERVICE'] });
    records.set(key(tid, 'requests', 'r1'), { ...common(tid, 'r1'), guestName: 'PRIVATE-GUEST', status: 'requested', phone: 'private-phone', notes: 'PRIVATE-REQUEST-NOTES', history: ['PRIVATE-REQUEST-HISTORY'] });
    records.set(key(tid, 'usage', '2026-12-03'), { ...common(tid, '2026-12-03'), day: '2026-12-03', count: 4 });
  }
  let methods;
  if (provider === 'memory') methods = createMemoryTenantRecords({ serial: fn => Promise.resolve().then(fn), record: clone, users, tenants, workspaceRecords: records });
  else {
    const parse = path => path.replace(/^nagabot\/main\/tenants\//, '').replace('/workspace_', '/');
    const snapshot = (path, fields) => { const value = records.get(parse(path)); return { id: path.split('/').at(-1), exists: Boolean(value), data: () => fields ? Object.fromEntries(fields.filter(field => Object.hasOwn(value, field)).map(field => [field, clone(value[field])])) : clone(value) }; };
    const query = (path, limit = Infinity, fields) => ({
      doc: id => ({ collection: kind => query(path + '/' + id + '/' + kind), get: async () => snapshot(path + '/' + id) }),
      limit: number => query(path, number, fields),
      ...(supportsSelect ? { select: (...selected) => { selections.push({ path, fields: selected }); return query(path, limit, selected); } } : {}),
      async get() {
        const prefix = parse(path) + '/', docs = [...records.keys()].filter(key => key.startsWith(prefix) && key.slice(prefix.length).indexOf('/') < 0).slice(0, limit).map(key => snapshot('nagabot/main/tenants/' + key.replace('/', '/workspace_'), fields));
        transfers.push(...docs.map(doc => doc.data())); return { docs };
      },
    });
    methods = createFirestoreTenantRecords({ db: {}, root: { collection: name => query('nagabot/main/' + name) }, record: clone });
  }
  const repository = { ...methods, getUser: async id => clone(users.get(id)), getTenant: async id => clone(tenants.get(id)) };
  return { repository, records, selections, transfers, service: createTenantWorkspaceService({ repository, now: () => Date.parse(at) }) };
}

for (const provider of ['memory', 'firestore']) test(`${provider}: campos de resumo são fechados por coleção e preservam identidade`, async () => {
  const f = fixture(provider);
  for (const kind of Object.keys(expected)) {
    const rows = await f.repository.listTenantWorkspaceRecords('a', kind, { summary: true }); assert.equal(rows.length, 1); assert.deepEqual(Object.keys(rows[0]).sort(), [...expected[kind]].sort()); assert.equal(rows[0].tenantId, 'a'); assert.ok(!JSON.stringify(rows).includes('PRIVATE-'));
  }
  const full = await f.repository.listTenantWorkspaceRecords('a', 'conversations'); assert.equal(full[0].messages.length, 100); assert.equal(full[0].notes.length, 1);
  if (provider === 'firestore') { assert.equal(f.selections.length, 5); assert.deepEqual(f.selections[1].fields, expected.conversations); }
  for (const [kind, summary] of [['whatsapp-auth', true], ['conversations', ['messages']], ['leads', 'inbox'], ['requests', 'unknown']]) await assert.rejects(f.repository.listTenantWorkspaceRecords('a', kind, { summary }), { code: 'invalid_workspace_projection' });
});

for (const provider of ['memory', 'firestore']) test(`${provider}: inbox usa projeção curta e detalhe mantém histórico; dashboard evita PII`, async () => {
  const f = fixture(provider), inbox = await f.service.listConversations('admin', 'a');
  assert.equal(inbox.conversations[0].contactName, 'PRIVATE-PERSON-a'); assert.equal(inbox.conversations[0].lastMessage, 'PRIVATE-LAST-MESSAGE'); assert.equal(inbox.conversations[0].phoneMasked, '•••••••••9999'); assert.equal(inbox.conversations[0].canReply, true);
  for (const field of ['phone', 'email', 'messages', 'notes', 'receipts', 'whatsappJid', 'createdBy']) assert.equal(Object.hasOwn(inbox.conversations[0], field), false, field);
  const detail = await f.service.getConversation('admin', 'a', 'c1'); assert.equal(detail.conversation.messages.length, 100); assert.equal(detail.conversation.phone, '5562999999999');
  f.transfers.length = 0; const dashboard = await f.service.dashboard('admin', 'a', { from: '2026-12-01', to: '2026-12-03' });
  assert.deepEqual(dashboard.metrics, { leads: 1, conversations: 1, openRequests: 1, confirmedExternalRequests: 0, properties: 1, manualInventory: 3 }); assert.equal(dashboard.series[2].aiRequests, 4); assert.equal(dashboard.leadStages.qualified, 1); assert.ok(!JSON.stringify(dashboard).includes('PRIVATE-'));
  if (provider === 'firestore') { assert.ok(!JSON.stringify(f.transfers).includes('PRIVATE-')); assert.ok(!JSON.stringify(f.transfers).includes('messages')); assert.ok(!JSON.stringify(f.transfers).includes('phone')); }
});

for (const provider of ['memory', 'firestore']) test(`${provider}: projeção mantém isolamento e rejeita documento com identidade divergente`, async () => {
  const f = fixture(provider);
  assert.equal((await f.repository.listTenantWorkspaceRecords('b', 'conversations', { summary: 'inbox' }))[0].contactName, 'PRIVATE-PERSON-b');
  await assert.rejects(f.service.listConversations('admin', 'b'), { code: 'tenant_access_denied' });
  f.records.set('a/conversations/c1', { ...f.records.get('a/conversations/c1'), tenantId: 'b' });
  await assert.rejects(f.repository.listTenantWorkspaceRecords('a', 'conversations', { summary: true }), { code: 'workspace_identity_mismatch' });
  await assert.rejects(f.repository.getTenantWorkspaceRecord('a', 'conversations', 'c1'), { code: 'workspace_identity_mismatch' });
  f.records.set('a/conversations/c1', { ...f.records.get('a/conversations/c1'), tenantId: 'a', id: 'different' }); await assert.rejects(f.repository.listTenantWorkspaceRecords('a', 'conversations', { summary: 'inbox' }), { code: 'workspace_identity_mismatch' });
});

test('fallback sem select ainda aplica a projeção fechada e respeita o limite, sem esconder excesso', async () => {
  const f = fixture('firestore', { supportsSelect: false });
  assert.deepEqual(Object.keys((await f.repository.listTenantWorkspaceRecords('a', 'conversations', { summary: true }))[0]), expected.conversations);
  f.records.set('a/conversations/c2', { ...f.records.get('a/conversations/c1'), id: 'c2' }); await assert.rejects(f.repository.listTenantWorkspaceRecords('a', 'conversations', { summary: true, limit: 1 }), { code: 'workspace_pagination_required' });
});

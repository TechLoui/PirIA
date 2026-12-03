import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createMemoryRepository, createFirestoreRepository } from '../src/nagabot/repository.js';
import { createVault } from '../src/nagabot/vault.js';
import { createPlatformCommunicationsService } from '../src/nagabot/communications.js';
import { createTenantCrmService } from '../src/nagabot/crm.js';
import { createCrmProspectsService } from '../src/nagabot/crm-prospects.js';
import { createClientRegistrationService } from '../src/nagabot/client-registration.js';
import { createPlatformBoletoService } from '../src/nagabot/boletos.js';

const clone = value => value == null ? value : structuredClone(value);
function firestore() {
  const records = new Map(); let queue = Promise.resolve();
  const snapshot = path => ({ id: path.split('/').at(-1), exists: records.has(path), data: () => clone(records.get(path)) });
  const document = path => ({ path, id: path.split('/').at(-1), collection: name => collection(`${path}/${name}`), get: async () => snapshot(path), create: async value => { if (records.has(path)) throw Object.assign(Error('exists'), { code: 6 }); records.set(path, clone(value)); } });
  const collection = (path, limit = Infinity, fields) => ({ path, doc: id => document(`${path}/${id}`), limit: n => collection(path, n, fields), select: (...names) => collection(path, limit, names), async get() { const docs = [...records.keys()].filter(key => key.startsWith(path + '/') && key.split('/').length === path.split('/').length + 1).slice(0, limit).map(key => { const value = snapshot(key); return fields ? { ...value, data: () => Object.fromEntries(fields.filter(field => Object.hasOwn(value.data(), field)).map(field => [field, value.data()[field]])) } : value; }); return { docs, size: docs.length }; } });
  const db = { projectId: 'unit-test-no-network', collection, runTransaction(work) { const next = queue.then(async () => { const writes = [], value = await work({ get: ref => ref.get(), set: (ref, data) => writes.push([ref.path, clone(data)]) }); writes.forEach(([path, data]) => records.set(path, data)); return value; }); queue = next.catch(() => {}); return next; } };
  return { records, db, repository: createFirestoreRepository(db) };
}

async function fixture({ repository = createMemoryRepository(), demo = false, configured = true, connected = true, sendImpl, sendTimeoutMs = 30, boletoEnvironment = 'production', issue = true } = {}) {
  let at = Date.parse('2026-12-03T12:00:00.000Z'), emissionCalls = 0, connects = 0, disconnects = 0;
  const sent = [], audits = [], vault = createVault({ masterKey: randomBytes(32) });
  const append = repository.appendAudit.bind(repository); repository.appendAudit = async value => { audits.push(clone(value)); return append(value); };
  await repository.putUser('root', { status: 'active', platformRole: 'superadmin', memberships: {} });
  await repository.putUser('operator', { status: 'active', platformRole: 'tenant', memberships: { company: 'admin' } });
  await repository.createTenant({ id: 'company', name: 'Negócio fictício', status: 'active' });
  const crm = createTenantCrmService({ repository, vault, now: () => at });
  await crm.saveAdmin('root', 'company', { personType: 'pf', legalName: 'Pagador fictício', document: '52998224725', contactName: 'Responsável fictício', email: 'pessoa@example.test', phone: '+55 (62) 99999-9999', billingAddress: { street: 'Rua de teste', number: '10', district: 'Centro', city: 'Pirenópolis', state: 'GO', zipcode: '72980000', complement: '' } });
  const prospects = createCrmProspectsService({ repository, now: () => at });
  const prospect = await prospects.createAdmin('root', { name: 'Contato fictício', contactName: 'Prospect fictício', phone: '+55 (62) 98888-8888' });
  const registrations = createClientRegistrationService({ repository, vault, publicUrl: 'https://piritur.com.br', now: () => at });
  const invitation = await registrations.createAdmin('root', { prospectId: prospect.id });
  const boletoAdapter = { configured: true, environment: boletoEnvironment, issuanceAvailable: true, liveEnabled: true, configVersion: 'dummy', async emit(request) { emissionCalls++; return { ...request, provider: 'ipag', environment: boletoEnvironment, externalId: '12345', status: 'pending', paymentUrl: (boletoEnvironment === 'production' ? 'https://api.ipag.com.br' : 'https://sandbox.ipag.com.br') + '/boleto?t=123456789abcdef0123456789abcdef0', digitableLine: '', barcode: '' }; } };
  const boletoService = createPlatformBoletoService({ repository, vault, adapter: boletoAdapter, now: () => at });
  const { preview } = await boletoService.previewAdmin('root', 'company', { period: '2026-12', amountCents: 6000, dueDate: '2026-12-10', description: 'Mensalidade fictícia' });
  if (issue) await boletoService.issueAdmin('root', 'company', preview.id, { confirm: true });
  const whatsapp = { status: () => ({ configured, status: connected ? 'connected' : 'disconnected', qrDataUrl: '', phoneMasked: '+55 •• •••••-0000', lastError: '' }), async connect() { connects++; }, async disconnect() { disconnects++; }, async sendText(value) { sent.push(clone(value)); return sendImpl ? sendImpl(value) : { accepted: true, messageId: 'FAKE-MESSAGE-' + sent.length }; } };
  const make = (repo = repository, extra = {}) => createPlatformCommunicationsService({ repository: repo, vault, whatsapp, demo, now: () => at, sendTimeoutMs, ...extra });
  const service = make();
  const raw = { tenantId: 'company', templateId: 'mensagem' };
  const enqueue = async (changes = {}, actor = 'root') => { const data = await service.previewAdmin(actor, { ...raw, ...changes }); await service.queueAdmin(actor, { previewId: data.preview.id, confirm: true }); return data.preview; };
  return { service, make, repository, vault, crm, prospects, prospect, registrations, invitation, raw, enqueue, whatsapp, boletoId: preview.id, sent, audits, now: () => at, advance: ms => { at += ms; }, emissionCalls: () => emissionCalls, connectionCalls: () => [connects, disconnects] };
}

test('somente administrador ativo persistido acessa modelos, prévias, fila e conexão', async () => {
  const f = await fixture();
  for (const actor of ['operator', { uid: 'operator', platformRole: 'superadmin' }]) {
    await assert.rejects(f.service.stateAdmin(actor), { status: 403 });
    await assert.rejects(f.service.previewAdmin(actor, f.raw), { status: 403 });
    await assert.rejects(f.service.saveTemplateAdmin(actor, 'mensagem', { name: 'Modelo', body: 'Olá {empresa}' }), { status: 403 });
    await assert.rejects(f.service.connectAdmin(actor, { confirm: true }), { status: 403 });
  }
  await f.repository.putUser('root', { status: 'inactive', platformRole: 'superadmin', memberships: {} });
  await assert.rejects(f.service.stateAdmin('root'), { status: 403 }); assert.equal(f.sent.length, 0); assert.deepEqual(f.connectionCalls(), [0, 0]);
});

test('demonstração e configuração/conexão indisponíveis nunca enviam ou conectam por acidente', async () => {
  for (const options of [{ demo: true }, { configured: false }, { connected: false }]) {
    const f = await fixture(options), preview = await f.enqueue();
    await assert.rejects(f.service.sendAdmin('root', preview.id, { confirm: true }));
    await f.service.runDue(); assert.equal(f.sent.length, 0);
    if (options.demo || options.configured === false) await assert.rejects(f.service.connectAdmin('root', { confirm: true }));
    assert.deepEqual(f.connectionCalls(), [0, 0]);
  }
});

test('modelos aceitam somente variáveis conhecidas e preservam os acessos exigidos', async () => {
  const f = await fixture();
  for (const body of ['Olá {api_key}', 'Olá {empresa', 'Olá {{empresa}}', 'Olá }', 'Olá\u0000', 'x'.repeat(4001)]) await assert.rejects(f.service.saveTemplateAdmin('root', 'mensagem', { name: 'Modelo', body }), { code: 'communication_invalid' });
  await assert.rejects(f.service.saveTemplateAdmin('root', 'boleto', { name: 'Boleto', body: 'Olá {empresa}, pague sua mensalidade.' }), { code: 'communication_invalid' });
  await assert.rejects(f.service.saveTemplateAdmin('root', 'cadastro', { name: 'Cadastro', body: 'Olá {responsavel}, complete o cadastro.' }), { code: 'communication_invalid' });
  const changed = await f.service.saveTemplateAdmin('root', 'boleto', { name: 'Boleto', body: 'Olá {responsavel}, {empresa}: {valor}, {vencimento}. {boleto_link}' });
  assert.ok(changed.template.body.includes('{boleto_link}')); assert.equal(f.sent.length, 0);
});

test('mensagem personalizada não pode retirar o link real obrigatório de boleto/cadastro', async () => {
  const f = await fixture();
  await assert.rejects(f.service.previewAdmin('root', { ...f.raw, templateId: 'boleto', boletoId: f.boletoId, message: 'Olá {empresa}, sua mensalidade está pronta.' }), { code: 'communication_invalid' });
  await assert.rejects(f.service.previewAdmin('root', { prospectId: f.prospect.id, templateId: 'cadastro', registrationInviteId: f.invitation.invitation.id, registrationUrl: f.invitation.registrationUrl, message: 'Cadastre-se hoje, {empresa}.' }), { code: 'communication_invalid' });
  await assert.rejects(f.service.previewAdmin('root', { ...f.raw, templateId: 'boleto', boletoId: f.boletoId, message: 'Seu código: {linha_digitavel}' }), { code: 'communication_invalid' });
  assert.equal(f.sent.length, 0);
});

test('prévia resolve dados do CRM, cifra destinatário/texto e não envia nem chama financeiro', async () => {
  const f = await fixture(), before = f.emissionCalls();
  const result = await f.service.previewAdmin('root', { ...f.raw, templateId: 'boleto', boletoId: f.boletoId });
  assert.match(result.preview.body, /Negócio fictício/); assert.match(result.preview.body, /60,00/); assert.match(result.preview.body, /10\/12\/2026/); assert.match(result.preview.recipientMasked, /9999$/); assert.equal(result.preview.body.includes('{valor}'), false);
  const saved = await f.repository.getPlatformCommunicationRecord('previews', result.preview.id); assert.ok(saved.sealedMessage); assert.ok(!JSON.stringify(saved).includes('5562999999999')); assert.ok(!JSON.stringify(saved).includes(result.preview.body));
  await f.service.stateAdmin('root'); assert.equal(f.sent.length, 0); assert.equal(f.emissionCalls(), before);
  assert.ok(!JSON.stringify(f.audits).includes(result.preview.body));
});

test('fila é idempotente, exige confirmação e prévia dentro da validade', async () => {
  const f = await fixture(), { preview } = await f.service.previewAdmin('root', f.raw);
  for (const raw of [{ previewId: preview.id }, { previewId: preview.id, confirm: false }, { previewId: preview.id, confirm: true, phone: '5562888888888' }]) await assert.rejects(f.service.queueAdmin('root', raw), { code: 'communication_invalid' });
  await Promise.all([f.service.queueAdmin('root', { previewId: preview.id, confirm: true }), f.service.queueAdmin('root', { previewId: preview.id, confirm: true })]);
  assert.equal((await f.repository.listPlatformCommunicationRecords('outbox')).length, 1); assert.equal(f.sent.length, 0);
  const next = await f.service.previewAdmin('root', f.raw); f.advance(15 * 60000 + 1);
  await assert.rejects(f.service.queueAdmin('root', { previewId: next.preview.id, confirm: true }), { code: 'communication_preview_expired' });
});

test('duplo envio entre instâncias gera um único transporte e replay sent não repete mensagem', async () => {
  const db = firestore(); let release; const pending = new Promise(resolve => { release = resolve; });
  const f = await fixture({ repository: db.repository, sendTimeoutMs: 1000, sendImpl: async () => { await pending; return { accepted: true, messageId: 'FAKE-1' }; } }), preview = await f.enqueue();
  const second = f.make(createFirestoreRepository(db.db));
  const first = f.service.sendAdmin('root', preview.id, { confirm: true }); await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(second.sendAdmin('root', preview.id, { confirm: true })); assert.equal(f.sent.length, 1); release();
  assert.equal((await first).message.status, 'sent'); assert.equal((await second.sendAdmin('root', preview.id, { confirm: true })).message.status, 'sent'); assert.equal(f.sent.length, 1);
  const row = await createFirestoreRepository(db.db).getPlatformCommunicationRecord('outbox', preview.id); assert.equal(row.status, 'sent'); assert.equal(row.providerMessageId, 'FAKE-1');
});

test('alterações no CRM ou no nome do cliente invalidam prévia/fila sem envio', async () => {
  for (const modify of [f => f.crm.saveAdmin('root', 'company', { phone: '5562988888888' }), f => f.repository.updateTenant('company', current => ({ ...current, name: 'Empresa alterada' }))]) {
    const f = await fixture(), preview = await f.enqueue(); f.advance(1000); await modify(f);
    await assert.rejects(f.service.sendAdmin('root', preview.id, { confirm: true }), { code: 'communication_preview_changed' }); assert.equal(f.sent.length, 0);
  }
});

test('boleto já pago não pode ser disparado, mesmo quando o envio já estava na fila', async () => {
  const f = await fixture(), preview = await f.enqueue({ templateId: 'boleto', boletoId: f.boletoId });
  await f.repository.updatePlatformBoleto(f.boletoId, current => ({ ...current, status: 'paid', reconciliation: { at: new Date(f.now()).toISOString(), source: 'admin', statusCode: 8, capturedAmountCents: current.amountCents, paymentConfirmed: true, providerUpdatedAt: '', lastCallbackHash: '', firstPaymentConfirmedAt: new Date(f.now()).toISOString() } }));
  await assert.rejects(f.service.sendAdmin('root', preview.id, { confirm: true })); assert.equal(f.sent.length, 0);
  await assert.rejects(f.service.previewAdmin('root', { ...f.raw, templateId: 'boleto', boletoId: f.boletoId }));
});

test('boletos de sandbox, prévias ou outro cliente não são aceitos para disparo', async () => {
  for (const options of [{ boletoEnvironment: 'sandbox' }, { issue: false }]) {
    const f = await fixture(options); await assert.rejects(f.service.previewAdmin('root', { ...f.raw, templateId: 'boleto', boletoId: f.boletoId }), { code: 'communication_invalid' }); assert.equal(f.sent.length, 0);
  }
  const f = await fixture(); await f.repository.createTenant({ id: 'other', name: 'Outro negócio', status: 'active' }); await f.crm.saveAdmin('root', 'other', { phone: '5562988888888', contactName: 'Outro responsável' });
  await assert.rejects(f.service.previewAdmin('root', { tenantId: 'other', templateId: 'boleto', boletoId: f.boletoId }), { code: 'communication_invalid' }); assert.equal(f.sent.length, 0);
});

test('falha ou resposta incerta vira needs_review e nunca é repetida pelo worker ou manualmente', async () => {
  for (const sendImpl of [async () => { throw Object.assign(Error('PRIVATE transport'), { name: 'TimeoutError' }); }, async () => ({ accepted: false, messageId: '' })]) {
    const f = await fixture({ sendImpl }), preview = await f.enqueue({ scheduledAt: '2026-12-03T09:00' });
    const result = await f.service.sendAdmin('root', preview.id, { confirm: true }); assert.equal(result.message.status, 'needs_review'); assert.ok(!JSON.stringify(result).includes('PRIVATE'));
    f.advance(20_000); await f.service.runDue(); await assert.rejects(f.service.sendAdmin('root', preview.id, { confirm: true })); assert.equal(f.sent.length, 1);
  }
});

test('transporte que nunca responde tem deadline e permanece incerto mesmo com retorno tardio', async () => {
  let release; const pending = new Promise(resolve => { release = resolve; });
  const f = await fixture({ sendImpl: () => pending, sendTimeoutMs: 10 }), preview = await f.enqueue();
  let guard; const result = await Promise.race([f.service.sendAdmin('root', preview.id, { confirm: true }), new Promise((_, reject) => { guard = setTimeout(() => reject(Error('deadline ausente no disparador')), 200); })]).finally(() => clearTimeout(guard));
  assert.equal(result.message.status, 'needs_review'); release({ accepted: true, messageId: 'FAKE-LATE' }); await new Promise(resolve => setImmediate(resolve));
  assert.equal((await f.repository.getPlatformCommunicationRecord('outbox', preview.id)).status, 'needs_review'); assert.equal(f.sent.length, 1);
});

test('reinício com outbox sending exige conferência e não reenvia', async () => {
  const db = firestore(), f = await fixture({ repository: db.repository }), preview = await f.enqueue({ scheduledAt: '2026-12-03T09:00' });
  await f.repository.updatePlatformCommunicationRecord('outbox', preview.id, current => ({ ...current, status: 'sending', sendOwner: 'old-worker', updatedAt: new Date(f.now()).toISOString() })); f.advance(61_000);
  const restarted = f.make(createFirestoreRepository(db.db)), state = await restarted.stateAdmin('root'); assert.equal(state.queue[0].status, 'needs_review');
  await restarted.runDue(); await assert.rejects(restarted.sendAdmin('root', preview.id, { confirm: true })); assert.equal(f.sent.length, 0);
});

test('agendamento usa horário de São Paulo, rejeita datas normalizadas e só envia ao vencer', async () => {
  const f = await fixture();
  for (const scheduledAt of ['2027-02-30T09:00', '2026-12-03T24:00', '2026-12-03T08:59', '2027-12-03T09:00', 'not-a-date']) await assert.rejects(f.service.previewAdmin('root', { ...f.raw, scheduledAt }), { code: 'communication_invalid' });
  const preview = await f.enqueue({ scheduledAt: '2026-12-03T09:01' }); assert.equal(preview.scheduledAt, '2026-12-03T12:01:00.000Z');
  await f.service.runDue(); assert.equal(f.sent.length, 0); await assert.rejects(f.service.sendAdmin('root', preview.id, { confirm: true }), { code: 'communication_not_due' });
  f.advance(60_000); await f.service.runDue(); assert.equal(f.sent.length, 1); assert.equal((await f.repository.getPlatformCommunicationRecord('outbox', preview.id)).status, 'sent');
});

test('worker respeita a fila, cooldown global e cancelamento de um envio agendado', async () => {
  const f = await fixture(), first = await f.enqueue({ scheduledAt: '2026-12-03T09:00' }), second = await f.enqueue({ scheduledAt: '2026-12-03T09:00' });
  await f.service.runDue(); assert.equal(f.sent.length, 1); await f.service.runDue(); assert.equal(f.sent.length, 1);
  f.advance(10_001); await f.service.runDue(); assert.equal(f.sent.length, 2);
  const third = await f.enqueue({ scheduledAt: '2026-12-03T09:01' }); await f.service.cancelAdmin('root', third.id, { confirm: true }); f.advance(60_000); await f.service.runDue(); assert.equal(f.sent.length, 2);
  assert.equal((await f.repository.getPlatformCommunicationRecord('outbox', first.id)).status, 'sent'); assert.equal((await f.repository.getPlatformCommunicationRecord('outbox', second.id)).status, 'sent');
});

test('agendamento obsoleto vira failed e deixa o próximo envio válido seguir', async () => {
  const f = await fixture(), old = await f.enqueue({ scheduledAt: '2026-12-03T09:00' });
  f.advance(1); await f.crm.saveAdmin('root', 'company', { phone: '5562988888888' });
  const valid = await f.enqueue({ scheduledAt: new Date(f.now()).toISOString() });
  await f.service.runDue(); assert.equal(f.sent.length, 0); assert.equal((await f.repository.getPlatformCommunicationRecord('outbox', old.id)).status, 'failed');
  await f.service.runDue(); assert.equal(f.sent.length, 1); assert.equal((await f.repository.getPlatformCommunicationRecord('outbox', valid.id)).status, 'sent'); assert.equal(f.sent[0].phone, '5562988888888');
});

test('convite da prospecção usa o contato correto e não aceita link/token de outro convite', async () => {
  const f = await fixture(), raw = { prospectId: f.prospect.id, templateId: 'cadastro', registrationInviteId: f.invitation.invitation.id, registrationUrl: f.invitation.registrationUrl };
  const data = await f.service.previewAdmin('root', raw); assert.ok(data.preview.body.includes(f.invitation.registrationUrl)); assert.match(data.preview.recipientMasked, /8888$/);
  for (const registrationUrl of ['https://evil.example/cadastro/#convite=' + 'A'.repeat(43), f.invitation.registrationUrl.replace('piritur.com.br', 'piritur.com.br.evil.example'), f.invitation.registrationUrl.replace('/cadastro/', '/outro/'), f.invitation.registrationUrl.replace('#', '?secret=x#')]) await assert.rejects(f.service.previewAdmin('root', { ...raw, registrationUrl }), { code: 'communication_invalid' });
  f.advance(15 * 86400000); await assert.rejects(f.service.previewAdmin('root', raw)); assert.equal(f.sent.length, 0);
});

test('link de cadastro que expirou depois de entrar na fila não é enviado', async () => {
  const f = await fixture(), raw = { prospectId: f.prospect.id, templateId: 'cadastro', registrationInviteId: f.invitation.invitation.id, registrationUrl: f.invitation.registrationUrl }, { preview } = await f.service.previewAdmin('root', raw);
  await f.service.queueAdmin('root', { previewId: preview.id, confirm: true }); f.advance(15 * 86400000);
  await assert.rejects(f.service.sendAdmin('root', preview.id, { confirm: true })); assert.equal(f.sent.length, 0);
});

test('mudança no CRM após reservar transporte é barrada antes de enviar', async () => {
  const f = await fixture(), preview = await f.enqueue(), original = f.repository.updatePlatformCommunicationRecord.bind(f.repository); let armed = true;
  f.repository.updatePlatformCommunicationRecord = async (kind, id, build, options) => { const value = await original(kind, id, build, options); if (armed && kind === 'outbox' && value.status === 'sending') { armed = false; f.advance(1); await f.crm.saveAdmin('root', 'company', { phone: '5562988888888' }); } return value; };
  const result = await f.service.sendAdmin('root', preview.id, { confirm: true }); assert.equal(result.message.status, 'failed'); assert.equal(f.sent.length, 0);
});

test('revogação do administrador após reservar transporte impede envio', async () => {
  const f = await fixture(), preview = await f.enqueue(), original = f.repository.updatePlatformCommunicationRecord.bind(f.repository); let armed = true;
  f.repository.updatePlatformCommunicationRecord = async (kind, id, build, options) => { const value = await original(kind, id, build, options); if (armed && kind === 'outbox' && value.status === 'sending') { armed = false; await f.repository.putUser('root', { status: 'inactive', platformRole: 'superadmin', memberships: {} }); } return value; };
  const result = await f.service.sendAdmin('root', preview.id, { confirm: true }); assert.equal(result.message.status, 'failed'); assert.equal(f.sent.length, 0);
});

test('confirmação do boleto durante a reserva do disparo impede cobrança por mensagem', async () => {
  const f = await fixture(), preview = await f.enqueue({ templateId: 'boleto', boletoId: f.boletoId }), original = f.repository.updatePlatformCommunicationRecord.bind(f.repository); let armed = true;
  f.repository.updatePlatformCommunicationRecord = async (kind, id, build, options) => { const value = await original(kind, id, build, options); if (armed && kind === 'outbox' && value.status === 'sending') { armed = false; await f.repository.updatePlatformBoleto(f.boletoId, current => ({ ...current, status: 'paid', reconciliation: { at: new Date(f.now()).toISOString(), source: 'callback', statusCode: 8, capturedAmountCents: current.amountCents, paymentConfirmed: true, providerUpdatedAt: '', lastCallbackHash: '', firstPaymentConfirmedAt: new Date(f.now()).toISOString() } })); } return value; };
  const result = await f.service.sendAdmin('root', preview.id, { confirm: true }); assert.equal(result.message.status, 'failed'); assert.equal(f.sent.length, 0);
});

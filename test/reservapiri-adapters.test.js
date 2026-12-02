import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createPayments } from '../src/reservapiri/payments.js';
import { createWhatsApp } from '../src/reservapiri/whatsapp.js';

const qrToDataURL = async value => `data:image/png;base64,${Buffer.from(value).toString('base64')}`;
const cfg = () => ({ itau: { clientId: 'test', clientSecret: 'test', pixKey: 'test', certB64: 'test', keyB64: 'test', expiracao: 900 }, rede: { simulate: false, clientId: 'test', clientSecret: 'test', maxInstallments: 4 } });
const liveEnv = { RESERVAPIRI_PAYMENTS_MODE: 'live' };

test('Agente Zanotto payment mode takes precedence over the legacy environment gate', async () => {
  let bankCalls = 0;
  const itau = { async createCob({ txid }) { bankCalls++; return { txid, pixCopiaECola: '000201TESTESEMVALORBANCARIO' }; } };
  const enabled = createPayments({ mode: 'live' }, { config: cfg(), env: { AGENTE_PAYMENTS_MODE: 'live', RESERVAPIRI_PAYMENTS_MODE: 'demo' }, qrToDataURL, itau });
  assert.equal((await enabled.createPix({ id: 'AGENTE-ENV-TEST', amountCents: 12300 })).provider, 'itau');
  assert.equal(bankCalls, 1);
  const disabled = createPayments({ mode: 'live' }, { config: cfg(), env: { AGENTE_PAYMENTS_MODE: 'demo', RESERVAPIRI_PAYMENTS_MODE: 'live' }, qrToDataURL, itau });
  await assert.rejects(() => disabled.createPix({ id: 'AGENTE-ENV-BLOCKED', amountCents: 12300 }), { code: 'live_payments_disabled' });
  assert.equal(bankCalls, 1, 'The legacy flag must not enable a bank call when the new flag disables live payments');
});

test('demo Pix cannot be paid at a bank and never confirms automatically', async () => {
  const adapter = createPayments({}, { qrToDataURL, itau: { createCob: () => assert.fail('bank called'), getCob: () => assert.fail('bank called') } });
  assert.equal(adapter.mode, 'demo');
  const payment = await adapter.createPix({ id: 'DEMO-1', amountCents: 75000 });
  assert.equal(payment.provider, 'demo');
  assert.match(payment.copyPaste, /^AGENTE ZANOTTO DEMONSTRACAO/);
  assert.ok(!payment.copyPaste.startsWith('000201'));
  assert.equal((await adapter.checkPix(payment)).status, 'pending');
  await assert.rejects(() => adapter.payCard({ card: {} }), { code: 'demo_use_admin_confirmation' });
  assert.equal(adapter.integrations().pix.provider, 'demo');
  assert.equal(adapter.integrations().pix.configured, true);
  assert.equal(adapter.integrations().pix.verified, false);
});

test('live payments fail closed without the server environment gate or with PAYMENT_SIMULATE', async () => {
  for (const env of [{}, { ...liveEnv, PAYMENT_SIMULATE: 'true' }]) {
    const adapter = createPayments({ mode: 'live' }, { config: cfg(), env, qrToDataURL, itau: { createCob: () => assert.fail('bank called') } });
    assert.equal(adapter.mode, 'live');
    await assert.rejects(() => adapter.createPix({ id: 'stay-1', amountCents: 10000 }), { status: 503 });
    assert.equal(adapter.integrations().liveEnabled, false);
  }
});

test('live Pix creation uses a stable valid txid and the Itaú EMV payload', async () => {
  const calls = [];
  const adapter = createPayments({ mode: 'live' }, { config: cfg(), env: liveEnv, qrToDataURL, itau: {
    async createCob(input) { calls.push(input); return { txid: input.txid, pixCopiaECola: '000201-BANK-PAYLOAD' }; },
  } });
  const first = await adapter.createPix({ id: 'stay-1', amountCents: 10000, description: 'Casa Elizabeth' });
  const second = await adapter.createPix({ id: 'stay-1', amountCents: 10000 });
  assert.match(first.txid, /^[A-Za-z0-9]{26,35}$/);
  assert.equal(first.txid, second.txid);
  assert.equal(calls[0].amountCents, 10000);
  assert.equal(first.copyPaste, '000201-BANK-PAYLOAD');
});

test('Pix paid status requires matching bank txid, charge amount and received amount', async () => {
  let result = { txid: 'RPtxid', valor: { original: '100.00' }, status: 'CONCLUIDA', pix: [{ txid: 'RPtxid', valor: '100.00' }] };
  const adapter = createPayments({ mode: 'live' }, { config: cfg(), env: liveEnv, itau: { async getCob() { return result; } } });
  const payment = { provider: 'itau', txid: 'RPtxid', amountCents: 10000, status: 'pending', expiresAt: new Date(Date.now() + 10000).toISOString() };
  assert.equal((await adapter.checkPix(payment)).status, 'paid');
  result = { ...result, txid: 'other-charge' };
  await assert.rejects(() => adapter.checkPix(payment), { code: 'itau_payment_mismatch' });
  result = { ...result, txid: 'RPtxid', valor: { original: '99.99' } };
  await assert.rejects(() => adapter.checkPix(payment), { code: 'itau_payment_mismatch' });
  result = { ...result, valor: { original: '100.00' }, pix: [{ txid: 'RPtxid', valor: '50.00' }] };
  await assert.rejects(() => adapter.checkPix(payment), { code: 'itau_receipt_mismatch' });
  result = { ...result, pix: [] };
  await assert.rejects(() => adapter.checkPix(payment), { code: 'itau_receipt_mismatch' });
});

const cardInput = { id: 'stay-1', amountCents: 10000, installments: 2, card: { number: '5448280000000007', holderName: 'TESTE', expirationMonth: 12, expirationYear: 2040, securityCode: '123' } };
test('card capture follows authorization and only returns safe transaction metadata', async () => {
  const calls = [];
  const adapter = createPayments({ mode: 'live' }, { config: cfg(), env: liveEnv, rede: {
    async authorize(input) { calls.push({ kind: 'authorize', input }); return { ok: true, tid: 'TID-1' }; },
    async capture(input) { calls.push({ kind: 'capture', input }); return { returnCode: '00' }; },
    async refund() { assert.fail('unexpected refund'); },
  } });
  const result = await adapter.payCard(cardInput);
  assert.deepEqual(calls.map(x => x.kind), ['authorize', 'capture']);
  assert.equal(result.status, 'paid');
  assert.equal(result.tid, 'TID-1');
  assert.ok(!JSON.stringify(result).includes(cardInput.card.number));
  assert.ok(!('card' in result));
});

test('failed card capture cancels authorization and reports reconciliation when cancellation fails', async () => {
  let failRefund = false, refunds = 0;
  const adapter = createPayments({ mode: 'live' }, { config: cfg(), env: liveEnv, rede: {
    async authorize() { return { ok: true, tid: 'TID-1' }; },
    async capture() { throw new Error('private processor response'); },
    async refund() { refunds++; if (failRefund) throw new Error('private bank failure'); },
  } });
  await assert.rejects(() => adapter.payCard(cardInput), { code: 'card_capture_canceled', paymentReference: 'TID-1' });
  failRefund = true;
  await assert.rejects(() => adapter.payCard(cardInput), { code: 'card_reconciliation_required', paymentReference: 'TID-1' });
  assert.equal(refunds, 2);
});

test('3DS cancellation preserves transaction reference and blocks retry if refund is uncertain', async () => {
  let failRefund = false, captured = false;
  const adapter = createPayments({ mode: 'live' }, { config: cfg(), env: liveEnv, rede: {
    async authorize() { return { needs3DS: true, tid: 'TID-3DS' }; },
    async capture() { captured = true; },
    async refund() { if (failRefund) throw new Error('private processor failure'); },
  } });
  await assert.rejects(() => adapter.payCard(cardInput), { code: 'card_requires_3ds', paymentReference: 'TID-3DS', paymentCanceled: true });
  failRefund = true;
  await assert.rejects(() => adapter.payCard(cardInput), error => error.code === 'card_reconciliation_required' && error.paymentReference === 'TID-3DS' && error.paymentCanceled !== true);
  assert.equal(captured, false);
});

const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
async function fixture(t) {
  const authDir = await mkdtemp(path.join(os.tmpdir(), 'reservapiri-adapter-'));
  const sockets = [], inbound = [], sent = [], presence = [], timers = new Map();
  let time = 1000, nextTimer = 0, saves = 0;
  const adapter = createWhatsApp({ authDir, env: { AGENTE_STORE: 'json' }, onMessage: async input => inbound.push(input) }, {
    now: () => time,
    timers: { setTimeout(fn) { const id = ++nextTimer; timers.set(id, fn); return id; }, clearTimeout(id) { timers.delete(id); } },
    qrToDataURL,
    async loadSdk() {
      return { logger: {}, baileys: {
        async useMultiFileAuthState() { return { state: { creds: {}, keys: {} }, async saveCreds() { saves++; } }; },
        async fetchLatestWaWebVersion() { return { version: [2, 3000, 12345678] }; },
        Browsers: { ubuntu: () => ['Ubuntu', 'Chrome', 'test'] },
        makeCacheableSignalKeyStore: value => value,
        DisconnectReason: { loggedOut: 401, connectionReplaced: 440, restartRequired: 515 },
        default(options) {
          const socket = { options, ev: new EventEmitter(), user: { id: '5562999999999:1@s.whatsapp.net' }, async logout() {}, end() {}, async sendMessage(jid, body) { sent.push({ jid, body }); return { key: { id: `sent-${sent.length}` } }; }, async sendPresenceUpdate(status, jid) { presence.push({ status, jid }); } };
          sockets.push(socket); return socket;
        },
      } };
    },
  });
  t.after(async () => { await adapter.close(); await rm(authDir, { recursive: true, force: true }); });
  return { adapter, sockets, inbound, sent, presence, timers, get saves() { return saves; }, advance(ms) { time += ms; } };
}

test('WhatsApp does not connect on read and concurrent connect calls use one socket', async t => {
  const f = await fixture(t);
  assert.equal(f.adapter.getStatus().status, 'disconnected');
  assert.equal(f.sockets.length, 0);
  await Promise.all([f.adapter.connect(), f.adapter.connect(), f.adapter.connect()]);
  assert.equal(f.sockets.length, 1);
  const socket = f.sockets[0];
  socket.ev.emit('connection.update', { qr: 'private-qr' }); await flush();
  assert.equal(f.adapter.getStatus().status, 'qr');
  f.advance(61000);
  assert.equal(f.adapter.getStatus().qrDataUrl, null);
  socket.ev.emit('connection.update', { connection: 'open' }); await flush();
  assert.equal(f.adapter.getStatus().phone, '5562999999999');
  socket.ev.emit('creds.update', {}); await flush();
  assert.equal(f.saves, 1);
  assert.equal(socket.options.syncFullHistory, false);
});

test('WhatsApp handles only new individual inbound text and deduplicates IDs', async t => {
  const f = await fixture(t); await f.adapter.connect();
  const socket = f.sockets[0];
  socket.ev.emit('connection.update', { connection: 'open' });
  const msg = (id, jid = '5562999999999@s.whatsapp.net', extra = {}) => ({ key: { id, remoteJid: jid, ...extra }, message: { conversation: 'Olá' }, pushName: 'Maria' });
  socket.ev.emit('messages.upsert', { type: 'append', messages: [msg('history')] });
  socket.ev.emit('messages.upsert', { type: 'notify', messages: [msg('ok'), msg('ok'), msg('group', '123@g.us'), msg('status', 'status@broadcast'), msg('self', undefined, { fromMe: true }), msg('lid', '123456789@lid'), { ...msg('protocol'), message: { protocolMessage: { type: 0 } } }] });
  await flush();
  assert.deepEqual(f.inbound.map(x => x.id), ['ok', 'lid']);
  assert.equal(f.inbound[0].phone, '5562999999999');
  assert.equal(f.inbound[1].phone, null);
  await f.adapter.send('5562999999999@s.whatsapp.net', { text: 'Bem-vinda' });
  assert.equal(f.sent.length, 1);
  await assert.rejects(() => f.adapter.send('123@g.us', { text: 'no' }), { code: 'invalid_whatsapp_recipient' });
});

test('disconnect cancels automatic reconnect and ignores stale socket messages', async t => {
  const f = await fixture(t); await f.adapter.connect();
  const socket = f.sockets[0];
  socket.ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 408 } } } });
  await flush();
  assert.equal(f.adapter.getStatus().status, 'connecting');
  assert.equal(f.timers.size, 1);
  await f.adapter.disconnect();
  assert.equal(f.timers.size, 0);
  socket.ev.emit('connection.update', { connection: 'open' });
  socket.ev.emit('messages.upsert', { type: 'notify', messages: [{ key: { id: 'stale', remoteJid: '5562999999999@s.whatsapp.net' }, message: { conversation: 'stale' } }] });
  await flush();
  assert.equal(f.adapter.getStatus().status, 'disconnected');
  assert.equal(f.inbound.length, 0);
});

test('WhatsApp typing presence is explicit, personal and never connects an offline session', async t => {
  const f = await fixture(t);
  const jid = '5562999999999@s.whatsapp.net';
  assert.equal(await f.adapter.setTyping(jid), false);
  assert.equal(f.sockets.length, 0);
  assert.equal(f.presence.length, 0);
  await f.adapter.connect();
  assert.equal(await f.adapter.setTyping(jid), false);
  const socket = f.sockets[0];
  socket.ev.emit('connection.update', { connection: 'open' });
  await flush();
  assert.equal(await f.adapter.setTyping(jid), true);
  assert.equal(await f.adapter.setTyping(jid, false), true);
  assert.deepEqual(f.presence, [{ status: 'available', jid: undefined }, { status: 'composing', jid }, { status: 'paused', jid }]);
  for (const invalid of ['123@g.us', 'status@broadcast', '123@newsletter', '', undefined]) assert.equal(await f.adapter.setTyping(invalid), false);
  assert.equal(await f.adapter.setTyping(jid, 'false'), false);
  assert.equal(f.presence.length, 3);
  socket.sendPresenceUpdate = async () => { throw new Error('network offline'); };
  assert.equal(await f.adapter.setTyping(jid), false);
  await f.adapter.close();
  assert.equal(await f.adapter.setTyping(jid), false);
});

test('WhatsApp resolves trusted PN identity from direct JID, remoteJidAlt and local LID mapping only', async t => {
  const f = await fixture(t);
  await f.adapter.connect();
  const socket = f.sockets[0];
  socket.ev.emit('connection.update', { connection: 'open' });
  const lookups = [];
  socket.signalRepository = { lidMapping: { async getPNForLID(lid) {
    lookups.push(lid);
    if (lid === '321@lid') return '556282253764:0@s.whatsapp.net';
    if (lid === '987@lid') throw new Error('Local mapping unavailable');
    return null;
  } } };
  const message = (id, remoteJid, remoteJidAlt) => ({ key: { id, remoteJid, ...(remoteJidAlt ? { remoteJidAlt } : {}) },
    pushName: 'NagaSistemas +55 62 8225-3764', message: { conversation: 'Meu telefone é +55 62 8225-3764' } });
  socket.ev.emit('messages.upsert', { type: 'notify', messages: [
    message('pn', '556282253764:4@s.whatsapp.net', '5511999999999@s.whatsapp.net'),
    message('lid-alt', '123:2@lid', '5562982253764:8@s.whatsapp.net'),
    message('lid-known', '321@lid'),
    message('lid-unknown', '556282253764@lid'),
    message('lid-invalid-alt', '654@lid', '556282253764@g.us'),
    message('lid-mapping-error', '987@lid'),
    message('group-alt', '123@g.us', '556282253764@s.whatsapp.net'),
  ] });
  await flush();
  const received = Object.fromEntries(f.inbound.map(item => [item.id, item]));
  assert.equal(received.pn.phone, '556282253764');
  assert.equal(received['lid-alt'].phone, '5562982253764');
  assert.equal(received['lid-alt'].jid, '123:2@lid', 'Identity normalization must preserve the actual recipient JID');
  assert.equal(received['lid-known'].phone, '556282253764');
  assert.equal(received['lid-unknown'].phone, null, 'A phone-looking LID, display name or message text cannot establish identity');
  assert.equal(received['lid-invalid-alt'].phone, null);
  assert.equal(received['lid-mapping-error'].phone, null);
  assert.equal(received['group-alt'], undefined);
  assert.deepEqual(lookups.sort(), ['321@lid', '556282253764@lid', '654@lid', '987@lid'].sort());
  await f.adapter.send(received['lid-alt'].jid, { text: 'Resposta de teste local' });
  await f.adapter.setTyping(received['lid-alt'].jid, true);
  assert.equal(f.sent.at(-1).jid, '123:2@lid');
  assert.equal(f.presence.at(-1).jid, '123:2@lid');
});

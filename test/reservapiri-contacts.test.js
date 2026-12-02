import test from 'node:test';
import assert from 'node:assert/strict';
import { createContactPolicy } from '../src/reservapiri/contacts.js';
import { createEngine } from '../src/reservapiri/engine.js';
import { defaultSettings } from '../src/reservapiri/store.js';

const allowed = '556282253764';
const jid = `${allowed}@s.whatsapp.net`;

test('contato autorizado considera apenas o mesmo celular brasileiro com ou sem nono dígito', () => {
  const policy = createContactPolicy(['+55 62 8225-3764']);
  assert.deepEqual(policy.allowedPhones, [allowed]);
  for (const sender of [jid, '5562982253764@s.whatsapp.net', '5562982253764:8@s.whatsapp.net']) assert.equal(policy.allows({ jid: sender }), true);
  for (const sender of ['556282253765@s.whatsapp.net', '556182253764@s.whatsapp.net', '6282253764@s.whatsapp.net', '9999999999@s.whatsapp.net']) assert.equal(policy.allows({ jid: sender }), false);
});

test('nome salvo e texto não autorizam terceiros; LID precisa de identidade telefônica confiável', () => {
  const policy = createContactPolicy([allowed]);
  assert.equal(policy.allows({ jid: '5511999990000@s.whatsapp.net', phone: allowed, name: 'Naga Sistemas', text: `Sou ${allowed}` }), false);
  assert.equal(policy.allows({ jid: `${allowed}@lid` }), false);
  assert.equal(policy.allows({ jid: '123456789012345@lid', phone: allowed }), true);
  assert.equal(policy.allows({ jid: '123456789012345@lid', phone: '5562982253764' }), true);
  assert.equal(policy.allows({ jid: '123456789012345@lid', phone: '5511999990000' }), false);
  for (const sender of ['123456@g.us', 'status@broadcast', null]) assert.equal(policy.allows({ jid: sender, phone: allowed }), false);
  assert.throws(() => createContactPolicy(['Naga Sistemas']), /telefone inválido/);
});

function fixture() {
  const calls = { saved: 0, models: 0, sent: [], presence: [] };
  const data = { settings: { ...defaultSettings(), deepseekApiKey: 'local-unit-test-key' }, conversations: [], bookings: [], messageIds: [] };
  const engine = createEngine({ allowedPhones: [allowed], store: { data, save() { calls.saved++; } },
    publicUrl: 'http://localhost:8091', payments: { mode: 'demo', integrations: () => ({ mode: 'demo' }) },
    pricing: { async getQuote() { assert.fail('No tariff requests in contact tests'); } },
    whatsapp: { getStatus: () => ({ status: 'connected' }), async setTyping(to, active) { calls.presence.push({ to, active }); return true; }, async send(to, message) { calls.sent.push({ to, message }); } },
    deepseek: async () => { calls.models++; return 'Posso ajudar com a Casa Elizabeth. 😊'; }, typingDelay: async () => {} });
  return { engine, data, calls };
}

test('outras conversas são descartadas antes de salvar, digitar, chamar IA ou enviar mensagem', async () => {
  const f = fixture();
  const savedBefore = f.calls.saved;
  for (const sender of [
    { jid: '5511999990000@s.whatsapp.net', name: 'Naga Sistemas' },
    { jid: '987654321098765@lid', phone: null, name: 'Naga Sistemas' },
    { jid: '123456@g.us', phone: allowed }
  ]) {
    const result = await f.engine.receive({ source: 'whatsapp', id: `blocked-${sender.jid}`, ...sender, text: 'Preciso de uma reserva.' });
    assert.equal(result.ignored, true);
    assert.equal(result.reason, 'contact_not_allowed');
  }
  assert.equal(f.data.conversations.length, 0);
  assert.equal(f.data.messageIds.length, 0);
  assert.equal(f.calls.saved, savedBefore);
  assert.equal(f.calls.models, 0);
  assert.equal(f.calls.sent.length, 0);
  assert.equal(f.calls.presence.length, 0);
});

test('Naga Sistemas recebe resposta no JID real e o mesmo controle permite pausar e reativar', async () => {
  const f = fixture();
  const sender = { source: 'whatsapp', jid: '123456789012345@lid', phone: '5562982253764', name: 'Naga Sistemas', text: 'Tenho uma dúvida sobre a casa.' };
  const first = await f.engine.receive({ ...sender, id: 'allowed-1' });
  assert.equal(first.ignored, undefined);
  assert.equal(f.calls.models, 1);
  assert.equal(f.calls.sent[0].to, sender.jid);
  assert.equal(first.conversation.senderPhone, sender.phone);
  assert.equal(first.conversation.guest.phone, sender.phone);
  assert.deepEqual(f.engine.state().settings.allowedPhones, [allowed]);
  f.engine.settings({ enabled: false });
  const second = await f.engine.receive({ ...sender, id: 'allowed-paused' });
  assert.equal(second.paused, true);
  assert.equal(f.calls.models, 1);
  assert.equal(f.calls.sent.length, 1);
  f.engine.settings({ enabled: true, allowedPhones: [] });
  await f.engine.receive({ ...sender, id: 'allowed-resumed' });
  assert.equal(f.calls.models, 2);
  assert.equal(f.calls.sent.length, 2);
  assert.deepEqual(f.engine.state().settings.allowedPhones, [allowed], 'AI settings cannot remove the contact restriction');
});

test('pausar durante a digitação impede envio pendente sem encerrar a sessão', async () => {
  const f = fixture();
  const engine = createEngine({ allowedPhones: [allowed], store: { data: f.data, save() {} }, publicUrl: 'http://localhost:8091',
    payments: { mode: 'demo', integrations: () => ({ mode: 'demo' }) }, pricing: {},
    whatsapp: { getStatus: () => ({ status: 'connected' }), setTyping: async () => true, send: async () => assert.fail('Paused reply must not be sent') },
    deepseek: async () => 'Resposta que estava sendo preparada.', typingDelay: async () => { f.data.settings.enabled = false; } });
  await engine.receive({ source: 'whatsapp', jid, text: 'Tenho uma dúvida.' });
  assert.equal(engine.state().whatsapp.status, 'connected');
  assert.equal(f.data.conversations.at(-1).messages.at(-1).delivery, 'paused');
});

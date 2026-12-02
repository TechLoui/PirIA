import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/reservapiri/engine.js';
import { defaultSettings } from '../src/reservapiri/store.js';

const jid = '5511912345678@s.whatsapp.net';

function fixture({ reply = 'Olá! Como posso ajudar? 😊', modelError = false, presenceError = false, enabled = true, human = false, sendPhotos = false } = {}) {
  const events = [];
  let typing = false, modelCalls = 0;
  const data = { settings: { ...defaultSettings(), allowedPhones: [], enabled, deepseekApiKey: 'local-unit-test-key' }, conversations: [], bookings: [], messageIds: [] };
  if (human) data.conversations.push({ id: 'human-conversation', source: 'whatsapp', jid, status: 'human', name: 'Pessoa', messages: [], guest: {}, draft: {} });
  const engine = createEngine({ store: { data, save() {} }, publicUrl: 'http://localhost:8091',
    payments: { mode: 'demo', integrations: () => ({ mode: 'demo' }) },
    pricing: { async getQuote() { assert.fail('Typing tests must not query public tariffs'); }, close() {} },
    whatsapp: {
      getStatus: () => ({ status: 'connected' }),
      async setTyping(recipient, active) {
        events.push({ kind: 'presence', jid: recipient, active });
        if (presenceError) throw new Error('Presence unavailable');
        typing = active;
        return true;
      },
      async send(recipient, message) { events.push({ kind: 'send', jid: recipient, message, typing }); },
    },
    async deepseek({ execute }) {
      modelCalls++;
      events.push({ kind: 'model', typing });
      if (modelError) throw new Error('private-model-internal-response');
      if (sendPhotos) { await execute('photos', {}); return ''; }
      return reply;
    },
    async typingDelay(ms) { events.push({ kind: 'delay', ms, typing }); },
  });
  return { engine, data, events, get typing() { return typing; }, get modelCalls() { return modelCalls; } };
}

test('WhatsApp começa a digitar antes do modelo, mantém presença em cada bolha e limpa no final', async () => {
  const first = 'A Casa Elizabeth recebe seu grupo com conforto e privacidade. '.repeat(4).trim();
  const second = 'Se quiser conhecer melhor a casa, posso mostrar algumas fotos. '.repeat(5).trim();
  const f = fixture({ reply: `${first}\n\n${second}` });
  try {
    const result = await f.engine.receive({ source: 'whatsapp', jid, text: 'Quero conhecer a casa' });
    assert.equal(f.modelCalls, 1);
    const modelIndex = f.events.findIndex(event => event.kind === 'model');
    assert.ok(modelIndex > 0);
    assert.equal(f.events[0].kind, 'presence');
    assert.equal(f.events[0].active, true);
    assert.equal(f.events[modelIndex].typing, true);
    const sent = f.events.filter(event => event.kind === 'send');
    assert.equal(sent.length, 2, 'Separate paragraphs should be sent as readable WhatsApp bubbles');
    assert.deepEqual(sent.map(event => event.message.text), [first, second]);
    assert.ok(sent.every(event => event.jid === jid && event.typing === true));
    const delays = f.events.filter(event => event.kind === 'delay');
    assert.equal(delays.length, sent.length);
    assert.ok(delays.every(event => event.ms >= 3000 && event.ms <= 5000 && event.typing === true));
    for (let index = 0; index < f.events.length; index++) {
      if (f.events[index].kind === 'send') assert.equal(f.events[index - 1].kind, 'delay');
    }
    assert.equal(f.events.at(-1).kind, 'presence');
    assert.equal(f.events.at(-1).active, false);
    assert.equal(f.typing, false);
    assert.ok(result.conversation.messages.filter(message => message.role === 'assistant').every(message => message.delivery === 'sent'));
  } finally { await f.engine.close(); }
});

test('erro no modelo ou na presença não impede resposta nem deixa presença de digitação ativa', async () => {
  for (const options of [{ modelError: true }, { presenceError: true }, { modelError: true, presenceError: true }]) {
    const f = fixture(options);
    try {
      const result = await f.engine.receive({ source: 'whatsapp', jid, text: 'Tenho uma dúvida sobre a casa' });
      assert.equal(f.modelCalls, 1);
      const sent = f.events.filter(event => event.kind === 'send');
      assert.equal(sent.length, 1, 'Presence failures must not suppress the actual reply');
      assert.ok(sent[0].message.text.length > 0);
      assert.ok(!sent[0].message.text.includes('private-model-internal-response'));
      assert.equal(result.conversation.messages.at(-1).delivery, 'sent');
      assert.equal(f.events.at(-1).kind, 'presence');
      assert.equal(f.events.at(-1).active, false, 'Cleanup must be attempted even when presence updates reject');
      assert.equal(f.typing, false);
      const delays = f.events.filter(event => event.kind === 'delay');
      assert.equal(delays.length, sent.length, 'Each reply must wait even when presence updates fail');
      assert.ok(delays.every(event => event.ms >= 3000 && event.ms <= 5000));
    } finally { await f.engine.close(); }
  }
});

test('pausa global, atendimento humano e simulador não enviam presença ao WhatsApp', async () => {
  for (const options of [{ enabled: false }, { human: true }, { source: 'simulator' }]) {
    const f = fixture(options);
    try {
      const result = await f.engine.receive({ source: options.source || 'whatsapp', jid: options.source ? undefined : jid, text: 'Tenho uma dúvida sobre a casa' });
      assert.equal(f.events.filter(event => event.kind === 'presence').length, 0);
      assert.equal(f.events.filter(event => event.kind === 'send').length, 0);
      assert.equal(f.events.filter(event => event.kind === 'delay').length, 0);
      assert.equal(f.typing, false);
      assert.equal(f.modelCalls, options.source === 'simulator' ? 1 : 0);
      if (!options.source) assert.equal(result.paused, true);
      else assert.ok(result.conversation.messages.some(message => message.role === 'assistant'));
    } finally { await f.engine.close(); }
  }
});

test('cada foto recebe sua própria pausa de 3 a 5 segundos antes do envio', async () => {
  const f = fixture({ sendPhotos: true });
  try {
    await f.engine.receive({ source: 'whatsapp', propertyId: 'casa-elizabeth', jid, text: 'Pode enviar fotos da casa?' });
    const sent = f.events.filter(event => event.kind === 'send');
    const delays = f.events.filter(event => event.kind === 'delay');
    assert.equal(sent.length, 3);
    assert.equal(delays.length, sent.length, 'A group of photos must not bypass the delay after its first photo');
    assert.ok(sent.every(event => event.message.imageUrl?.startsWith('https://') && event.typing === true));
    assert.ok(delays.every(event => event.ms >= 3000 && event.ms <= 5000));
    for (let index = 0; index < f.events.length; index++) if (f.events[index].kind === 'send') assert.equal(f.events[index - 1].kind, 'delay');
    assert.equal(f.events.at(-1).kind, 'presence');
    assert.equal(f.events.at(-1).active, false);
    assert.equal(f.typing, false);
  } finally { await f.engine.close(); }
});

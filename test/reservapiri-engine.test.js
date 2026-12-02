import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/reservapiri/engine.js';
import { defaultSettings } from '../src/reservapiri/store.js';
import { catalog, quoteStay, todayInSaoPaulo } from '../src/reservapiri/catalog.js';
import { createPms } from '../src/reservapiri/pms.js';
import { runDeepSeek } from '../src/reservapiri/deepseek.js';

const today = Date.parse(`${todayInSaoPaulo()}T00:00:00Z`);
const day = offset => new Date(today + offset * 86400000).toISOString().slice(0, 10);
const dates = { arrival: day(7), departure: day(9), adults: 2, kids: 0 };
const exampleGuest = { name: 'Pessoa Exemplo', email: 'pessoa@example.test', phone: '11912345678' };

function fixture({ mode = 'demo', deepseek, pricing, priceSource = 'demo' } = {}) {
  const data = { settings: { ...defaultSettings(), allowedPhones: [], priceSource }, conversations: [], bookings: [], messageIds: [] };
  const calls = { saved: 0, pix: [], checked: [], cards: [], pms: [], sent: [], failedSends: 0 };
  const store = { data, save() { calls.saved++; } };
  const whatsapp = {
    getStatus() { return { status: 'connected', phone: '5511912345678' }; },
    async send(jid, message) {
      if (calls.failedSends > 0) { calls.failedSends--; throw new Error('Offline test'); }
      calls.sent.push({ jid, message });
    }
  };
  const payments = {
    mode,
    integrations() { return { mode, liveEnabled: mode === 'live' }; },
    async createPix(args) {
      calls.pix.push(args);
      return { provider: mode, txid: `DEMO-${args.id}`, copyPaste: 'DEMONSTRACAO SEM VALOR BANCARIO', qrDataUrl: 'data:image/png;base64,REVNTw==', amountCents: args.amountCents, status: 'pending', expiresAt: new Date(Date.now() + 600000).toISOString() };
    },
    async checkPix(payment) { calls.checked.push(payment); return { ...payment }; },
    async payCard(args) { calls.cards.push(args); return { provider: 'rede', status: 'paid', amountCents: args.amountCents }; }
  };
  const pms = {
    integration: { status: 'pending' },
    async createReservation(booking) {
      assert.equal(booking.payment.status, 'paid');
      calls.pms.push(booking.id);
      return { status: mode === 'demo' ? 'simulated' : 'confirmed', bookingId: `DEMO-${booking.id}` };
    }
  };
  if (deepseek) data.settings.deepseekApiKey = 'key-unit-test-only';
  const blockedPricing = { async getQuote() { throw new Error('Unexpected live pricing call in unit test'); } };
  const engine = createEngine({ store, payments, simulatorPayments: mode === 'demo' ? payments : undefined, whatsapp, pms, pricing: pricing || blockedPricing, publicUrl: 'http://localhost:8080', typingDelay: async () => {}, deepseek: deepseek || (async () => { throw new Error('Unexpected model call'); }) });
  return { engine, data, calls, payments };
}

async function makeBooking(f, { method = 'pix', source = f.payments.mode === 'live' ? 'whatsapp' : 'simulator' } = {}) {
  let conversationId;
  let result;
  for (const text of [
    `${dates.arrival} a ${dates.departure}, 2 adultos e 0 crianças`,
    'Meu nome é Pessoa Exemplo',
    method === 'pix' ? 'Pix' : 'Cartão de crédito',
    'pessoa@example.test, (11) 91234-5678'
  ]) {
    result = await f.engine.receive({ text, source, conversationId, propertyId: 'casa-elizabeth', jid: source === 'whatsapp' ? '5511912345678@s.whatsapp.net' : undefined, name: 'Pessoa Exemplo' });
    conversationId = result.conversation.id;
  }
  assert.ok(result.booking, 'Conversação deve criar um checkout');
  f.engine.updateGuest(result.booking.token, exampleGuest);
  return f.engine.get(result.booking.token);
}

test('roteiro completo cria cotação, checkout e Pix demo sem criar reserva antes do pagamento', async () => {
  const f = fixture();
  const b = await makeBooking(f);
  assert.equal(b.quote.totalCents, catalog.rooms[0].nightlyCents * 2);
  assert.equal(b.status, 'awaiting_payment');
  assert.equal(b.payment.status, 'pending');
  assert.equal(b.artax.status, 'not_sent');
  assert.equal(f.calls.pms.length, 0);
  assert.equal(f.calls.pix.length, 1);
  assert.equal(f.calls.pix[0].amountCents, b.quote.totalCents);
  assert.match(b.checkoutUrl, new RegExp(`/agente/checkout/${b.token}$`));
  assert.ok(b.token.length >= 40);
  const conversation = f.data.conversations[0];
  assert.ok(conversation.messages.some(m => m.qrDataUrl));
  assert.ok(conversation.messages.some(m => /SEM VALOR BANCARIO/.test(m.content)));
  const pending = await f.engine.status(b.token);
  assert.equal(pending.payment.status, 'pending');
  assert.equal(f.calls.pms.length, 0);
});

test('pausa global registra mensagem sem responder nem executar DeepSeek', async () => {
  let modelCalls = 0;
  const f = fixture({ deepseek: async () => { modelCalls++; return 'Resposta'; } });
  f.engine.settings({ enabled: false });
  const result = await f.engine.receive({ source: 'whatsapp', id: 'pause-id', jid: '5511912345678@s.whatsapp.net', text: 'Olá' });
  assert.equal(result.paused, true);
  assert.equal(modelCalls, 0);
  assert.equal(result.conversation.messages.length, 1);
  assert.equal(f.calls.sent.length, 0);
});

test('deduplica mensagens concorrentes de uma mesma conversa', async () => {
  let modelCalls = 0;
  const f = fixture({ deepseek: async () => { modelCalls++; return 'Resposta de teste'; } });
  const incoming = { source: 'whatsapp', id: 'duplicate-123', jid: '5511912345678@s.whatsapp.net', text: 'Gostaria de informações sobre a casa.' };
  await Promise.all([f.engine.receive(incoming), f.engine.receive(incoming), f.engine.receive(incoming)]);
  assert.equal(modelCalls, 1);
  assert.equal(f.data.conversations.length, 1);
  assert.equal(f.data.conversations[0].messages.length, 2);
  assert.equal(f.calls.sent.length, 1);
});

test('confirmação demo concorrente é idempotente no PMS e na notificação', async () => {
  const f = fixture();
  const b = await makeBooking(f);
  const results = await Promise.all([f.engine.confirmDemo(b.id), f.engine.confirmDemo(b.id), f.engine.confirmDemo(b.id)]);
  for (const result of results) {
    assert.equal(result.status, 'demo_confirmed');
    assert.equal(result.payment.status, 'paid');
    assert.equal(result.payment.simulated, true);
  }
  assert.deepEqual(f.calls.pms, [b.id]);
  assert.equal(f.data.conversations[0].messages.filter(m => m.notification).length, 1);
});

test('falha de notificação permite retry sem duplicar reserva, mesmo com IA pausada', async () => {
  const f = fixture();
  const b = await makeBooking(f, { source: 'whatsapp' });
  f.engine.settings({ enabled: false });
  f.calls.failedSends = 1;
  const failed = await f.engine.confirmDemo(b.id);
  assert.equal(failed.notification.status, 'failed');
  assert.equal(failed.notification.attempts, 1);
  const retried = await f.engine.retryNotification(b.id);
  assert.equal(retried.notification.status, 'sent');
  assert.equal(retried.notification.attempts, 2);
  await f.engine.retryNotification(b.id);
  assert.deepEqual(f.calls.pms, [b.id]);
  assert.equal(f.data.conversations[0].messages.filter(m => m.notification).length, 1);
});

test('token inválido não dá acesso à reserva e hóspede não altera total', async () => {
  const f = fixture();
  const b = await makeBooking(f);
  assert.throws(() => f.engine.get('token-inexistente'), { status: 404 });
  const updated = f.engine.updateGuest(b.token, { ...exampleGuest, totalCents: 1, quote: { totalCents: 1 }, status: 'paid' });
  assert.equal(updated.quote.totalCents, b.quote.totalCents);
  assert.equal(updated.payment.status, 'pending');
});

test('dados do hóspede ficam bloqueados depois de pagamento', async () => {
  const f = fixture();
  const b = await makeBooking(f);
  await f.engine.confirmDemo(b.id);
  assert.throws(() => f.engine.updateGuest(b.token, { name: 'Outra Pessoa' }), { status: 409 });
});

test('configurações nunca retornam a chave DeepSeek', () => {
  const f = fixture();
  const secret = 'secret-unit-test-key';
  const result = f.engine.settings({ deepseekApiKey: secret });
  assert.equal(result.settings.deepseekConfigured, true);
  assert.equal(result.settings.deepseekApiKey, undefined);
  assert.ok(!JSON.stringify(result).includes(secret));
  assert.ok(!JSON.stringify(f.engine.state()).includes(secret));
  f.engine.settings({ deepseekApiKey: '' });
  assert.equal(f.data.settings.deepseekApiKey, secret);
});

test('modo live não cobra tarifa demo e não aceita confirmação administrativa simulada', async () => {
  const f = fixture({ mode: 'live' });
  const b = await makeBooking(f, { method: 'card' });
  assert.equal(b.mode, 'live');
  await assert.rejects(f.engine.pix(b.token), { status: 409 });
  await assert.rejects(f.engine.card(b.token, {}), { status: 409 });
  await assert.rejects(f.engine.confirmDemo(b.id), { status: 409 });
  assert.equal(f.calls.cards.length, 0);
  assert.equal(f.calls.pix.length, 0);
});

test('checkout demo não aceita dados de cartão nem chama adquirente', async () => {
  const f = fixture();
  const b = await makeBooking(f, { method: 'card' });
  await assert.rejects(f.engine.card(b.token, { card: { securityCode: 'xyz' } }), { status: 409 });
  assert.equal(f.calls.cards.length, 0);
});

test('número sensível não é salvo nem enviado ao modelo', async () => {
  let modelCalls = 0;
  const f = fixture({ deepseek: async () => { modelCalls++; return ''; } });
  const secretNumber = '1111 2222 3333 4444';
  const result = await f.engine.receive({ source: 'simulator', text: `Meu cartão: ${secretNumber}` });
  assert.equal(modelCalls, 0);
  assert.ok(!JSON.stringify(result.conversation).includes(secretNumber));
  assert.match(result.conversation.messages[0].content, /removidos/);
});

test('CVV explicitamente identificado não é salvo nem enviado ao modelo', async () => {
  let modelCalls = 0;
  const f = fixture({ deepseek: async () => { modelCalls++; return ''; } });
  const result = await f.engine.receive({ source: 'simulator', text: 'Meu CVV é 987' });
  assert.equal(modelCalls, 0);
  const storedContent = {
    messages: result.conversation.messages.map(message => message.content),
    guest: result.conversation.guest,
    draft: result.conversation.draft,
    lastError: result.conversation.lastError,
  };
  assert.ok(!JSON.stringify(storedContent).includes('987'));
  assert.match(result.conversation.messages[0].content, /removidos/);
});

test('telefone internacional brasileiro é coletado sem ser confundido com cartão', async () => {
  const f = fixture();
  let r = await f.engine.receive({ source: 'simulator', propertyId: 'casa-elizabeth', text: `${dates.arrival} a ${dates.departure}, 2 adultos` });
  const conversationId = r.conversation.id;
  for (const text of ['Meu nome é Pessoa Exemplo', 'Pix', 'pessoa@example.test', '+55 (11) 91234-5678']) {
    r = await f.engine.receive({ source: 'simulator', conversationId, text });
  }
  assert.ok(r.booking, 'Telefone com DDI deve concluir o checkout');
  assert.equal(r.booking.guest.phone, '5511912345678');
});

test('agradecimento após pagamento não cria nova reserva nem novo Pix', async () => {
  const f = fixture();
  const b = await makeBooking(f);
  await f.engine.confirmDemo(b.id);
  const conversationId = f.data.conversations[0].id;
  await f.engine.receive({ source: 'simulator', conversationId, text: 'Obrigado!' });
  assert.equal(f.data.bookings.length, 1);
  assert.equal(f.calls.pix.length, 1);
});

test('cartão mantém valor e referência do servidor apesar de campos extras do cliente', async () => {
  const f = fixture({ mode: 'live', priceSource: 'artax', pricing: {
    async getQuote(stay) { return { ...quoteStay(stay), source: 'artax', sourceType: 'api', quotedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 300000).toISOString() }; }
  } });
  const b = await makeBooking(f, { method: 'card' });
  await f.engine.card(b.token, { amountCents: 1, id: 'client-reference', installments: 1, card: {} });
  assert.equal(f.calls.cards.length, 1);
  assert.equal(f.calls.cards[0].amountCents, b.quote.totalCents);
  assert.equal(f.calls.cards[0].id, b.id);
});

test('PMS exige pagamento e mantém produção sem API em pendência', async () => {
  const pms = createPms();
  await assert.rejects(pms.createReservation({ payment: { status: 'pending' }, mode: 'demo' }), /Pagamento/);
  const live = await pms.createReservation({ id: 'RP-TEST', payment: { status: 'paid' }, mode: 'live' });
  assert.equal(live.status, 'pending_api');
  assert.equal(live.bookingId, null);
});

test('ferramentas DeepSeek usam cotação do servidor e criam checkout sem aceitar preço do modelo', async () => {
  const f = fixture({ deepseek: async ({ execute }) => {
    await execute('quote', { ...dates, roomId: 'casa-inteira', nightlyCents: 1, totalCents: 1 });
    const result = await execute('checkout', { ...exampleGuest, method: 'card', totalCents: 1 });
    assert.equal(result.sent, true);
    return 'Resumo enviado.';
  } });
  const result = await f.engine.receive({ source: 'simulator', propertyId: 'casa-elizabeth', text: 'Preparar apresentação' });
  assert.equal(result.booking.quote.totalCents, catalog.rooms[0].nightlyCents * 2);
  assert.equal(f.calls.pms.length, 0);
  assert.equal(f.calls.cards.length, 0);
});

test('cliente DeepSeek envia resultados de ferramentas no formato de API sem chamadas externas reais', async () => {
  const requests = [];
  const fakeFetch = async (url, options) => {
    requests.push({ url, headers: options.headers, body: JSON.parse(options.body) });
    return { ok: true, async json() {
      return requests.length === 1
        ? { choices: [{ message: { content: null, tool_calls: [{ id: 'call-catalog', type: 'function', function: { name: 'catalog', arguments: '{}' } }] } }] }
        : { choices: [{ message: { content: 'A casa comporta nove hóspedes.' } }] };
    } };
  };
  let executions = 0;
  const reply = await runDeepSeek({ settings: { ...defaultSettings(), deepseekApiKey: 'fake-test-key' }, history: [{ role: 'user', content: 'Qual capacidade?' }], system: 'Instruções de teste',
    execute: async (name, args) => { executions++; assert.equal(name, 'catalog'); assert.deepEqual(args, {}); return { capacity: 9 }; }, fetchImpl: fakeFetch });
  assert.equal(reply, 'A casa comporta nove hóspedes.');
  assert.equal(requests.length, 2);
  assert.equal(executions, 1);
  assert.equal(requests[0].headers.Authorization, 'Bearer fake-test-key');
  assert.ok(requests[1].body.messages.some(m => m.role === 'tool' && m.tool_call_id === 'call-catalog'));
  assert.equal(requests[0].body.thinking.type, 'disabled');
});

test('cotação Artax conserva total exato ao criar e reutilizar checkout, ignorando preço do modelo', async () => {
  let quoteCalls = 0;
  const publicStay = { ...dates, departure: day(10) };
  const f = fixture({ priceSource: 'artax', pricing: {
    async getQuote(stay) {
      quoteCalls++;
      const base = quoteStay({ roomId: 'casa-inteira', ...stay });
      return { ...base, totalCents: 332800, nightlyCents: Math.round(332800 / base.nights), source: 'artax', sourceType: 'api', sourceUrl: 'https://artaxnet.com/pms-api/v1/rooms/availability', quotedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 300000).toISOString(), rateplanName: 'Casa da Matriz' };
    }
  }, deepseek: async ({ execute }) => {
    const quote = await execute('quote', { ...publicStay, totalCents: 1, nightlyCents: 1 });
    assert.equal(quote.totalCents, 332800);
    assert.equal(quote.source, 'artax');
    const first = await execute('checkout', { ...exampleGuest, method: 'card', totalCents: 1 });
    const reused = await execute('checkout', { ...exampleGuest, method: 'card', totalCents: 2 });
    assert.equal(reused.id, first.id);
    return 'Resumo preparado.';
  } });
  const result = await f.engine.receive({ source: 'simulator', propertyId: 'casa-elizabeth', text: 'Consultar datas e reservar' });
  assert.ok(result.booking);
  assert.equal(result.booking.quote.totalCents, 332800);
  assert.notEqual(result.booking.quote.totalCents, 270000);
  assert.equal(result.booking.quote.source, 'artax');
  assert.equal(f.data.bookings.length, 1);
  assert.equal(quoteCalls, 3, 'Consultation plus mandatory repricing for each checkout');
});

test('falha na fonte Artax não vira cotação demo automaticamente', async () => {
  const f = fixture({ priceSource: 'artax', pricing: {
    async getQuote() { throw Object.assign(new Error('Fonte indisponível para as datas'), { code: 'ARTAX_PRICE_UNAVAILABLE', status: 503 }); }
  }, deepseek: async ({ execute }) => {
    await execute('quote', { ...dates });
    await execute('checkout', { ...exampleGuest, method: 'card' });
    return 'Não deve chegar aqui';
  } });
  const result = await f.engine.receive({ source: 'simulator', propertyId: 'casa-elizabeth', text: 'Consultar preço' });
  assert.equal(f.data.settings.priceSource, 'artax');
  assert.equal(f.data.bookings.length, 0);
  assert.ok(!result.conversation.quote);
  assert.equal(f.calls.pix.length, 0);
  assert.equal(f.calls.cards.length, 0);
});

test('nova consulta que falha invalida cotação anterior antes de permitir checkout', async () => {
  let requests = 0;
  const f = fixture({ priceSource: 'artax', pricing: {
    async getQuote(stay) {
      if (++requests > 1) throw Object.assign(new Error('Sem preço verificável para o novo período'), { code: 'ARTAX_PUBLIC_PRICE_MISSING', status: 503 });
      return { ...quoteStay({ roomId: 'casa-inteira', ...stay }), totalCents: 332800, source: 'artax', sourceType: 'api', quotedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 300000).toISOString() };
    }
  }, deepseek: async ({ execute }) => {
    await execute('quote', { ...dates });
    try { await execute('quote', { ...dates, arrival: day(11), departure: day(14) }); } catch { /* Model receives an unavailable result. */ }
    try { await execute('checkout', { ...exampleGuest, method: 'card' }); } catch { /* Checkout must require a fresh validated quote. */ }
    return 'Não consegui consultar o novo período; preciso conferir antes de reservar.';
  } });
  const result = await f.engine.receive({ source: 'simulator', propertyId: 'casa-elizabeth', text: 'Trocar o período' });
  assert.equal(requests, 2);
  assert.equal(f.data.bookings.length, 0);
  assert.ok(!result.conversation.quote);
});

test('resposta livre do modelo após checkout não duplica resumo nem altera informação verificada', async () => {
  const invented = 'Valores e disponibilidade são fictícios; resumo duplicado do modelo.';
  const f = fixture({ deepseek: async ({ execute }) => {
    await execute('quote', { ...dates });
    await execute('checkout', { ...exampleGuest, method: 'card' });
    return invented;
  } });
  const result = await f.engine.receive({ source: 'simulator', propertyId: 'casa-elizabeth', text: 'Preparar checkout' });
  assert.ok(result.booking);
  const replies = result.conversation.messages.filter(message => message.role === 'assistant');
  assert.equal(replies.length, 1);
  assert.match(replies[0].content, /Casa Elizabeth/);
  assert.match(replies[0].content, /Total:/);
  assert.match(replies[0].content, /preencha os dados do cartão/);
  assert.ok(!JSON.stringify(result.conversation.messages).includes(invented));
});

test('Pix coleta dados faltantes na conversa sem criar checkout externo nem cobrança', async () => {
  let validationMessage;
  const f = fixture({ deepseek: async ({ execute }) => {
    await execute('quote', dates);
    try { await execute('checkout', { method: 'pix', name: 'Pessoa Exemplo' }); }
    catch (error) { validationMessage = error.message; }
    return 'Para enviar seu Pix, qual é seu e-mail?';
  } });
  const result = await f.engine.receive({ source: 'simulator', propertyId: 'casa-elizabeth', text: 'Quero pagar com Pix.' });
  assert.match(validationMessage, /e-mail/);
  assert.match(validationMessage, /telefone/);
  assert.equal(f.data.bookings.length, 0);
  assert.equal(f.calls.pix.length, 0);
  assert.ok(!JSON.stringify(result.conversation.messages).includes('/checkout/'));
});

test('Pix com contato salvo envia QR e copia e cola diretamente sem link externo na conversa', async () => {
  const f = fixture({ deepseek: async ({ execute }) => {
    await execute('guest_details', exampleGuest);
    await execute('quote', dates);
    await execute('checkout', { method: 'pix' });
    return 'Não deve duplicar o checkout já enviado.';
  } });
  const result = await f.engine.receive({ source: 'simulator', propertyId: 'casa-elizabeth', text: 'Pode gerar meu Pix com os dados que informei.' });
  assert.equal(f.calls.pix.length, 1);
  assert.equal(result.booking.payment.method, 'pix');
  const replies = result.conversation.messages.filter(message => message.role === 'assistant');
  assert.ok(replies.some(message => message.qrDataUrl));
  assert.ok(replies.some(message => message.content === 'DEMONSTRACAO SEM VALOR BANCARIO'));
  assert.ok(!JSON.stringify(replies).includes('/checkout/'));
  assert.ok(!JSON.stringify(replies).includes('preencha os dados do cartão'));
});

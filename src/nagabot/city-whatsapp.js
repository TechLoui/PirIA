import { createHash } from 'node:crypto';

const digest = value => createHash('sha256').update(value).digest('hex');
const clean = (value, limit) => typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, limit) : '';
const safeUrl = value => { try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''; } catch { return ''; } };

function answerText(result) {
  const reply = clean(result?.reply, 6000);
  if (!reply) throw new Error('CITY_WHATSAPP_EMPTY_REPLY');
  const links = [];
  for (const row of (result.knowledgeSources || []).slice(0, 4)) {
    const source = clean(row.source, 500);
    if (source) links.push(`${clean(row.title, 180)} — ${source}${row.id ? '\nRef.: ' + clean(row.id, 128) : ''}`);
  }
  for (const row of (result.sources || []).slice(0, 3)) {
    const booking = safeUrl(row.booking?.reservationUrl);
    const url = booking || safeUrl(row.website) || safeUrl(row.mapsUrl);
    if (url) links.push(`${clean(row.name, 160)}${booking ? ' · motor oficial' : ''}: ${url}`);
  }
  return reply + (links.length ? '\n\nReferências:\n' + [...new Set(links)].join('\n') : '');
}

/** Internal adapter only. Call from the verified platform socket, never from an
 * HTTP body claiming to own a number. Conversations live in bounded memory and
 * are never sent to the editorial knowledge store. Disabled until rollout. */
export function createCityWhatsApp({ ambassadors, publicChat, sendText, enabled = false, pilotOnly = true, now = Date.now } = {}) {
  const queues = new Map(), histories = new Map();
  const ttl = 30 * 60_000;
  function prune() {
    for (const [key, entry] of histories) if (entry.at + ttl <= now()) histories.delete(key);
    while (histories.size >= 500) histories.delete(histories.keys().next().value);
  }
  async function handle(event, phone, eventId) {
    // The service rechecks the live registry and deduplicates the verified ID
    // transactionally, including across process restarts.
    const routed = await ambassadors.receiveTrusted({ phone, id: eventId, text: event.text, authenticated: true });
    if (routed.duplicate) return { handled: false, duplicate: true };
    if (pilotOnly && routed.role !== 'ambassador') { histories.delete(phone); return { handled: false, reason: 'outside_pilot' }; }
    let reply = routed.reply;
    if (routed.route === 'conversation' && !reply) {
      prune();
      const message = clean(event.text, 2001);
      if (message.length > 1000) reply = 'Para conversar com a PirIA, envie uma mensagem de até 1.000 caracteres. Para colaborar, use /contribuir.';
      else {
        const previous = histories.get(phone);
        const history = previous && previous.at + ttl > now() ? previous.messages : [];
        try {
          const result = await publicChat.chat({ message, history, requestId: 'wa_' + digest(phone + ':' + eventId) });
          reply = answerText(result);
          const messages = [...history, { role: 'user', content: message }, { role: 'assistant', content: result.reply }].slice(-8);
          while (messages.reduce((sum, row) => sum + row.content.length, 0) > 12000) messages.shift();
          histories.set(phone, { at: now(), messages });
        } catch {
          reply = 'Não consegui consultar a PirIA agora. Tente novamente em instantes. Para enviar informações para revisão, use /contribuir.';
        }
      }
    } else histories.delete(phone);
    if (!reply) return { handled: false };
    if (pilotOnly && typeof ambassadors.isAuthorizedPhone === 'function' && !await ambassadors.isAuthorizedPhone(phone)) { histories.delete(phone); return { handled: false, reason: 'outside_pilot' }; }
    await sendText({ phone, text: reply, idempotencyKey: 'piria-city-' + digest(phone + ':' + eventId) });
    return { handled: true, route: routed.route, role: routed.role };
  }
  return {
    status: () => ({ enabled: enabled === true, pilotOnly: pilotOnly !== false }),
    async receive(event) {
      if (enabled !== true) return { handled: false, reason: 'disabled' };
      // platform-whatsapp already resolves LID identities to personal E.164
      // numbers and excludes groups, self messages and non-text events.
      const phone = event?.phone, eventId = event?.id;
      if (typeof phone !== 'string' || !/^\d{10,15}$/.test(phone) || typeof eventId !== 'string' || !eventId || eventId.length > 200 || typeof event?.text !== 'string' || !event.text.trim() || event.text.length > 2000 || event.fromMe || event.jid?.endsWith('@g.us')) return { handled: false, reason: 'invalid_event' };
      const previous = queues.get(phone);
      if (queues.size >= 100 && !previous || previous?.depth >= 10) return { handled: false, reason: 'busy' };
      const entry = { depth: (previous?.depth || 0) + 1 };
      entry.promise = (previous?.promise || Promise.resolve()).catch(() => {}).then(() => handle(event, phone, eventId));
      queues.set(phone, entry);
      try { return await entry.promise; }
      finally { if (queues.get(phone) === entry) queues.delete(phone); }
    },
    close() { histories.clear(); },
  };
}

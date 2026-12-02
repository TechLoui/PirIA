const personalJid = value => typeof value === 'string' && /^\d+(?::\d+)?@(s\.whatsapp\.net|lid)$/.test(value);
const pnFromJid = value => typeof value === 'string' && /^(\d+)(?::\d+)?@s\.whatsapp\.net$/.exec(value)?.[1] || null;

export function normalizeContactPhone(value) {
  if (typeof value !== 'string' || !/^[+\d\s().-]+$/.test(value)) return null;
  let number = value.replace(/\D/g, '');
  if (number.length === 10 || number.length === 11) number = `55${number}`;
  return /^[1-9]\d{9,14}$/.test(number) ? number : null;
}

function phoneAliases(phone) {
  const aliases = new Set([phone]);
  // Brazil may represent the same mobile account with its legacy eight-digit
  // subscriber number or with the added ninth digit. Never change country/DDD.
  if (/^55\d{2}[6-9]\d{7}$/.test(phone)) aliases.add(`${phone.slice(0, 4)}9${phone.slice(4)}`);
  if (/^55\d{2}9[6-9]\d{7}$/.test(phone)) aliases.add(`${phone.slice(0, 4)}${phone.slice(5)}`);
  return aliases;
}

export function createContactPolicy(raw = []) {
  const values = typeof raw === 'string' ? raw.split(/[;,\n]/).map(value => value.trim()).filter(Boolean) : raw;
  if (!Array.isArray(values)) throw new Error('A lista de contatos autorizados é inválida.');
  const allowedPhones = [...new Set(values.map(value => {
    const phone = normalizeContactPhone(value);
    if (!phone) throw new Error('Há um telefone inválido na lista de contatos autorizados.');
    return phone;
  }))];
  const permitted = new Set(allowedPhones.flatMap(phone => [...phoneAliases(phone)]));
  function senderPhone({ jid, phone }) {
    // A phone-number JID wins over any alternate metadata. LIDs are never
    // treated as telephone numbers; only the transport's trusted PN is used.
    const identity = pnFromJid(jid) || (personalJid(jid) && jid.endsWith('@lid') ? phone : '');
    if (typeof identity !== 'string' || !/^[+\d\s().-]+$/.test(identity)) return null;
    const digits = identity.replace(/\D/g, '');
    // Transport identities already include a country code. Never reinterpret a
    // different country's short E.164 number as a Brazilian local number.
    return /^[1-9]\d{9,14}$/.test(digits) ? digits : null;
  }
  return {
    allowedPhones, restricted: allowedPhones.length > 0, senderPhone,
    allows(sender) {
      if (!allowedPhones.length) return true;
      if (!personalJid(sender.jid)) return false;
      const phone = senderPhone(sender);
      return Boolean(phone && permitted.has(phone));
    }
  };
}

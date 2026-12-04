import { isIP } from 'node:net';

export const CATALOGUE_APPROVAL_POLICY_VERSION = 'minimum-evidence-v2';
export const CATALOGUE_EVIDENCE_MAX_AGE_DAYS = 180;
export { usefulLocation as hasUsefulCatalogueLocation };
const trustedIndividualHosts = new Set(['piri.com.br', 'piriservicos.com.br']);
const categories = new Set(['hospedagem', 'gastronomia', 'passeios', 'compras', 'servicos']);
const text = (value, max = 2400) => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
const fold = value => text(value).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const key = value => fold(value).replace(/[^a-z0-9]/g, '');
const named = value => fold(value).replace(/\b(?:pousada|hotel|restaurante|cafe|cachoeira|pirenopolis|goias|go|do|da|dos|das|de|e)\b/g, '').replace(/[^a-z0-9]/g, '');
const sameName = (a, b) => {
  if (key(a) && key(a) === key(b) || named(a).length >= 5 && named(a) === named(b)) return true;
  const words = fold(a).replace(/\b(?:pousada|hotel|restaurante|cafe|cachoeira|pirenopolis|goias|go|do|da|dos|das|de|e)\b/g, '').match(/[a-z0-9]+/g) || [];
  const actual = fold(b).match(/[a-z0-9]+/g) || [];
  return words.some(word => word.length >= 5) && words.every(word => actual.includes(word));
};
const phone = value => {
  const digits = text(value, 180).replace(/\D/g, '');
  const normalized = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits;
  return normalized.length >= 8 && normalized.length <= 11 ? normalized : '';
};
const address = value => fold(value).replace(/\b(?:rua|r|avenida|av|rodovia|rod|estrada|travessa|tv|numero|n|pirenopolis|goias|go)\b/g, '').replace(/[^a-z0-9]/g, '');
const sameAddress = (a, b) => Boolean(address(a).length >= 5 && address(a) === address(b));
const usefulLocation = value => {
  const remaining = fold(value)
    .replace(/\b\d{5}-?\d{3}\b/g, ' ')
    .replace(/\b(?:pirenopolis|goias|go|brasil|brazil|cep|centro|historico|zona|rural|municipio|cidade|estado|endereco|localizacao|acesso|publico|informado|nao|sem)\b/g, ' ')
    .replace(/\b(?:rua|r|avenida|av|rodovia|rod|estrada|travessa|tv|fazenda|chacara|sitio|praca|bairro|numero|n|do|da|dos|das|de|e|em|no|na|pela|pelo|por|ao|a)\b/g, ' ')
    .replace(/[^a-z0-9]/g, '');
  return Boolean(remaining);
};
const reason = (code, label) => ({ code, label });
const publicUrl = value => {
  try {
    const parsed = new URL(text(value, 2048));
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || isIP(parsed.hostname.replace(/^\[|\]$/g, '')) || !parsed.hostname.includes('.') || /(?:^|\.)(?:localhost|local|internal|invalid|test|example)$/.test(parsed.hostname)) return null;
    return parsed;
  } catch { return null; }
};
const domain = value => {
  const host = publicUrl(value)?.hostname.replace(/^www\./, '') || '';
  const parts = host.split('.');
  const suffix = parts.slice(-2).join('.');
  const compound = /^(?:(?:com|org|gov|net|edu|tur|art|adv|eng|eco)\.br|co\.uk|com\.au|co\.nz)$/;
  return parts.slice(compound.test(suffix) ? -3 : -2).join('.');
};
const sourceAllowed = url => {
  const parsed = publicUrl(url); if (!parsed) return false;
  const host = parsed.hostname.replace(/^www\./, '');
  if (host === 'goias.cc' || host === 'overturemaps.org' || host.endsWith('.overturemaps.org')) return false;
  if (/\/(?:docs?|licenses?|licencas?|attribution)(?:\/|$)/i.test(parsed.pathname)) return false;
  if (host === 'openstreetmap.org' && !/^\/(?:node|way|relation)\/\d+\/?$/.test(parsed.pathname)) return false;
  if (host === 'piri.com.br' && /^\/(?:melhor-de-piri\/?)?$/.test(parsed.pathname)) return false;
  if (/^(?:turismo\.)?pirenopolis\.go\.gov\.br$/.test(host) && /^\/(?:guia-de-viagem\/?)?$/.test(parsed.pathname)) return false;
  if ((host === 'google.com' || host === 'google.com.br' || host === 'maps.google.com') && /(?:\/search|[?&]q=)/.test(parsed.pathname + parsed.search)) return false;
  return true;
};

const noteIssues = value => {
  const note = fold(value);
  const out = [];
  if (/\b(?:spam|malware|cassino|dominio invadido|dominio expirado)\b/.test(note)) out.push(reason('unsafe_source', 'Há indicação de fonte comprometida ou conteúdo estranho.'));
  if (/\b(?:encerramento confirmado|fechad[oa] permanentemente|encerrou (?:as )?atividades|operacao suspensa|atividade suspensa|pausa de temporada|temporariamente fechad[oa]|funcionamento suspenso)\b/.test(note)) out.push(reason('operation_uncertain', 'Há indicação de encerramento, suspensão ou pausa da operação.'));
  if (/\b(?:fora do municipio|fora de pirenopolis|localizado em cocalzinho|fica em cocalzinho|endereco divergente|enderecos divergentes|identidade ambigua|localizacao ambigua)\b/.test(note)) out.push(reason('location_conflict', 'A identidade ou localização precisa de conferência.'));
  return out;
};

/** Pure index: no names are merged, records are never mutated. */
export function createCatalogueConflictIndex(records, { possibleBranches = [] } = {}) {
  const index = new Map();
  const rows = Array.isArray(records) ? records : [];
  const ids = new Set(rows.map(record => record?.id).filter(id => typeof id === 'string'));
  const add = (id, item) => {
    if (!ids.has(id)) return;
    const previous = index.get(id) || [];
    if (!previous.some(entry => entry.code === item.code)) index.set(id, [...previous, { ...item }]);
  };
  for (const entry of Array.isArray(possibleBranches) ? possibleBranches : []) {
    for (const id of [entry?.candidateId, ...(Array.isArray(entry?.otherIds) ? entry.otherIds : [])]) add(id, reason('ambiguous_branch', 'Existe possível filial, duplicidade ou localização ambígua.'));
  }
  const names = new Map(), places = new Map();
  for (const row of rows) {
    if (!row || typeof row.id !== 'string') continue;
    for (const item of noteIssues(row.internalNotes)) add(row.id, item);
    const nameKey = categories.has(row.category) && named(row.name).length >= 5 ? row.category + ':' + named(row.name) : '';
    if (nameKey) names.set(nameKey, [...(names.get(nameKey) || []), row]);
    if (text(row.googlePlaceId)) places.set(row.googlePlaceId, [...(places.get(row.googlePlaceId) || []), row]);
  }
  for (const peers of places.values()) if (peers.length > 1) for (const row of peers) add(row.id, reason('duplicate_place_id', 'O mesmo identificador de local aparece em mais de uma ficha.'));
  for (const peers of names.values()) {
    if (peers.length < 2) continue;
    for (const row of peers) for (const peer of peers) {
      if (row.id === peer.id) continue;
      if (sameAddress(row.address, peer.address) || phone(row.phone || row.whatsapp) && phone(row.phone || row.whatsapp) === phone(peer.phone || peer.whatsapp)) add(row.id, reason('possible_duplicate', 'Nome e endereço ou contato coincidem com outra ficha.'));
      if (text(row.address) && text(peer.address) && !sameAddress(row.address, peer.address)) add(row.id, reason('ambiguous_branch', 'Mesmo nome com endereços diferentes; pode haver filial ou conflito.'));
    }
  }
  return index;
}

/** Evidence is server-produced after reading a page, never a claim copied from a form. */
export function evaluateCatalogueApproval(record, { evidence = [], conflicts = [], now = Date.now() } = {}) {
  const result = { status: 'incomplete', reasons: [], missingFields: [], sourceUrls: [], suggestedSummary: '', verifiedAt: '' };
  if (record?.publicationStatus === 'published' || record?.publicationStatus === 'archived') return { ...result, status: record.publicationStatus };
  const issues = new Map(), missing = new Set();
  const add = (code, label, field) => { issues.set(code, reason(code, label)); if (field) missing.add(field); };
  const review = new Map();
  for (const item of [...(Array.isArray(conflicts) ? conflicts : []), ...noteIssues(record?.internalNotes)]) {
    const code = text(typeof item === 'string' ? item : item?.code, 80);
    if (code) review.set(code, reason(code, text(typeof item === 'string' ? 'Há uma ocorrência que precisa de revisão.' : item.label, 240) || 'Há uma ocorrência que precisa de revisão.'));
  }
  const timestamp = typeof now === 'function' ? Number(now()) : Number(now);
  const name = text(record?.name, 160), category = record?.category;
  if (name.length < 2) add('name_missing', 'Falta identificar o nome do local.', 'name');
  if (!categories.has(category)) add('category_missing', 'Falta uma categoria válida.', 'category');
  if (record?.city && fold(record.city) !== 'pirenopolis' || record?.state && record.state !== 'GO') review.set('outside_pirenopolis', reason('outside_pirenopolis', 'O cadastro informa outro município ou estado.'));
  const sources = [];
  for (const item of (Array.isArray(evidence) ? evidence : []).slice(0, 24)) {
    if (!item || !publicUrl(item.url)) continue;
    const checkedAt = Date.parse(item.checkedAt);
    if (!Number.isFinite(timestamp) || !Number.isFinite(checkedAt) || checkedAt > timestamp + 300000 || timestamp - checkedAt > CATALOGUE_EVIDENCE_MAX_AGE_DAYS * 86400000) continue;
    const warningLabels = { spam_detected: 'A fonte consultada apresenta spam ou conteúdo estranho.', closed_or_paused: 'A fonte consultada informa encerramento ou pausa.', locality_conflict: 'A fonte consultada informa outro município.', untrusted_instructions: 'A fonte consultada contém conteúdo que precisa de revisão.' };
    for (const warning of Array.isArray(item.warnings) ? item.warnings : []) if (Object.hasOwn(warningLabels, warning)) review.set('source_' + warning, reason('source_' + warning, warningLabels[warning]));
    if (!sourceAllowed(item.url) || !['official', 'institutional', 'independent'].includes(item.kind)) continue;
    if (item.identityConfirmed !== true || item.localityConfirmed !== true || !sameName(name, item.fields?.name)) continue;
    if (categories.has(item.fields?.category) && item.fields.category !== category) review.set('source_category_conflict', reason('source_category_conflict', 'A categoria encontrada na fonte difere do cadastro.'));
    if (item.fields?.category !== category) continue;
    if (item.fields?.city && fold(item.fields.city) !== 'pirenopolis' || item.fields?.state && item.fields.state !== 'GO') {
      review.set('source_location_conflict', reason('source_location_conflict', 'A fonte consultada informa outro município ou estado.')); continue;
    }
    sources.push({ ...item, checkedAtMs: checkedAt, fields: item.fields || {}, url: publicUrl(item.url).href });
  }
  // One complete individual page from a recognized local guide is sufficient.
  // This flag comes from the page checker after extraction, never its title.
  const trustedIndividual = item => {
    const url = publicUrl(item.url), fields = item.fields;
    return item.kind === 'independent' && item.trustedIndividual === true && trustedIndividualHosts.has(url?.hostname.replace(/^www\./, ''))
      && Boolean(url.pathname.replace(/\//g, '')) && usefulLocation(fields.address)
      && Boolean(phone(fields.phone) || phone(fields.whatsapp) || publicUrl(fields.website) || publicUrl(fields.instagram));
  };
  const strong = sources.filter(item => item.kind === 'official' || item.kind === 'institutional' || trustedIndividual(item));
  const independentHosts = new Set(sources.filter(item => item.kind === 'independent').map(item => domain(item.url)));
  const supported = strong.length ? sources : independentHosts.size >= 2 ? sources : [];
  if (!supported.length) add('source_confirmation_missing', 'Falta uma fonte individual confiável e completa ou duas fontes independentes concordantes.', 'sources');
  const addresses = [...new Set(supported.filter(item => usefulLocation(item.fields.address)).map(item => address(item.fields.address)).filter(Boolean))];
  if (addresses.length > 1) review.set('source_address_conflict', reason('source_address_conflict', 'As fontes confirmadas apresentam endereços diferentes.'));
  const rawAddress = text(record?.address, 400);
  const addressEvidence = supported.find(item => usefulLocation(rawAddress) && usefulLocation(item.fields.address) && sameAddress(rawAddress, item.fields.address));
  const mapsEvidence = supported.find(item => publicUrl(record?.mapsUrl) && publicUrl(item.fields.mapsUrl)?.href === publicUrl(record.mapsUrl).href);
  const coordinateEvidence = supported.find(item => Number.isFinite(record?.location?.latitude) && Number.isFinite(record?.location?.longitude) && record.location.latitude === item.fields.location?.latitude && record.location.longitude === item.fields.location?.longitude);
  const publicPlace = category === 'passeios' && supported.some(item => item.kind === 'institutional' && (item.fields.publicPlace === true || /\b(?:igreja|praca|ponte|monumento|coreto)\b/.test(fold(name))) && (usefulLocation(item.fields.access) || usefulLocation(item.fields.address)));
  if (!addressEvidence && !mapsEvidence && !coordinateEvidence && !publicPlace) add('location_confirmation_missing', 'Falta endereço, mapa ou orientação de acesso sustentados pela fonte.', 'address');
  if (usefulLocation(rawAddress) && addresses.length && !addressEvidence && !mapsEvidence && !coordinateEvidence) review.set('record_address_conflict', reason('record_address_conflict', 'O endereço do cadastro diverge da fonte confirmada.'));
  const confirmedPhones = new Set(supported.flatMap(item => [phone(item.fields.phone), phone(item.fields.whatsapp)]).filter(Boolean));
  for (const field of ['phone', 'whatsapp']) {
    const current = phone(record?.[field]);
    if (current && confirmedPhones.size && !confirmedPhones.has(current)) review.set('record_' + field + '_conflict', reason('record_' + field + '_conflict', (field === 'whatsapp' ? 'O WhatsApp' : 'O telefone') + ' do cadastro diverge dos contatos confirmados nas fontes.'));
    else if (text(record?.[field]) && !current) review.set('record_' + field + '_invalid', reason('record_' + field + '_invalid', (field === 'whatsapp' ? 'O WhatsApp' : 'O telefone') + ' do cadastro precisa ser corrigido.'));
  }
  const channelEvidence = supported.some(item => {
    const fields = item.fields;
    return phone(record?.phone) && phone(record.phone) === phone(fields.phone) || phone(record?.whatsapp) && phone(record.whatsapp) === phone(fields.whatsapp || fields.phone)
      || ['website', 'instagram'].some(field => publicUrl(record?.[field]) && publicUrl(fields[field])?.href === publicUrl(record[field]).href)
      || publicUrl(record?.website)?.hostname === publicUrl(item.url)?.hostname;
  });
  if (!channelEvidence && !publicPlace) add('contact_confirmation_missing', 'Falta um canal público de contato confirmado.', 'contact');
  if (supported.length) {
    const officialSummary = supported.map(item => text(item.summary || item.fields.summary, 600)).find(summary => summary.length >= 40 && !/<[^>]+>|ignore (?:previous|as instru)|instrucoes anteriores|\b(?:api[_ -]?key|password|senha|cpf)\b/i.test(summary));
    const descriptions = { hospedagem: 'uma opção de hospedagem', gastronomia: 'um estabelecimento de gastronomia', compras: 'um comércio local', servicos: 'um serviço local', passeios: 'um local de passeio ou visitação' };
    const place = text(addressEvidence?.fields.address || (publicPlace ? supported.find(item => text(item.fields.access))?.fields.access || supported.find(item => text(item.fields.address))?.fields.address : ''), 400);
    result.suggestedSummary = officialSummary || (descriptions[category] && name ? `${name} é ${descriptions[category]} em Pirenópolis, Goiás.${place ? ` Localização ou acesso: ${place.replace(/[.!?]+$/, '')}.` : ''}` : '');
    result.sourceUrls = [...new Set(supported.map(item => item.url))];
    result.verifiedAt = new Date(Math.max(...supported.map(item => item.checkedAtMs))).toISOString().slice(0, 10);
  }
  if (!result.suggestedSummary) add('summary_pending', 'A descrição será completada a partir dos fatos confirmados.', 'summary');
  result.missingFields = [...missing];
  result.reasons = [...review.values(), ...issues.values()];
  result.status = review.size ? 'review' : issues.size ? 'incomplete' : 'ready';
  return result;
}

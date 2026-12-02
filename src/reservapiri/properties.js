import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import { catalog, propertyBrief, todayInSaoPaulo } from './catalog.js';
import { jardimPiriProperty } from './jardim-piri.js';
import { refreshDefaultKnowledge } from './property-knowledge.js';

export const DEFAULT_PROPERTY_ID = 'casa-elizabeth';
const text = (value, max = 120) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const fail = message => { throw Object.assign(new Error(message), { status: 422 }); };
export const fold = value => text(value, 20000).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function httpsUrl(value, label) {
  if (!value) return '';
  let url;
  try { url = new URL(value); } catch { fail(`${label}: informe uma URL HTTPS válida.`); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port && url.port !== '443' || isIP(url.hostname) || /(^|\.)(localhost|local|internal)$/.test(url.hostname)) fail(`${label}: use um endereço HTTPS público.`);
  return url.href.replace(/\/$/, '');
}

const isReservationEngine = value => {
  try { return /(^|\.)artaxnet\.com$/i.test(new URL(value).hostname); } catch { return false; }
};
export function institutionalWebsite(value) {
  const safe = httpsUrl(value, 'Site oficial');
  if (safe && isReservationEngine(safe)) fail('Informe um site institucional. O motor Artax não é um link de pagamento do agente.');
  return safe;
}

function instagramUrl(value){
  if(!value)return '';
  const safe=httpsUrl(value,'Instagram'),url=new URL(safe);
  if(!['instagram.com','www.instagram.com'].includes(url.hostname)||!/^\/[A-Za-z0-9._]{1,30}\/?$/.test(url.pathname)||/^\/(p|reel|reels|stories|explore|accounts|direct|about)\/?$/i.test(url.pathname))fail('Instagram: informe o link HTTPS do perfil da propriedade.');
  url.search='';url.hash='';return url.href.replace(/\/$/,'');
}

export function defaultProperties() {
  const timestamp = new Date().toISOString();
  return [{
    id: DEFAULT_PROPERTY_ID, slug: DEFAULT_PROPERTY_ID, name: catalog.property.name,
    description: catalog.property.description, city: catalog.property.city, address: catalog.property.address,
    capacity: catalog.rooms[0].capacity, enabled: true,
    websiteUrl: catalog.property.websiteUrl || '', instagramUrl: '',
    priceSource: 'artax', nightlyCents: catalog.rooms[0].nightlyCents, brief: propertyBrief,
    policies: structuredClone(catalog.policies), photos: catalog.property.photos.map(url => ({ url, caption: 'Casa Elizabeth' })),
    createdAt: timestamp, updatedAt: timestamp, pendingInformation: false,
  }, { ...structuredClone(jardimPiriProperty), createdAt: timestamp, updatedAt: timestamp }];
}

export function sanitizeProperty(raw = {}, previous = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('Dados da propriedade inválidos.');
  if (raw.publicBookingUrl !== undefined || raw.artaxUrl !== undefined) fail('O cadastro não utiliza link de motor de reservas. O pagamento é feito no checkout do agente.');
  if (Object.keys(raw).some(key => /api.?key|public.?key|secret|password|credential|token/i.test(key))) fail('Use o formulário específico da integração para salvar credenciais. Esses campos são apenas de escrita.');
  const property = { ...previous };
  delete property.publicBookingUrl; delete property.artaxUrl;
  if (!property.id) property.id = text(raw.id || raw.slug || `propriedade-${randomUUID().slice(0, 8)}`, 80);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(property.id)) fail('Use um identificador com letras minúsculas, números e hífens.');
  property.slug = property.id;
  for (const field of ['name', 'description', 'city', 'address']) if (raw[field] !== undefined) property[field] = text(raw[field], field === 'description' ? 3000 : 200);
  if (!property.name) fail('Informe o nome da propriedade.');
  if (raw.brief !== undefined || raw.briefing !== undefined) property.brief = text(raw.brief ?? raw.briefing, 20000);
  if(raw.websiteUrl!==undefined)property.websiteUrl=institutionalWebsite(raw.websiteUrl);
  if(raw.instagramUrl!==undefined)property.instagramUrl=instagramUrl(raw.instagramUrl);
  if (raw.enabled !== undefined || raw.active !== undefined) {
    const enabled = raw.enabled ?? raw.active;
    if (typeof enabled !== 'boolean') fail('Ativação da propriedade inválida.');
    property.enabled = enabled;
  }
  if (raw.capacity !== undefined) {
    const capacity = raw.capacity === '' || raw.capacity === null ? null : Number(raw.capacity);
    if (capacity !== null && (!Number.isInteger(capacity) || capacity < 1 || capacity > 100)) fail('A capacidade deve ser um número inteiro entre 1 e 100.');
    property.capacity = capacity;
  }
  if (raw.nightlyCents !== undefined) {
    const amount = raw.nightlyCents === '' || raw.nightlyCents === null ? null : Number(raw.nightlyCents);
    if (amount !== null && (!Number.isSafeInteger(amount) || amount <= 0)) fail('A tarifa de demonstração deve ser positiva, em centavos.');
    property.nightlyCents = amount;
  }
  if (raw.priceSource !== undefined) {
    if (!['artax', 'demo', 'pending'].includes(raw.priceSource)) fail('Fonte de preços inválida.');
    property.priceSource = raw.priceSource;
  }
  if (raw.photos !== undefined) {
    if (!Array.isArray(raw.photos) || raw.photos.length > 30) fail('Informe até 30 fotos.');
    property.photos = raw.photos.map(photo => ({ url: httpsUrl(typeof photo === 'string' ? photo : photo?.url, 'Foto'), caption: text(typeof photo === 'string' ? property.name : photo?.caption, 300) })).filter(photo => photo.url);
  }
  if (raw.policies !== undefined) {
    if (!raw.policies || typeof raw.policies !== 'object' || Array.isArray(raw.policies)) fail('Políticas inválidas.');
    property.policies = Object.fromEntries(Object.entries(raw.policies).filter(([key]) => /^[a-zA-Z][a-zA-Z0-9_]{0,40}$/.test(key)).map(([key, value]) => [key, Array.isArray(value) ? value.slice(0, 30).map(v => text(v, 1000)) : text(value, 3000)]));
  }
  property.enabled ??= true; property.priceSource ||= 'pending'; property.capacity ??= null;
  property.photos ||= []; property.policies ||= {}; property.brief ||= ''; property.websiteUrl ||= ''; property.instagramUrl ||= '';
  property.pendingInformation = !property.capacity || !property.brief;
  property.createdAt ||= new Date().toISOString(); property.updatedAt = new Date().toISOString();
  return property;
}

export function propertySnapshot(property) {
  if (!property) return null;
  const { id, slug, name, description, city, address, capacity, photos, policies, brief, websiteUrl, instagramUrl, priceSource, pendingInformation, sources, verifiedAt } = property;
  const website = websiteUrl && !isReservationEngine(websiteUrl) ? websiteUrl : '';
  return structuredClone({ id, slug, name, description, city, address, capacity, photos: photos || [], policies: policies || {}, brief: brief || '', websiteUrl: website, instagramUrl: instagramUrl || '', website, priceSource, pendingInformation, sources, verifiedAt });
}

/** Additive migration: existing reservations, contacts, settings and WhatsApp files remain intact. */
export function migrateAgentData(data) {
  if (data.properties !== undefined && !Array.isArray(data.properties) || data.leads !== undefined && !Array.isArray(data.leads) || data.messageIds !== undefined && !Array.isArray(data.messageIds)) throw new Error('Dados de propriedades, leads ou mensagens inválidos.');
  const hadProperties = Array.isArray(data.properties);
  data.properties = hadProperties ? data.properties : defaultProperties();
  const oldGarden = data.properties.find(p => p.id === jardimPiriProperty.id);
  if (hadProperties && oldGarden && !oldGarden.capacity && !oldGarden.publicBookingUrl && !oldGarden.photos?.length && oldGarden.brief?.startsWith('Informações, capacidade, fotos, políticas e motor')) {
    Object.assign(oldGarden, structuredClone(jardimPiriProperty), { enabled: oldGarden.enabled !== false, createdAt: oldGarden.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() });
  }
  if(oldGarden)refreshDefaultKnowledge(oldGarden,jardimPiriProperty);
  for(const property of data.properties){
    delete property.publicBookingUrl; delete property.artaxUrl;
    if (property.websiteUrl && isReservationEngine(property.websiteUrl)) property.websiteUrl = '';
    const links=property.id===DEFAULT_PROPERTY_ID?{websiteUrl:catalog.property.websiteUrl || '',instagramUrl:''}:property.id===jardimPiriProperty.id?jardimPiriProperty:null;
    for(const field of ['websiteUrl','instagramUrl'])if(property[field]===undefined)property[field]=links?.[field]||'';
  }
  if (!hadProperties && data.settings) {
    if (['artax', 'demo'].includes(data.settings.priceSource)) data.properties[0].priceSource = data.settings.priceSource;
    if (data.settings.propertyBrief) data.properties[0].brief = data.settings.propertyBrief;
  }
  data.leads = Array.isArray(data.leads) ? data.leads : [];
  if (data.propertySecrets !== undefined && (!data.propertySecrets || typeof data.propertySecrets !== 'object' || Array.isArray(data.propertySecrets))) throw new Error('Configuração privada de propriedades inválida.');
  data.propertySecrets ||= {};
  data.messageIds ||= [];
  for (const conversation of data.conversations || []) {
    if (!('propertyId' in conversation)) conversation.propertyId = DEFAULT_PROPERTY_ID;
    conversation.createdAt ||= conversation.messages?.[0]?.createdAt || conversation.updatedAt || new Date().toISOString();
    for (const message of conversation.messages || []) if (!('propertyId' in message)) message.propertyId = conversation.propertyId;
  }
  for (const booking of data.bookings || []) {
    booking.propertyId ||= booking.property?.id || booking.quote?.propertyId || DEFAULT_PROPERTY_ID;
    booking.property ||= propertySnapshot(data.properties.find(p => p.id === booking.propertyId));
  }
  if (data.settings?.agentName === 'ReservaPiri') data.settings.agentName = 'Agente Zanotto';
  return data;
}

export function validatePropertyStay(property, raw = {}, { now = new Date() } = {}) {
  if (!property?.enabled) fail('Esta propriedade está desativada. Escolha uma propriedade disponível.');
  if (!property.capacity || property.pendingInformation) fail(`As informações de ${property.name} precisam ser confirmadas pela equipe antes da cotação.`);
  const date = (value, label) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail(`Informe ${label} no formato AAAA-MM-DD.`);
    const parsed = Date.parse(`${value}T00:00:00Z`);
    if (!Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== value) fail(`A data de ${label} não existe.`);
    return parsed;
  };
  const start = date(raw.arrival, 'entrada'), end = date(raw.departure, 'saída'), today = date(todayInSaoPaulo(now), 'hoje');
  if (start < today || end <= start || end > today + 365 * 86400000 || end - start > 30 * 86400000) fail('Escolha um período futuro válido, com até 30 noites e em até 365 dias.');
  const adults = raw.adults, kids = raw.kids ?? 0;
  if (!Number.isInteger(adults) || adults < 1 || !Number.isInteger(kids) || kids < 0 || adults + kids > property.capacity) fail(`${property.name} acomoda no máximo ${property.capacity} hóspedes; informe adultos e crianças em números inteiros.`);
  const ages = raw.ages ?? [];
  const pets = raw.pets ?? 0;
  if (!Number.isInteger(pets) || pets < 0 || pets > 0) fail('Para estadias com animais, a equipe precisa confirmar porte, condições e eventual custo antes da cotação.');
  if (!Array.isArray(ages) || ages.some(age => !Number.isInteger(age) || age < 0 || age > 17) || property.priceSource !== 'demo' && ages.length !== kids) fail('Informe a idade de cada criança (de 0 a 17 anos).');
  return { propertyId: property.id, propertyName: property.name, roomId: raw.roomId || 'casa-inteira', roomName: `${property.name} inteira`, arrival: raw.arrival, departure: raw.departure,
    adults, kids, pets, ages: [...ages], nights: (end - start) / 86400000, photoUrl: property.photos?.[0]?.url || '' };
}

export function buildReports(data, filters = {}) {
  const validDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  const today = todayInSaoPaulo(), to = filters.to || today;
  if (!validDay(to)) fail('Período do relatório inválido.');
  const from = filters.from || new Date(Date.parse(`${to}T12:00:00Z`) - 29 * 86400000).toISOString().slice(0, 10);
  if (!validDay(from)) fail('Período do relatório inválido.');
  const start = Date.parse(`${from}T00:00:00Z`), end = Date.parse(`${to}T00:00:00Z`);
  if (end < start || end - start > 366 * 86400000) fail('Use um período de até 366 dias, com a data final igual ou posterior à inicial.');
  const propertyMatches = record => !filters.propertyId || filters.propertyId === 'all' || record.propertyId === filters.propertyId;
  const source = filters.source || 'whatsapp';
  const sourceMatches = record => source === 'all' || (record.source || data.conversations.find(c => c.id === record.conversationId)?.source) === source;
  const day = value => {
    if (!value || !Number.isFinite(Date.parse(value))) return '';
    return todayInSaoPaulo(new Date(value));
  };
  const within = value => { const d = day(value); return d >= from && d <= to; };
  const conversations = data.conversations.filter(c => propertyMatches(c) && sourceMatches(c) && within(c.createdAt || c.updatedAt));
  const leads = data.leads.filter(l => propertyMatches(l) && sourceMatches(l) && within(l.createdAt));
  const bookings = data.bookings.filter(b => propertyMatches(b) && sourceMatches(b) && within(b.createdAt));
  const paid = data.bookings.filter(b => propertyMatches(b) && sourceMatches(b) && b.payment?.status === 'paid' && within(b.payment.confirmedAt || b.payment.paidAt || b.createdAt));
  const livePaid = paid.filter(b => b.mode === 'live' && !b.payment.simulated);
  const revenueCents = livePaid.reduce((sum, b) => sum + (b.payment.amountCents || b.quote?.totalCents || 0), 0);
  const metrics = { conversations: conversations.length, totalConversations: conversations.length, leads: leads.length, totalLeads: leads.length,
    bookings: bookings.length, totalBookings: bookings.length, paidBookings: livePaid.length, revenueCents, totalRevenueCents: revenueCents,
    activeConversations: conversations.filter(c => c.status === 'active').length, humanConversations: conversations.filter(c => c.status === 'human').length,
    demoBookings: bookings.filter(b => b.mode === 'demo').length, demoPaidBookings: paid.filter(b => b.mode === 'demo').length,
    demoRevenueCents: paid.filter(b => b.mode === 'demo').reduce((sum, b) => sum + (b.quote?.totalCents || 0), 0), conversionRate: leads.length ? Number((leads.filter(l => l.status === 'won').length / leads.length * 100).toFixed(1)) : 0 };
  const conversationsByDay = [], revenueByDay = [];
  for (let current = start; current <= end; current += 86400000) {
    const date = new Date(current).toISOString().slice(0, 10), paidDay = livePaid.filter(b => day(b.payment.confirmedAt || b.payment.paidAt || b.createdAt) === date);
    conversationsByDay.push({ date, count: conversations.filter(c => day(c.createdAt || c.updatedAt) === date).length });
    revenueByDay.push({ date, amountCents: paidDay.reduce((sum, b) => sum + (b.payment.amountCents || b.quote?.totalCents || 0), 0), count: paidDay.length });
  }
  const labels = { new: 'Novo', contacted: 'Em contato', qualified: 'Qualificado', won: 'Convertido', lost: 'Perdido' };
  return { from, to, source, propertyId: filters.propertyId || 'all', metrics, conversationsByDay, revenueByDay,
    funnel: ['new', 'contacted', 'qualified', 'won', 'lost'].map(status => ({ stage: status, status, label: labels[status], count: leads.filter(l => l.status === status).length })),
    propertyBreakdown: data.properties.filter(propertyMatchesProperty => !filters.propertyId || filters.propertyId === 'all' || propertyMatchesProperty.id === filters.propertyId).map(p => ({ propertyId: p.id, name: p.name,
      conversations: conversations.filter(c => c.propertyId === p.id).length, leads: leads.filter(l => l.propertyId === p.id).length, bookings: bookings.filter(b => b.propertyId === p.id).length,
      paidBookings: livePaid.filter(b => b.propertyId === p.id).length, revenueCents: livePaid.filter(b => b.propertyId === p.id).reduce((sum, b) => sum + (b.payment.amountCents || b.quote?.totalCents || 0), 0) })) };
}

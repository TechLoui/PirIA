import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { CRM_COMMERCIAL_POLICY, normalizeCrmBillingAddress } from './crm.js';
import { BUSINESS_CATEGORIES } from './catalogue.js';
import { normalizeTenantProfile } from './profile.js';
import { assertId, failure, normalizeModules, requireSuperadmin, resolveActor } from './policy.js';

const plain = value => value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const invalid = message => failure(message, 'invalid_client_registration');
const unavailable = () => failure('Cadastro não disponível. Solicite um novo link à equipe.', 'registration_unavailable', 404);
const conflict = () => failure('Este cadastro já foi enviado. Fale com a equipe para corrigir os dados.', 'registration_already_submitted', 409);
const hash = value => createHash('sha256').update(value).digest('hex');
const canonical = value => Array.isArray(value) ? value.map(canonical) : plain(value) ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const fields = ['businessName', 'personType', 'legalName', 'document', 'contactName', 'email', 'phone', 'billingAddress', 'businessCategory', 'summary', 'website', 'instagram', 'acceptedPrivacy'];
const text = (value, label, max, optional = false) => {
  if (optional && value === undefined) return '';
  if (typeof value !== 'string' || value.length > max || /[\x00-\x1f\x7f]/.test(value) || !optional && !value.trim()) throw invalid(`Confira ${label}${optional ? '' : ' (obrigatório)'}.`);
  return value.trim();
};
const effectiveStatus = (value, now) => value.status === 'invited' && Date.parse(value.expiresAt) <= now ? 'expired' : value.status;
const same = (one, two) => typeof one === 'string' && typeof two === 'string' && /^[a-f0-9]{64}$/.test(one) && /^[a-f0-9]{64}$/.test(two) && timingSafeEqual(Buffer.from(one, 'hex'), Buffer.from(two, 'hex'));
const tokenId = token => {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token) || Buffer.from(token, 'base64url').length !== 32 || Buffer.from(token, 'base64url').toString('base64url') !== token) throw unavailable();
  return hash(token);
};
const context = registration => ({ tenantId: registration.tenantId, kind: 'payments', provider: 'client-registration', environment: 'sandbox', version: registration.submissionVersion });
const publicInvitation = (value, at) => ({ id: value.id, businessName: value.businessName, status: effectiveStatus(value, at), expiresAt: value.expiresAt });
const adminInvitation = (value, at) => ({ ...publicInvitation(value, at), tenantId: value.tenantId, prospectId: value.prospectId,
  createdAt: value.createdAt, updatedAt: value.updatedAt, createdBy: value.createdBy, submittedAt: value.submittedAt, approvedAt: value.approvedAt,
  revokedAt: value.revokedAt, documentMasked: value.documentMasked, accessStatus: value.status === 'approved' ? 'pending_access' : 'not_created' });

export function documentOf(value, personType) {
  if (typeof value !== 'string' || value.length > 32 || (personType === 'pf' ? /[^\d.\-/\s]/ : /[^A-Za-z\d.\-/\s]/).test(value)) throw invalid('Informe um CPF ou CNPJ válido.');
  const document = value.replace(/[.\-/\s]/g, '').toUpperCase(), pf = personType === 'pf';
  if (!(pf ? /^\d{11}$/ : /^[A-Z\d]{12}\d{2}$/).test(document) || /^(\d)\1+$/.test(document)) throw invalid('Informe um CPF ou CNPJ válido.');
  const calculate = weights => { const remainder = weights.reduce((sum, weight, index) => sum + (document.charCodeAt(index) - 48) * weight, 0) % 11; return remainder < 2 ? 0 : 11 - remainder; };
  const first = pf ? [10,9,8,7,6,5,4,3,2] : [5,4,3,2,9,8,7,6,5,4,3,2];
  const second = pf ? [11,10,9,8,7,6,5,4,3,2] : [6,5,4,3,2,9,8,7,6,5,4,3,2];
  if (calculate(first) !== Number(document.at(-2)) || calculate(second) !== Number(document.at(-1))) throw invalid('Informe um CPF ou CNPJ válido.');
  return document;
}

export function normalizeClientRegistration(raw, tenantId) {
  if (!plain(raw) || Object.keys(raw).some(key => !fields.includes(key)) || raw.acceptedPrivacy !== true) throw invalid('Preencha os dados solicitados e confirme a ciência sobre o uso dos dados para o cadastro.');
  if (!['pf', 'pj'].includes(raw.personType)) throw invalid('Selecione pessoa física ou jurídica.');
  const businessName = text(raw.businessName, 'o nome do negócio', 160);
  const legalName = text(raw.legalName, 'o nome ou razão social', 80), contactName = text(raw.contactName, 'o nome do responsável', 120);
  const email = text(raw.email, 'o e-mail', 80).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw invalid('Informe um e-mail válido.');
  const phoneRaw = text(raw.phone, 'o WhatsApp', 32);
  if (/[^\d+().\s-]/.test(phoneRaw)) throw invalid('Informe um WhatsApp brasileiro com DDD.');
  let phone = phoneRaw.replace(/\D/g, '');
  if (phoneRaw.startsWith('+') && !/^55\d{10,11}$/.test(phone)) throw invalid('Informe um WhatsApp brasileiro com DDD.');
  if (/^\d{10,11}$/.test(phone)) phone = '55' + phone;
  if (!/^55[1-9]\d\d{8,9}$/.test(phone)) throw invalid('Informe um WhatsApp brasileiro com DDD.');
  const billingAddress = normalizeCrmBillingAddress(raw.billingAddress);
  const limits = { street: 100, number: 10, district: 80, city: 80, state: 2, zipcode: 8, complement: 50 };
  if (Object.entries(limits).some(([key, max]) => billingAddress[key].length > max || key !== 'complement' && !billingAddress[key])) throw invalid('Preencha o endereço de cobrança completo, com UF e CEP.');
  const businessCategory = text(raw.businessCategory, 'a categoria do negócio', 30);
  const document = documentOf(raw.document, raw.personType);
  const profile = normalizeTenantProfile({ businessName, businessCategory, summary: text(raw.summary, 'a apresentação', 2400, true), website: text(raw.website, 'o site', 2048, true), instagram: text(raw.instagram, 'o Instagram', 2048, true), phone, whatsapp: phone }, tenantId);
  return { businessName, personType: raw.personType, legalName, document, contactName, email, phone, billingAddress,
    businessCategory: profile.businessCategory, summary: profile.summary, website: profile.website, instagram: profile.instagram, acceptedPrivacy: true };
}

/** No account, partnership, invoice, subscription or message is created by public submission. */
export function createClientRegistrationService({ repository, vault, publicUrl, now = Date.now, phoneVerification, onSubmitted, onApproved } = {}) {
  let base;
  try { base = new URL(publicUrl); } catch { throw Error('Configure o endereço público do cadastro.'); }
  if (base.username || base.password || base.protocol !== 'https:' && !(base.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname))) throw Error('O cadastro público exige HTTPS.');
  const admin = async actor => { const user = await resolveActor(repository, actor); requireSuperadmin(user); return user; };
  const storage = () => { if (!['getClientRegistration','listClientRegistrations','createClientRegistration','updateClientRegistration','approveClientRegistration'].every(method => typeof repository?.[method] === 'function')) throw failure('Persistência do cadastro indisponível.', 'registration_storage_unavailable', 503); };
  const policy = () => ({ ...CRM_COMMERCIAL_POLICY });
  const timestamp = () => new Date(now()).toISOString();
  const audit = (user, value, action) => repository.appendAudit({ actorUid: user.uid, tenantId: value.tenantId, registrationId: value.id, action, at: timestamp() });
  const getAdminRecord = async id => { assertId(id, 'Cadastro'); const value = await repository.getClientRegistration(id); if (!value) throw unavailable(); return value; };
  const open = value => {
    if (!value.sealedSubmission || !value.submissionVersion) throw failure('Este cadastro ainda não foi enviado.', 'registration_not_submitted', 409);
    return vault.open(value.sealedSubmission, context(value));
  };
  const forToken = async token => {
    storage(); const id = tokenId(token), value = await repository.getClientRegistration(id);
    if (!value || !same(value.tokenHash, id)) throw unavailable();
    return value;
  };
  return {
    async createAdmin(actor, raw) {
      const user = await admin(actor); storage();
      if (!plain(raw) || Object.keys(raw).some(key => !['businessName','prospectId','expiresInDays','merchantOnboardingId'].includes(key))) throw invalid('Informe somente nome, prospecção e validade do convite.');
      const expiresInDays = raw.expiresInDays ?? 14;
      if (!Number.isInteger(expiresInDays) || expiresInDays < 1 || expiresInDays > 30) throw invalid('A validade deve ser de 1 a 30 dias.');
      const prospectId = raw.prospectId ? assertId(raw.prospectId, 'Contato') : '';
      const prospect = prospectId ? await repository.getCrmProspect(prospectId) : null;
      if (prospectId && !prospect) throw failure('Contato em prospecção não encontrado.', 'crm_prospect_not_found', 404);
      const merchant=raw.merchantOnboardingId?await repository.getPlatformCommunicationRecord('settings',assertId(raw.merchantOnboardingId)):null;
      if(raw.merchantOnboardingId&&(!merchant||merchant.kind!=='merchant-onboarding'||merchant.status!=='review'||merchant.prospectId!==prospectId||await repository.getTenant(merchant.tenantId)))throw invalid('Confira o cadastro comercial antes de liberar o formulário.');
      const businessName = text(raw.businessName ?? prospect?.name, 'o nome do negócio', 160);
      if (businessName.length < 2) throw invalid('Informe o nome do negócio.');
      const token = randomBytes(32).toString('base64url'), id = tokenId(token), at = timestamp();
      const value = { id, tokenHash: id, tenantId: merchant?.tenantId||randomUUID(), prospectId, businessName, status: 'invited', expiresAt: new Date(now() + expiresInDays * 86400000).toISOString(), createdAt: at, updatedAt: at, createdBy: user.uid,
        submittedAt: '', approvedAt: '', approvedBy: '', revokedAt: '', revokedBy: '', submissionVersion: '', sealedSubmission: null, submissionDigest: '', documentMasked: '',...(phoneVerification?{phoneVerificationRequired:true}:{}) };
      const saved = await repository.createClientRegistration(value, { actorUid: user.uid });
      await audit(user, saved, 'client_registration.created');
      const url = new URL('/cadastro/', base); url.hash = 'convite=' + token;
      return { invitation: adminInvitation(saved, now()), registrationUrl: url.href };
    },
    async listAdmin(actor) {
      await admin(actor); storage(); const values = await repository.listClientRegistrations();
      if (values.length > 500) throw failure('Este volume exige paginação antes da consulta.', 'PAGINATION_REQUIRED', 503);
      return { invitations: values.map(value => adminInvitation(value, now())).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id)), commercialPolicy: policy() };
    },
    async getAdmin(actor, id) {
      await admin(actor); storage(); const value = await getAdminRecord(id);
      const payload = value.sealedSubmission ? open(value) : null;
      const { document: omitted, ...submission } = payload || {};
      return { invitation: adminInvitation(value, now()), ...(payload ? { submission: { ...submission, documentMasked: value.documentMasked, documentConfigured: true } } : {}), commercialPolicy: policy() };
    },
    async getPublic(token) {
      const value = await forToken(token);
      return { invitation: publicInvitation(value, now()), commercialPolicy: policy(), categories: BUSINESS_CATEGORIES.map(value => ({ ...value })),...(phoneVerification?{phoneVerificationRequired:true}:{}) };
    },
    async submitPublic(token, raw) {
      const first = await forToken(token), id = first.id;
      const payload = normalizeClientRegistration(raw, first.tenantId);
      const digest = createHmac('sha256', token).update(JSON.stringify(canonical(payload))).digest('hex');
      if(phoneVerification&&first.status==='invited')try{payload._verifiedPhone=await phoneVerification.requireVerified(first,payload.phone);}catch(error){if(first.phoneVerificationRequired===true||error?.code!=='REGISTRATION_PHONE_REQUIRED')throw error;}
      const saved = await repository.updateClientRegistration(id, previous => {
        if (!previous || !same(previous.tokenHash, tokenId(token))) throw unavailable();
        if (previous.status === 'revoked') throw unavailable();
        if (['submitted', 'approved'].includes(previous.status)) {
          if (!same(previous.submissionDigest, digest)) throw conflict();
          return previous;
        }
        if (previous.status !== 'invited') throw unavailable();
        if (Date.parse(previous.expiresAt) <= now()) throw failure('Este link expirou. Solicite um novo link à equipe.', 'registration_expired', 410);
        const at = timestamp(), version = randomUUID();
        const sealedSubmission = vault.seal(payload, context({ ...previous, submissionVersion: version }));
        return { ...previous, businessName: payload.businessName, status: 'submitted', submittedAt: at, updatedAt: at, submissionVersion: version, sealedSubmission, submissionDigest: digest,
          documentMasked: (payload.personType === 'pf' ? '***.***.***-' : '**.***.***/****-') + payload.document.slice(-2) };
      });
      if(onSubmitted&&saved.status==='submitted'&&(!phoneVerification||open(saved)._verifiedPhone))await onSubmitted(saved);
      return { invitation: publicInvitation(onSubmitted?await repository.getClientRegistration(saved.id):saved, now()), received: true };
    },
    async revokeAdmin(actor, id, raw) {
      const user = await admin(actor); storage(); assertId(id, 'Cadastro');
      if (!plain(raw) || Object.keys(raw).length !== 1 || raw.confirm !== true) throw invalid('Confirme a revogação deste link.');
      const saved = await repository.updateClientRegistration(id, previous => {
        if (!previous) throw unavailable();
        if (previous.status === 'approved') throw failure('Cadastro aprovado: gerencie o cliente pela central.', 'registration_already_approved', 409);
        if (previous.status === 'revoked') return previous;
        const at = timestamp(); return { ...previous, status: 'revoked', revokedAt: at, revokedBy: user.uid, updatedAt: at };
      }, { actorUid: user.uid });
      await audit(user, saved, 'client_registration.revoked');
      return { invitation: adminInvitation(saved, now()) };
    },
    async approveAdmin(actor, id, raw) {
      const user = await admin(actor); storage();
      if (!plain(raw) || Object.keys(raw).length !== 1 || raw.confirm !== true) throw invalid('Confirme a aprovação do cadastro.');
      const initial = await getAdminRecord(id);
      const saved = await repository.approveClientRegistration(id, { actorUid: user.uid, tenantId: initial.tenantId, build(previous) {
        if (!previous || previous.id !== initial.id || previous.tenantId !== initial.tenantId) throw unavailable();
        if (previous.status === 'approved') return { registration: previous };
        if (previous.status !== 'submitted') throw failure('O cadastro precisa estar enviado e válido para aprovação.', 'registration_not_submitted', 409);
        const payload = open(previous), at = timestamp(), tenantId = previous.tenantId;
        const mode = ({ hospedagem: 'hospedagem', gastronomia: 'gastronomia', passeios: 'experiencias', compras: 'comercio', servicos: 'servicos' })[payload.businessCategory];
        const profile = normalizeTenantProfile({ businessName: payload.businessName, businessCategory: payload.businessCategory, summary: payload.summary, website: payload.website, instagram: payload.instagram, phone: payload._verifiedPhone?'':payload.phone, whatsapp: payload._verifiedPhone?'':payload.phone }, tenantId);
        const tenant = { id: tenantId, name: payload.businessName, mode, status: 'active', modules: normalizeModules({ checkout: false }, mode), paymentProviders: [], pmsProviders: [], paymentProvider: null, paymentAccountType: null, paymentSelectionVersion: null, salesEnabled: false,
          accessStatus: 'pending_access', registrationId: previous.id,
          businessProfile: { ...profile, status: 'draft', version: randomUUID(), submittedAt: previous.submittedAt, createdAt: at, updatedAt: at, updatedBy: user.uid }, createdAt: at, updatedAt: at };
        const documentVersion = randomUUID();
        const crm = { id: tenantId, tenantId, personType: payload.personType, legalName: payload.legalName, contactName: payload.contactName, email: payload.email, phone: payload.phone, billingAddress: payload.billingAddress, stage: 'proposal', partnerStatus: 'inactive', isFeatured: false, paymentMethod: 'not_defined', nextContactDate: '', notes: '', commercialStartDate: '',
          documentMasked: previous.documentMasked, documentVersion, sealedDocument: vault.seal({ document: payload.document }, { tenantId, kind: 'payments', provider: 'crm-document', environment: 'sandbox', version: documentVersion }), createdAt: at, updatedAt: at, updatedBy: user.uid };
        return { registration: { ...previous, status: 'approved', approvedAt: at, approvedBy: user.uid, updatedAt: at }, tenant, crm };
      } });
      await audit(user, saved, 'client_registration.approved');
      const accessDelivery=onApproved?await onApproved(saved,open(saved)):undefined;
      return { invitation: adminInvitation(saved, now()), tenantId: saved.tenantId,...(accessDelivery?{accessDelivery}:{}) };
    },
  };
}

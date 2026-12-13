import { randomUUID } from 'node:crypto';
import { assertId, failure, requireSuperadmin, resolveActor } from './policy.js';
import {COMMERCIAL_TRIAL_DAYS,commercialAccess,commercialDate} from './commercial-access.js';

const fields = ['personType', 'legalName', 'document', 'contactName', 'email', 'phone', 'stage', 'partnerStatus', 'isFeatured', 'paymentMethod', 'nextContactDate', 'notes', 'billingAddress', 'commercialStartDate', 'startTrial', 'commercialPaidUntil', 'commercialPaymentNote'];
const stages = ['lead', 'contacted', 'proposal', 'active', 'paused'];
const plain = value => value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const invalid = message => failure(message, 'invalid_crm_profile');
const text = (value, label, max) => {
  if (typeof value !== 'string' || value.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) throw invalid(`Confira o campo ${label} (até ${max} caracteres).`);
  return value.trim();
};
const choice = (value, values, label) => {
  if (!values.includes(value)) throw invalid(`Selecione uma opção válida para ${label}.`);
  return value;
};
export const CRM_COMMERCIAL_POLICY = Object.freeze({ currency: 'BRL', billingInterval: 'monthly', generalAmountCents: 6000, personAmountCents: 3000, introductoryMonths: 12, clickBillingEnabled: false });
const validCommercialDate = value => value === '' || typeof value === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
export function crmCommercialTerms(personType, startDate = '', at = Date.now()) {
  if (!validCommercialDate(startDate)) throw invalid('Informe uma data válida de início comercial.');
  let reviewDate = '';
  if (startDate) {
    const [year, month, day] = startDate.split('-').map(Number), lastDay = new Date(Date.UTC(year + 1, month, 0)).getUTCDate();
    reviewDate = `${year + 1}-${String(month).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`;
  }
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(at)).map(part => [part.type, part.value]));
  const today = `${parts.year}-${parts.month}-${parts.day}`;
  return { amountCents: personType === 'pf' ? 3000 : 6000, interval: 'monthly', introductoryMonths: 12, startDate, reviewDate, reviewRequired: Boolean(reviewDate && reviewDate <= today), clickBillingEnabled: false };
}
const emptyAddress = () => ({ street: '', number: '', district: '', city: '', state: '', zipcode: '', complement: '' });
export function normalizeCrmBillingAddress(raw) {
  if (raw === null) return emptyAddress();
  const limits = { street: 120, number: 20, district: 80, city: 100, state: 2, zipcode: 10, complement: 80 };
  if (!plain(raw) || Object.keys(raw).some(key => !Object.hasOwn(limits, key))) throw invalid('Confira o endereço de cobrança.');
  const address = emptyAddress();
  for (const [key, max] of Object.entries(limits)) if (raw[key] !== undefined) address[key] = text(raw[key], 'endereço de cobrança', max);
  address.state = address.state.toUpperCase();
  if (address.state && !['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'].includes(address.state)) throw invalid('Selecione uma UF brasileira válida.');
  if (address.zipcode && !/^\d{5}-?\d{3}$/.test(address.zipcode)) throw invalid('Informe o CEP com oito dígitos.');
  address.zipcode = address.zipcode.replace('-', '');
  return address;
}

function validDocument(value, personType) {
  if (typeof value !== 'string' || value.length > 32 || (personType === 'pf' ? /[^\d.\-/\s]/ : /[^A-Za-z\d.\-/\s]/).test(value)) throw invalid('Informe um CPF ou CNPJ válido para o tipo de pessoa selecionado.');
  const digits = value.replace(/[.\-/\s]/g, '').toUpperCase(), length = personType === 'pf' ? 11 : 14;
  if (!(personType === 'pf' ? /^\d{11}$/ : /^[A-Z\d]{12}\d{2}$/).test(digits) || /^(\d)\1+$/.test(digits)) throw invalid('Informe um CPF ou CNPJ válido para o tipo de pessoa selecionado.');
  const calculate = weights => {
    // Receita's numeric and alphanumeric CNPJs share the ASCII-minus-48 calculation.
    const sum = weights.reduce((total, weight, index) => total + (digits.charCodeAt(index) - 48) * weight, 0);
    const remainder = sum % 11;
    return remainder < 2 ? 0 : 11 - remainder;
  };
  const first = personType === 'pf' ? [10, 9, 8, 7, 6, 5, 4, 3, 2] : [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const second = personType === 'pf' ? [11, 10, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  if (calculate(first) !== Number(digits[length - 2]) || calculate(second) !== Number(digits[length - 1])) throw invalid('Informe um CPF ou CNPJ válido para o tipo de pessoa selecionado.');
  return digits;
}

const defaults = tenant => ({ id: tenant.id, tenantId: tenant.id, personType: 'pj', legalName: tenant.name || '', contactName: '', email: '', phone: '', stage: 'lead', partnerStatus: 'inactive', isFeatured: false, paymentMethod: 'not_defined', nextContactDate: '', notes: '', commercialStartDate: '', billingAddress: emptyAddress(), documentMasked: '', documentVersion: '', sealedDocument: null, createdAt: '', updatedAt: '' });
const output = (value, tenant, at, subscription) => Object.fromEntries(Object.entries({
  id: tenant.id, tenantId: tenant.id, tenantName: tenant.name || '', personType: value.personType,
  legalName: value.legalName, documentMasked: value.documentMasked, documentConfigured: Boolean(value.sealedDocument),
  contactName: value.contactName, email: value.email, phone: value.phone, stage: value.stage,
  partnerStatus: value.partnerStatus, isFeatured: value.isFeatured, paymentMethod: value.paymentMethod,
  nextContactDate: value.nextContactDate, notes: value.notes, billingAddress: value.billingAddress ? normalizeCrmBillingAddress(value.billingAddress) : emptyAddress(), updatedAt: value.updatedAt,
  commercialStartDate: value.commercialStartDate || '', commercialTerms: crmCommercialTerms(value.personType, value.commercialStartDate || '', at),
  trialStartedAt:value.trialStartedAt||'',trialEndsAt:value.trialEndsAt||'',trialDays:COMMERCIAL_TRIAL_DAYS,commercialPaidUntil:value.commercialPaidUntil||'',commercialPaymentNote:value.commercialPaymentNote||'',commercialAccess:commercialAccess({...value,subscription},at),
}));

export function createTenantCrmService({ repository, vault, now = Date.now }) {
  const admin = async actor => { const user = await resolveActor(repository, actor); requireSuperadmin(user); return user; };
  const tenantFor = async id => { assertId(id, 'Cliente'); const tenant = await repository.getTenant(id); if (!tenant) throw failure('Cliente não encontrado.', 'tenant_not_found', 404); return tenant; };
  const storage = () => {
    if (!repository.getTenantCrm || !repository.listTenantCrm || !repository.updateTenantCrm) throw failure('Persistência do CRM indisponível.', 'crm_storage_unavailable', 503);
  };
  return {
    async listAdmin(actor) {
      await admin(actor); storage();
      const [tenants, stored, subscriptions] = await Promise.all([repository.listTenants(), repository.listTenantCrm(),repository.listPlatformSubscriptions?.()||[]]);
      if (tenants.length > 500 || stored.length > 500) throw failure('Este volume exige paginação antes da consulta.', 'PAGINATION_REQUIRED', 503);
      const byId = new Map(stored.map(profile => [profile.tenantId, profile]));
      const payments=new Map(subscriptions.map(value=>[value.tenantId,value]));
      const profiles = tenants.map(tenant => output(byId.get(tenant.id) || defaults(tenant), tenant, now(),payments.get(tenant.id))).sort((a, b) => a.tenantName.localeCompare(b.tenantName, 'pt-BR') || a.tenantId.localeCompare(b.tenantId));
      return { profiles, commercialPolicy: { ...CRM_COMMERCIAL_POLICY }, summary: {
        total: profiles.length, configured: profiles.filter(profile => profile.updatedAt).length,
        activePartners: profiles.filter(profile => profile.partnerStatus === 'active').length,
        featured: profiles.filter(profile => profile.partnerStatus === 'active' && profile.isFeatured).length,
        byStage: Object.fromEntries(stages.map(stage => [stage, profiles.filter(profile => profile.stage === stage).length])),
      } };
    },
    async getAdmin(actor, tenantId) {
      await admin(actor); storage(); const tenant = await tenantFor(tenantId);
      return output(await repository.getTenantCrm(tenantId) || defaults(tenant), tenant, now(),await repository.getPlatformSubscription?.(tenantId));
    },
    async saveAdmin(actor, tenantId, raw) {
      const user = await admin(actor); storage(); const tenant = await tenantFor(tenantId);
      if (!plain(raw) || Object.keys(raw).some(key => !fields.includes(key))) throw invalid('Informe somente os dados solicitados no CRM.');
      const at = new Date(now()).toISOString();
      const saved = await repository.updateTenantCrm(tenantId, previous => {
        const current = previous || defaults(tenant), next = { ...current };
        if (raw.billingAddress !== undefined) next.billingAddress = normalizeCrmBillingAddress(raw.billingAddress);
        if (raw.commercialStartDate !== undefined) {
          if (!validCommercialDate(raw.commercialStartDate)) throw invalid('Informe uma data válida de início comercial.');
          next.commercialStartDate = raw.commercialStartDate;
        }
        if (raw.personType !== undefined) next.personType = choice(raw.personType, ['pf', 'pj'], 'tipo de pessoa');
        for (const [name, label, max] of [['legalName', 'nome ou razão social', 160], ['contactName', 'contato', 120], ['email', 'e-mail', 254], ['notes', 'observações', 2000]]) if (raw[name] !== undefined) next[name] = text(raw[name], label, max);
        if (next.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.email)) throw invalid('Informe um e-mail válido.');
        if (raw.phone !== undefined) {
          if (typeof raw.phone !== 'string' || raw.phone.length > 32 || /[^\d+().\s-]/.test(raw.phone)) throw invalid('Informe o telefone com DDD e 11 a 13 dígitos.');
          next.phone = raw.phone.replace(/\D/g, '');
          if (next.phone && !/^\d{11,13}$/.test(next.phone)) throw invalid('Informe o telefone com DDD e 11 a 13 dígitos.');
        }
        if (raw.stage !== undefined) next.stage = choice(raw.stage, stages, 'etapa');
        if (raw.partnerStatus !== undefined) next.partnerStatus = choice(raw.partnerStatus, ['inactive', 'active'], 'parceria');
        if(raw.startTrial!==undefined&&typeof raw.startTrial!=='boolean')throw invalid('Confirme o início da demonstração.');
        if(raw.startTrial===true){
          if(current.trialStartedAt)throw invalid('Esta empresa já recebeu o teste de 15 dias. O prazo não pode ser reiniciado.');
          if(next.partnerStatus!=='active'||tenant.status!=='active'||tenant.businessProfile?.status!=='published')throw invalid('Ative a parceria e publique o perfil revisado antes de iniciar o teste.');
          next.trialStartedAt=at;next.trialEndsAt=new Date(Date.parse(at)+COMMERCIAL_TRIAL_DAYS*86400000).toISOString();
        }
        if(raw.commercialPaidUntil!==undefined){if(raw.commercialPaidUntil!==''&&!commercialDate(raw.commercialPaidUntil))throw invalid('Informe a data até a qual o pagamento foi conferido.');next.commercialPaidUntil=raw.commercialPaidUntil;}
        if(raw.commercialPaymentNote!==undefined)next.commercialPaymentNote=text(raw.commercialPaymentNote,'comprovação administrativa do pagamento',500);
        if(next.commercialPaidUntil&&!next.commercialPaymentNote?.trim())throw invalid('Registre a referência do pagamento conferido. Marcar parceria ativa não comprova pagamento.');
        if (raw.isFeatured !== undefined) { if (typeof raw.isFeatured !== 'boolean') throw invalid('Confira a opção de destaque.'); next.isFeatured = raw.isFeatured; }
        if (next.isFeatured && next.partnerStatus !== 'active') throw invalid('O destaque exige uma parceria ativa aprovada comercialmente.');
        if (raw.paymentMethod !== undefined) next.paymentMethod = choice(raw.paymentMethod, ['boleto', 'pix', 'credit_card', 'not_defined'], 'preferência de pagamento');
        if (raw.nextContactDate !== undefined) {
          next.nextContactDate = text(raw.nextContactDate, 'próximo contato', 10);
          if (next.nextContactDate && (!/^\d{4}-\d{2}-\d{2}$/.test(next.nextContactDate) || !Number.isFinite(Date.parse(next.nextContactDate)) || new Date(next.nextContactDate).toISOString().slice(0, 10) !== next.nextContactDate)) throw invalid('Informe uma data válida para o próximo contato.');
        }
        if (Object.hasOwn(raw, 'document')) {
          if (raw.document === '') { next.sealedDocument = null; next.documentVersion = ''; next.documentMasked = ''; }
          else {
            const document = validDocument(raw.document, next.personType);
            if (!vault?.seal) throw failure('Armazenamento privado do documento indisponível.', 'crm_vault_unavailable', 503);
            next.documentVersion = randomUUID();
            // The existing vault supports integration kinds. A dedicated, non-provider
            // identity separates CRM documents from every real payment credential.
            next.sealedDocument = vault.seal({ document }, { tenantId, kind: 'payments', provider: 'crm-document', environment: 'sandbox', version: next.documentVersion });
            next.documentMasked = (next.personType === 'pf' ? '***.***.***-' : '**.***.***/****-') + document.slice(-2);
          }
        } else if (current.sealedDocument && current.personType !== next.personType) throw invalid('Ao alterar o tipo de pessoa, substitua ou remova o documento cadastrado.');
        return { ...next, createdAt: current.createdAt || at, updatedAt: at, updatedBy: user.uid };
      });
      await repository.appendAudit({ actorUid: user.uid, tenantId, action: 'tenant.crm_saved', at });
      return output(saved, tenant, now(),await repository.getPlatformSubscription?.(tenantId));
    },
  };
}

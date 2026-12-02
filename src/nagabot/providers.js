import { failure } from './policy.js';

const field = (name, label, { secret = true, required = true, multiline = false } = {}) => ({ name, label, secret, required, multiline });
const payments = [
  { id: 'asaas', label: 'Asaas', capabilities: ['pix', 'card'], documentationStatus: 'documented', fields: [field('apiKey', 'Chave de API'), field('webhookToken', 'Token do webhook', { required: false })] },
  { id: 'itau', label: 'Itaú Pix', capabilities: ['pix'], documentationStatus: 'legacy_requires_tenant_adapter', fields: [field('clientId', 'Client ID'), field('clientSecret', 'Client secret'), field('pixKey', 'Chave Pix'), field('certificatePem', 'Certificado PEM', { multiline: true }), field('privateKeyPem', 'Chave privada PEM', { multiline: true }), field('caPem', 'CA intermediária PEM', { required: false, multiline: true })] },
  { id: 'ipag', label: 'iPag', capabilities: [], documentationStatus: 'awaiting_documentation', fields: [] },
];
const pms = [
  { id: 'hospedin', label: 'Hospedin', capabilities: [], documentationStatus: 'requires_partner_contract', fields: [] },
  { id: 'artax', label: 'Artax', capabilities: ['availability', 'quote', 'reservation_create'], documentationStatus: 'legacy_requires_tenant_adapter', fields: [field('apiKey', 'Chave privada da API'), field('publicKey', 'Chave pública', { secret: false, required: false })] },
  { id: 'to_de_ferias', label: 'Tô de Férias', capabilities: [], documentationStatus: 'requires_partner_contract', fields: [] },
  { id: 'hsystem', label: 'Hsystem', capabilities: [], documentationStatus: 'requires_partner_contract', fields: [] },
];
export const PROVIDERS = Object.freeze({ payments: Object.freeze(payments), pms: Object.freeze(pms) });
export function normalizeKind(kind) { if (kind === 'payment') return 'payments'; if (!['payments', 'pms'].includes(kind)) throw failure('Tipo de integração inválido.', 'invalid_integration_kind'); return kind; }
export function getProvider(kind, id) {
  const provider = PROVIDERS[normalizeKind(kind) === 'payments' ? 'payments' : 'pms'].find(item => item.id === id);
  if (!provider) throw failure('Provedor não disponível.', 'invalid_provider');
  return provider;
}
export const providerCatalog = () => structuredClone(PROVIDERS);

export function validateCredentials(provider, raw) {
  if (!provider.fields.length) throw failure('O contrato deste provedor está pendente de documentação e homologação.', 'provider_contract_pending', 409);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).some(key => !provider.fields.some(field => field.name === key))) throw failure('Informe somente as credenciais solicitadas pelo provedor.', 'invalid_credentials');
  const result = {};
  for (const spec of provider.fields) {
    const value = raw[spec.name];
    if (value !== undefined && typeof value !== 'string') throw failure('As credenciais devem ser textos.', 'invalid_credentials');
    const cleaned = typeof value === 'string' ? value.trim() : '';
    if (spec.required && !cleaned || cleaned.length > (spec.multiline ? 20000 : 4000) || /\x00/.test(cleaned)) throw failure(`Confira o campo ${spec.label}.`, 'invalid_credentials');
    if (cleaned) result[spec.name] = cleaned;
  }
  return result;
}

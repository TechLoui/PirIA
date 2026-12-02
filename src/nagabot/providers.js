import { failure } from './policy.js';

const field = (name, label, { secret = true, required = true, multiline = false } = {}) => ({ name, label, secret, required, multiline });
const payments = [
  { id: 'asaas', label: 'Asaas', released: true, environments: ['sandbox', 'production'], capabilities: ['pix', 'card'], documentationStatus: 'documented', fields: [field('apiKey', 'Chave de API'), field('webhookToken', 'Token do webhook', { required: false })],
    onboarding: { signupUrl: 'https://www.asaas.com/onboarding/createAccount?customerSignUpOriginChannel=HOME', credentialGuideUrl: 'https://docs.asaas.com/docs/chaves-de-api', developerUrl: 'https://docs.asaas.com/', accountCreationMode: 'external', apiAccountCreation: 'partner_required',
      newAccountSteps: ['Abra o cadastro oficial do Asaas.', 'Conclua os dados e a análise solicitados pelo fornecedor.', 'Volte ao Nagabot para vincular a chave de API da conta aprovada.'],
      existingAccountSteps: ['Entre na sua conta Asaas no ambiente escolhido.', 'Em Integrações > Chaves de API, crie uma chave para o Nagabot.', 'Informe a chave no formulário seguro e teste a conexão.'] } },
  { id: 'itau', label: 'Itaú Pix', released: true, environments: ['production'], capabilities: ['pix'], documentationStatus: 'documented', fields: [field('clientId', 'Client ID'), field('clientSecret', 'Client secret'), field('pixKey', 'Chave Pix'), field('certificatePem', 'Certificado PEM', { multiline: true }), field('privateKeyPem', 'Chave privada PEM', { multiline: true }), field('caPem', 'CA intermediária PEM', { required: false, multiline: true })],
    onboarding: { signupUrl: 'https://www.itau.com.br/empresas/abra-sua-conta', credentialGuideUrl: 'https://devportal.itau.com.br/guia-de-criacao-de-credencial-e-certificado', developerUrl: 'https://devportal.itau.com.br/', accountCreationMode: 'external', apiAccountCreation: 'partner_required',
      newAccountSteps: ['Abra sua conta PJ pelo canal oficial do Itaú.', 'Solicite a contratação e habilitação da API Pix Recebimentos ao responsável da conta.', 'Obtenha as credenciais e o certificado antes de voltar para vincular.'],
      existingAccountSteps: ['Solicite acesso à API Pix Recebimentos no Itaú for Developers e vincule o CNPJ da empresa.', 'Obtenha Client ID e Client Secret e a aprovação para emissão do certificado.', 'Informe certificado, chave privada e chave Pix no Nagabot. Nunca informe senha do Internet Banking.', 'Teste autenticação e leitura da API. O teste não gera cobrança.'] } },
  { id: 'ipag', label: 'iPag', released: false, environments: ['sandbox', 'production'], capabilities: ['pix', 'card'], documentationStatus: 'documented', fields: [field('apiId', 'API ID'), field('apiKey', 'API Key'), field('signatureKey', 'Chave de assinatura do callback', { required: false })],
    onboarding: { signupUrl: 'https://cadastro.ipag.com.br/', credentialGuideUrl: 'https://developers.ipag.com.br/pt-br/auth', developerUrl: 'https://developers.ipag.com.br/pt-br/quickstart', accountCreationMode: 'external', apiAccountCreation: 'partner_required',
      newAccountSteps: ['Abra o cadastro oficial iPag.', 'Conclua o credenciamento e a análise solicitados pelo fornecedor.', 'Volte para vincular API ID e API Key da conta habilitada.'],
      existingAccountSteps: ['Entre no painel iPag do ambiente escolhido.', 'No menu do seu nome, abra Minha Conta > Credenciais de integração.', 'Informe API ID e API Key no Nagabot. A chave de assinatura será necessária para os callbacks.', 'Use credenciais do ambiente correto e valide a conexão sem criar pagamento.'] } },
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

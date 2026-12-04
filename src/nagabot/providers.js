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
  { id: 'hospedin', label: 'Hospedin', environments: ['production'], verticals: ['hospedagem'], bookingModel: 'stay', integrationMode: 'api', capabilities: ['availability', 'quote', 'reservation_create', 'reservation_status'], implementedCapabilities: [], documentationStatus: 'documented_pending_adapter', fields: [field('clientId', 'Client ID da integração'), field('clientSecret', 'Client secret da integração')],
    documentation: { url: 'https://pms.hospedin.com/api/v3/docs', checkedAt: '2026-12-03', authentication: 'client_credentials_bearer', access: 'account_scoped', readiness: 'pending_adapter_and_account_validation', note: 'Credenciais criadas em Minha conta > Integrações. Tarifário e escopos precisam estar habilitados na conta.' } },
  { id: 'artax', label: 'Artax', environments: ['production'], verticals: ['hospedagem'], bookingModel: 'stay', integrationMode: 'api', capabilities: ['availability', 'quote', 'reservation_create'], implementedCapabilities: ['availability', 'quote'], documentationStatus: 'read_only_api_implemented', fields: [field('apiKey', 'Chave privada da API'), field('publicKey', 'Chave pública', { secret: false, required: false })],
    documentation: { checkedAt: '2026-12-03', readiness: 'requires_tenant_adapter', note: 'O motor Zanotto existente permanece separado. Esta plataforma exige um adaptador por cliente antes de vender.' } },
  { id: 'to_de_ferias', label: 'Tô de Férias', environments: ['production'], verticals: ['hospedagem'], bookingModel: 'stay', integrationMode: 'partner_api_or_booking_link', capabilities: [], implementedCapabilities: [], documentationStatus: 'requires_partner_contract', fields: [],
    documentation: { url: 'https://www.todeferias.com.br/', checkedAt: '2026-12-03', access: 'request_vendor_contract', readiness: 'pending_documentation_and_access', note: 'Fornecedor confirmado: portal www.todeferias.com.br. A API de parceiros não foi documentada publicamente nesta pesquisa. Solicitar contrato técnico e autorização do portal antes de integrar reservas; por enquanto, preparar o encaminhamento pelo link oficial do estabelecimento.' } },
  { id: 'hsystem', label: 'Hsystem / Hbook', environments: ['production'], verticals: ['hospedagem'], bookingModel: 'stay', integrationMode: 'partner_api_or_booking_link', capabilities: [], implementedCapabilities: [], documentationStatus: 'requires_partner_contract', fields: [],
    documentation: { url: 'https://hsystem.com.br/produtos/hbook-motor-de-reservas/', partnerUrl: 'https://hsystem.com.br/parceiros/', checkedAt: '2026-12-03', access: 'request_vendor_contract', readiness: 'pending_documentation_and_access', note: 'HBOOK é motor de reservas e HUNIT é gestor de canais. A conexão técnica depende do produto e do contrato liberados pela Hsystem.' } },
  { id: 'paytour', label: 'Paytour', environments: ['production'], verticals: ['experiencias'], bookingModel: 'scheduled_activity', integrationMode: 'api', capabilities: ['catalog_read', 'availability', 'quote', 'reservation_create', 'reservation_status'], implementedCapabilities: ['authenticate', 'catalog_read'], documentationStatus: 'documented_readonly_adapter', fields: [field('appKey', 'App key'), field('appSecret', 'App secret'), field('storeId', 'ID da loja Paytour', { secret: false })],
    documentation: { url: 'https://admin.paytour.com.br/apiv2doc', checkedAt: '2026-12-03', authentication: 'application_basic_then_bearer', access: 'store_scoped', readiness: 'pending_sales_implementation_and_homologation', note: 'Teste de conexão autentica e lê uma página mínima. Venda exige datas, horários, faixas e formulários do fornecedor; preço de vitrine não comprova cotação final.' } },
  { id: 'cloudbeds', label: 'Cloudbeds', verticals: ['hospedagem'], bookingModel: 'stay', integrationMode: 'partner_api', capabilities: ['availability', 'quote', 'reservation_create', 'reservation_status', 'reservation_cancel'], implementedCapabilities: [], documentationStatus: 'documented_requires_certification', fields: [],
    documentation: { url: 'https://developers.cloudbeds.com/reference/about-pms-api', partnerUrl: 'https://developers.cloudbeds.com/docs/integration-guide', checkedAt: '2026-12-03', authentication: 'scoped_api_key_or_oauth2_contract', access: 'property_or_certified_partner', readiness: 'pending_adapter_and_certification', note: 'Documentação pública e ambiente de teste disponíveis. Aplicação para vários hotéis depende do processo de parceiro, autorização de cada propriedade e certificação.' } },
  { id: 'omnibees', label: 'Omnibees / BeeConnect', verticals: ['hospedagem'], bookingModel: 'stay', integrationMode: 'partner_api', capabilities: [], implementedCapabilities: [], documentationStatus: 'requires_partner_contract', fields: [],
    documentation: { url: 'https://omnibees.com/solucao/beeconnect-api/', checkedAt: '2026-12-03', access: 'request_vendor_contract', readiness: 'pending_documentation_and_access', note: 'BeeConnect integra sistemas hoteleiros ao ecossistema Omnibees. Solicitar o produto, a versão vigente e o contrato técnico corretos; não presumir endpoints ou reaproveitar credenciais de outro conector.' } },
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

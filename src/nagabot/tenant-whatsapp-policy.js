import { failure } from './policy.js';

export const BUSINESS_ACCOUNT_RECORD = 'business-account';

// This records the responsible person's declaration; it is not Meta verification.
export async function tenantWhatsAppPolicy(repository, tid) {
  const [crm, account] = await Promise.all([
    repository.getTenantCrm(tid),
    repository.getTenantWorkspaceRecord(tid, 'whatsapp-settings', BUSINESS_ACCOUNT_RECORD),
  ]);
  const partnerActive = crm?.partnerStatus === 'active';
  const businessAccountConfirmed = account?.accountType === 'whatsapp_business'
    && typeof account.confirmedBy === 'string' && Boolean(account.confirmedBy)
    && typeof account.confirmedAt === 'string' && Number.isFinite(Date.parse(account.confirmedAt));
  return { partnerActive, businessAccountRequired: true, businessAccountConfirmed,
    ...(businessAccountConfirmed ? { businessAccountConfirmedAt: account.confirmedAt } : {}) };
}

export function requirePartnerWhatsApp(policy, requireBusiness = true) {
  if (!policy.partnerActive) throw failure('A conexão do agente é liberada para parceiros ativos. Solicite a liberação à administração.', 'tenant_whatsapp_partner_required', 403);
  if (requireBusiness && !policy.businessAccountConfirmed) throw failure('Confirme no painel que o número usa o aplicativo WhatsApp Business antes de conectar o agente.', 'tenant_whatsapp_business_required', 409);
}

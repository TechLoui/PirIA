import { createHash, randomBytes } from 'node:crypto';

const key = code => 'referral-' + createHash('sha256').update(code).digest('hex');
const day = 86_400_000;
export const referralPrompt = 'Conhece outro empresário de Piri que gostaria de receber pedidos pela PirIA? Envie /indicar para compartilhar um convite ou /indicar parar para dispensar este lembrete.';
export const referralDue = (manager, now) => !manager.referralMuted && (!manager.referralAskedAt || now - Date.parse(manager.referralAskedAt) >= 60 * day);
export function referralCommand(value) {
  const text=String(value||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
  if (/^\/indicar(?: parar| ativar)?$/.test(text)) return true;
  // Keep tourist recommendations separate from invitations between business owners.
  const request=text.replace(/[.,?!:;]+/g,' ').replace(/\s+/g,' ').trim()
    .replace(/^(?:(?:ola|oi|bom dia|boa tarde|boa noite|piria|sou (?:um |uma )?parceir[oa](?: (?:do piritur|da piria))?|ja sou parceir[oa]) )+/,'');
  if (/^(?:como (?:eu )?(?:gero|consigo|pego|crio|compartilho) |(?:quero |me )?(?:manda|mande|enviar|gerar|compartilhar) )(?:(?:um|o|meu) )?(?:link de indicacao|convite de parceiro)$/.test(request))return true;
  return /^(?:(?:quero|gostaria de|posso|como (?:eu )?(?:faco (?:pra|para)|posso|consigo)) (?:indicar|convidar)|como (?:eu )?(?:indico|convido)|indicar|convidar) (?:um |uma |outra |outro )?(?:empresari[oa]|parceir[oa]|empresa|negocio|comerciante)(?: (?:para|pra|pro|ao|no|na) (?:a |o )?(?:piria|piritur|piri tur|ser parceir[oa]))?(?: por favor)?$/.test(request);
}
export const referralCode = text => /^quero ser parceiro\s+ref-([a-f0-9]{24})$/.exec(text)?.[1];

// The sender shares only an opaque invitation. No third-party phone or
// relationship is recorded until the recipient initiates their own signup.
export async function issueReferral(repository, manager, now) {
  const code = randomBytes(12).toString('hex'), id = key(code);
  await repository.updatePlatformCommunicationRecord('settings', id, () => ({
    id, kind: 'partner-referral', managerId: manager.id, tenantId: manager.tenantId,
    version: manager.version, expiresAt: new Date(now + 90 * day).toISOString(),
  }));
  return 'Encaminhe este convite a quem tem um negócio em Piri. O link vale por 90 dias.\n\nConheça a PirIA! Ela apresenta sua empresa a quem visita Pirenópolis. Converse com ela para conhecer o teste de 15 dias após a revisão.\nhttps://wa.me/556292188519?text=' + encodeURIComponent('Quero ser parceiro REF-' + code);
}

export async function referralSource(repository, ref, recipientId, now) {
  if (!ref) return null;
  const row = await repository.getPlatformCommunicationRecord('settings', ref);
  if (row?.kind !== 'partner-referral' || row.managerId === recipientId || !(Date.parse(row.expiresAt) > now)) return null;
  const [manager, tenant, crm, recipient] = await Promise.all([
    repository.getPartnerManager(row.managerId), repository.getTenant(row.tenantId),
    repository.getTenantCrm(row.tenantId), repository.getPartnerManager(recipientId),
  ]);
  if (recipient?.tenantId === row.tenantId || !manager?.active || manager.tenantId !== row.tenantId || manager.version !== row.version ||
      tenant?.status !== 'active' || crm?.partnerStatus !== 'active' || tenant.businessProfile?.status !== 'published') return null;
  return {ref, tenantId: row.tenantId, name: tenant.businessProfile.businessName};
}
export const referralKey = text => referralCode(text) ? key(referralCode(text)) : null;

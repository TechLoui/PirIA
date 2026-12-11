export async function allowBusinessWhatsApp(repository, tid) {
  await repository.putTenantCrm(tid, { id: tid, tenantId: tid, personType: 'pj', legalName: '', contactName: '', email: '', phone: '', stage: 'active', partnerStatus: 'active', isFeatured: false, paymentMethod: 'not_defined', nextContactDate: '', notes: '', sealedDocument: null, documentVersion: '', documentMasked: '' });
  await repository.updateTenantWorkspaceRecord(tid, 'whatsapp-settings', 'business-account', () => ({ id: 'business-account', tenantId: tid, accountType: 'whatsapp_business', confirmedBy: 'owner', confirmedAt: '2026-12-04T12:00:00.000Z' }), { internal: true });
}

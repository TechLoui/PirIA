import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createMemoryRepository } from '../src/nagabot/repository.js';
import { createVault } from '../src/nagabot/vault.js';
import { createNagabotService } from '../src/nagabot/service.js';
import { createTenantProfileService } from '../src/nagabot/profile.js';
import { createCatalogueService } from '../src/nagabot/catalogue.js';

const draft = { businessName: 'Café do Cerrado', businessCategory: 'gastronomia', summary: 'Cafeteria com produção artesanal em Pirenópolis.', phone: '+55 62 99999-0000', website: 'https://cafe.example/', reservationUrl: 'https://reservas.example/cafe', serviceNotes: 'Orientações privadas para o atendimento.' };
async function fixture(adapters = {}) {
  const repository = createMemoryRepository();
  const service = createNagabotService({ repository, vault: createVault({ masterKey: randomBytes(32) }), adapters });
  await service.bootstrap({ uid: 'root', email: 'root@example.test' });
  const a = await service.createTenant('root', { name: 'Café A', mode: 'gastronomia' });
  const b = await service.createTenant('root', { name: 'Passeios B', mode: 'experiencias', pmsProviders: ['paytour'] });
  await service.putUser('root', 'admin-a', { email: 'admin@example.test', memberships: { [a.id]: 'admin' } });
  await service.putUser('root', 'operator-a', { email: 'op@example.test', memberships: { [a.id]: 'operator' } });
  return { repository, service, a, b, profiles: createTenantProfileService({ repository }) };
}
test('cliente gerencia somente seu briefing e envio para revisão não publica nem concede parceria', async () => {
  const { repository, service, profiles, a, b } = await fixture();
  assert.equal(await profiles.get('admin-a', a.id), null);
  const saved = await profiles.save('admin-a', a.id, draft);
  assert.equal(saved.status, 'draft'); assert.equal(saved.serviceNotes, draft.serviceNotes);
  await assert.rejects(profiles.get('admin-a', b.id), { code: 'tenant_access_denied' });
  await assert.rejects(profiles.save('operator-a', a.id, draft), { code: 'tenant_access_denied' });
  const submitted = await profiles.submit('admin-a', a.id); assert.equal(submitted.status, 'submitted');
  assert.equal((await createCatalogueService({ repository, seed: [] }).listPublic()).total, 0);
  const operatorState = JSON.stringify(await service.tenantState('operator-a', a.id));
  assert.ok(!operatorState.includes(draft.serviceNotes)); assert.ok(!operatorState.includes('businessProfile'));
  assert.equal((await service.listTenants('root')).find(t=>t.id===a.id).profileStatus, 'submitted');
});
test('alteração parcial preserva fotos e notas, reinicia revisão e rejeita campos de autoridade', async () => {
  const { profiles, a } = await fixture();
  const photo = { url: 'https://cafe.example/fachada.jpg', sourceUrl: 'https://cafe.example/', caption: 'Fachada', attribution: 'Café do Cerrado' };
  await profiles.save('admin-a', a.id, { ...draft, photos: [photo] });
  const submitted = await profiles.submit('admin-a', a.id);
  const changed = await profiles.save('admin-a', a.id, { summary: 'Novo texto informado pelo responsável do café.' });
  assert.deepEqual(changed.photos, [photo]); assert.equal(changed.serviceNotes, draft.serviceNotes);
  assert.equal(changed.status, 'draft'); assert.equal(changed.submittedAt, null); assert.notEqual(changed.version, submitted.version);
  for (const patch of [{ status: 'approved' }, { partner: true }, { tenantId: 'other' }, { publicationStatus: 'published' }, { photos: [{ ...photo, displayAllowed: true }] }, { reservationUrl: 'https://127.0.0.1/admin' }]) await assert.rejects(profiles.save('admin-a', a.id, patch));
  assert.equal((await profiles.get('admin-a', a.id)).summary, changed.summary);
});
test('perfil exige informações úteis para envio e revalida suspensão dentro da transação', async () => {
  const { profiles, service, a } = await fixture();
  await profiles.save('admin-a', a.id, { businessName: 'Café', businessCategory: 'gastronomia' });
  await assert.rejects(profiles.submit('admin-a', a.id), { code: 'invalid_business_profile' });
  await service.updateTenant('root', a.id, { status: 'suspended' });
  await assert.rejects(profiles.save('admin-a', a.id, draft), { code: 'tenant_suspended' });
});
test('reservas de experiências dispensam propriedades e autenticação não libera vendas', async () => {
  const payment = { salesReady: true, test: async()=>({ verified:true,homologated:true,capabilities:['pix','payment_status'] }), createPayment(){},getPayment(){} };
  const paytour = { salesReady: false, test: async()=>({ verified:true,homologated:false,capabilities:['authenticate','catalog_read'] }) };
  const { service, b } = await fixture({ payments:{asaas:payment},pms:{paytour} });
  assert.equal(b.modules.reservas,true); assert.equal(b.modules.propriedades,false);
  await service.updateTenant('root',b.id,{modules:{checkout:true},paymentProviders:['asaas']});
  await service.selectPaymentProvider('root',b.id,{provider:'asaas',accountType:'existing'});
  await service.saveIntegration('root',b.id,'payments','asaas',{environment:'production',credentials:{apiKey:'dummy'}});
  await service.testIntegration('root',b.id,'payments','asaas');
  await service.saveIntegration('root',b.id,'pms','paytour',{environment:'production',credentials:{appKey:'dummy-app',appSecret:'dummy-secret',storeId:'42'}});
  const check = await service.testIntegration('root',b.id,'pms','paytour'); assert.equal(check.status,'verified');
  await assert.rejects(service.enableSales('root',b.id),{code:'sales_not_ready'});
  await assert.rejects(service.updateTenant('root',b.id,{pmsProviders:['hsystem']}),{code:'provider_vertical_mismatch'});
  const hotel = await service.updateTenant('root',b.id,{mode:'hospedagem'});
  assert.deepEqual(hotel.pmsProviders,[]); assert.equal(hotel.salesEnabled,false); assert.equal(hotel.modules.propriedades,true);
});

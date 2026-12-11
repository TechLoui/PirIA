import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryRepository } from '../src/nagabot/repository.js';
import { createTenantWorkspaceService } from '../src/nagabot/tenant-workspace.js';
import { allowBusinessWhatsApp } from './helpers/tenant-business-whatsapp.js';

async function fixture(options = {}) {
  const repository = createMemoryRepository();
  const modules = Object.fromEntries(['ia', 'leads', 'atendimento', 'propriedades', 'reservas', 'whatsapp', 'relatorios'].map(key => [key, true]));
  for (const id of ['alpha', 'beta']) await repository.createTenant({ id, name: id, status: 'active', modules });
  await repository.putUser('owner', { status: 'active', memberships: { alpha: 'admin' } });
  await repository.putUser('operator', { status: 'active', memberships: { alpha: 'operator' } });
  await repository.putUser('stranger', { status: 'active', memberships: { beta: 'admin' } });
  const now = () => Date.parse('2026-12-03T15:00:00.000Z');
  return { repository, service: createTenantWorkspaceService({ repository, now, ...options }) };
}
const leadInput = { name: 'Pessoa de teste', email: 'teste@example.test', phone: '+55 62 99999-9999', notes: '', stage: 'new' };

test('pairing requires an active partner and an explicit Business declaration by the owning admin', async () => {
  let connects=0,disconnects=0;
  const {service,repository}=await fixture({whatsapp:{status:async()=>({configured:true,status:'disconnected'}),connect:async()=>{connects++;},disconnect:async()=>{disconnects++;}}});
  await assert.rejects(service.connectWhatsApp('owner','alpha',{confirm:true,businessAccount:true}),{code:'tenant_whatsapp_partner_required'});
  await allowBusinessWhatsApp(repository,'alpha');
  await assert.rejects(service.connectWhatsApp('owner','alpha',{confirm:true}),{code:'tenant_whatsapp_business_required'});
  await assert.rejects(service.connectWhatsApp('operator','alpha',{confirm:true,businessAccount:true}),{status:403});
  await assert.rejects(service.connectWhatsApp('stranger','alpha',{confirm:true,businessAccount:true}),{status:403});
  assert.equal(connects,0);
  const before=await repository.getTenantWorkspaceRecord('alpha','whatsapp-settings','business-account');
  await service.whatsappStatus('owner','alpha');
  assert.deepEqual(await repository.getTenantWorkspaceRecord('alpha','whatsapp-settings','business-account'),before);
  const result=await service.connectWhatsApp('owner','alpha',{confirm:true,businessAccount:true});
  const declaration=await repository.getTenantWorkspaceRecord('alpha','whatsapp-settings','business-account');
  assert.equal(connects,1);assert.equal(declaration.confirmedBy,'owner');assert.equal(declaration.confirmedAt,'2026-12-03T15:00:00.000Z');
  assert.equal(result.connection.policy.businessAccountConfirmed,true);
  assert.equal(await repository.getTenantWorkspaceRecord('beta','whatsapp-settings','business-account'),null);
  await repository.updateTenantCrm('alpha',previous=>({...previous,partnerStatus:'inactive'}));
  await service.connectWhatsApp('owner','alpha',{confirm:true},true);assert.equal(disconnects,1);
});

test('an enabled assistant remains operationally pending until Business pairing and partnership are ready', async () => {
  const {service,repository}=await fixture({ai:{status:()=>({configured:true})},whatsapp:{status:async()=>({configured:true,status:'connected'})}});
  await service.saveSettings('owner','alpha',{ai:{enabled:true,languages:['pt-BR'],handoffText:'Equipe',dailyLimit:20}});
  assert.equal((await service.settings('owner','alpha')).readiness.ai.ready,false);
  await allowBusinessWhatsApp(repository,'alpha');
  assert.equal((await service.settings('owner','alpha')).readiness.ai.ready,true);
});

test('tenant contacts remain private and revoked or suspended actors cannot read or write', async () => {
  const { service, repository } = await fixture(); const { lead } = await service.createLead('owner', 'alpha', leadInput);
  await assert.rejects(service.getLead('stranger', 'alpha', lead.id), { status: 403 });
  await assert.rejects(service.getLead('stranger', 'beta', lead.id), { status: 404 });
  assert.equal((await service.listLeads('stranger', 'beta')).leads.length, 0);
  await repository.putUser('owner', { status: 'active', memberships: {} });
  await assert.rejects(service.saveLead('owner', 'alpha', lead.id, { stage: 'won' }), { status: 403 });
  await repository.updateTenant('alpha', tenant => ({ ...tenant, status: 'suspended' }));
  await assert.rejects(service.listLeads('operator', 'alpha'), { code: 'tenant_suspended' });
});

test('transaction guard rereads membership after the first service access check', async () => {
  const { service, repository } = await fixture(); const original = repository.updateTenantWorkspaceRecord;
  repository.updateTenantWorkspaceRecord = async (...args) => { await repository.putUser('owner', { status: 'active', memberships: {} }); return original(...args); };
  await assert.rejects(service.createLead('owner', 'alpha', leadInput), { status: 403 });
  assert.equal((await repository.listTenantWorkspaceRecords('alpha', 'leads')).length, 0);
});

test('lead follow-up keeps append-only notes, rejects arbitrary fields and uses Sao Paulo local dates', async () => {
  const { service } = await fixture(); const { lead } = await service.createLead('owner', 'alpha', leadInput);
  const noted = await service.noteLead('operator', 'alpha', lead.id, { note: 'Retornar amanhã.', nextContactAt: '2026-12-04T10:30' });
  assert.equal(noted.lead.nextContactAt, '2026-12-04T13:30:00.000Z');
  const edited = await service.saveLead('owner', 'alpha', lead.id, { stage: 'qualified' });
  assert.equal(edited.lead.history.length, 2); assert.equal(edited.lead.history[0].note, 'Retornar amanhã.');
  await assert.rejects(service.saveLead('owner', 'alpha', lead.id, { tenantId: 'beta' }), { code: 'workspace_invalid_input' });
});

test('manual conversation replies are registered once under concurrent replays and are not external sends', async () => {
  let sends = 0; const { service } = await fixture({ whatsapp: { sendText: async () => { sends++; } } });
  const { conversation } = await service.createConversation('operator', 'alpha', { contactName: 'Visitante', phone: '', initialMessage: 'Quero conhecer Piri.' });
  const payload = { text: 'Podemos ajudar.', requestId: 'same-request-123' };
  await Promise.all([service.message('operator', 'alpha', conversation.id, payload), service.message('operator', 'alpha', conversation.id, payload)]);
  const result = await service.getConversation('owner', 'alpha', conversation.id);
  assert.equal(result.conversation.messages.length, 2); assert.equal(result.conversation.messages[1].delivery, 'recorded'); assert.equal(sends, 0);
  await assert.rejects(service.message('owner', 'alpha', conversation.id, { ...payload, text: 'Outro conteúdo' }), { code: 'request_id_conflict' });
  await service.noteConversation('owner', 'alpha', conversation.id, { note: 'Nota interna' });
  await service.closeConversation('operator', 'alpha', conversation.id, { confirm: true });
  await assert.rejects(service.message('owner', 'alpha', conversation.id, { text: 'Depois', requestId: 'different-request' }), { code: 'conversation_not_writable' });
});

test('uncertain WhatsApp delivery is kept for review and never resent by the same requestId', async () => {
  let sends = 0; const { service, repository } = await fixture({ whatsapp: { sendText: async () => { sends++; throw Error('uncertain'); } } });
  await repository.updateTenantWorkspaceRecord('alpha', 'conversations', 'chat-1', () => ({ id: 'chat-1', tenantId: 'alpha', contactName: 'Pessoa', phone: '5562999999999', channel: 'whatsapp', mode: 'human', status: 'open', messages: [], notes: [] }), { internal: true });
  const payload = { text: 'Mensagem de teste', requestId: 'external-attempt-1' };
  const results = await Promise.all([service.message('owner', 'alpha', 'chat-1', payload), service.message('owner', 'alpha', 'chat-1', payload)]);
  assert.equal(sends, 1); assert.equal((await service.getConversation('owner', 'alpha', 'chat-1')).conversation.messages[0].delivery, 'requires_review');
  assert.equal(results[0].conversation.whatsappJid, undefined);
});

test('operator cannot configure AI or accommodations; manual inventory and external booking references are explicit', async () => {
  const { service } = await fixture(); const payload = { name: 'Suíte', category: 'Casal', capacity: 2, inventory: 3, services: ['Café'] };
  await assert.rejects(service.saveProperty('operator', 'alpha', null, payload), { status: 403 });
  const { property } = await service.saveProperty('owner', 'alpha', null, payload); assert.equal(property.inventorySource, 'manual');
  const { request } = await service.createRequest('operator', 'alpha', { guestName: 'Visitante', checkIn: '2026-12-10', checkOut: '2026-12-11', guests: 2, propertyId: property.id });
  await assert.rejects(service.saveRequest('operator', 'alpha', request.id, { status: 'confirmed_externally' }), { code: 'workspace_invalid_input' });
  const saved = await service.saveRequest('operator', 'alpha', request.id, { status: 'confirmed_externally', externalReference: 'PMS-001' });
  assert.equal(saved.request.providerConfirmed, false); assert.equal((await service.listProperties('owner', 'alpha')).properties[0].inventory, 3);
  await assert.rejects(service.saveSettings('operator', 'alpha', { ai: { enabled: true, languages: ['pt-BR'], handoffText: '', dailyLimit: 20 } }), { status: 403 });
});

test('dashboard filters only its tenant and requested dates without provider, payment or AI calls', async () => {
  let providerCalls = 0; const { service } = await fixture({ ai: { status: () => ({ configured: true }), preview: () => { providerCalls++; } } });
  await service.createLead('owner', 'alpha', leadInput); await service.createLead('stranger', 'beta', leadInput);
  const result = await service.dashboard('owner', 'alpha', { from: '2026-12-01', to: '2026-12-03' });
  assert.equal(result.metrics.leads, 1); assert.equal(result.series.length, 3); assert.equal(result.readiness.booking.liveInventory, false); assert.equal(result.readiness.checkout.available, false); assert.equal(providerCalls, 0);
  assert.equal((await service.dashboard('owner', 'alpha', { from: '2026-12-04', to: '2026-12-05' })).metrics.leads, 0);
  await assert.rejects(service.dashboard('owner', 'alpha', { from: '2026-02-30', to: '2026-12-03' }), { code: 'workspace_invalid_input' });
});

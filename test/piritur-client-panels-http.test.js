import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { createNagabotApp } from '../src/nagabot/app.js';
import { createMemoryRepository } from '../src/nagabot/repository.js';
import { createVault } from '../src/nagabot/vault.js';
import { createTenantAccessIdentityAdapter } from '../src/nagabot/auth.js';
import { createMemoryTenantMediaStorage } from '../src/nagabot/adapters/tenant-media-storage.js';

const origin = 'http://localhost:8093', tokenOf = url => new URLSearchParams(new URL(url).hash.slice(1)).values().next().value;
const png = await sharp({ create: { width: 24, height: 18, channels: 3, background: '#426f53' } }).png().toBuffer();
const uploadedImage = { base64: png.toString('base64'), mime: 'image/png', caption: 'Imagem sintética de teste', attribution: 'Acervo fictício autorizado', rightsConfirmed: true };

async function fixture(t, { media = true, tenantAI, tenantWhatsApp, tenantReport } = {}) {
  const repository = createMemoryRepository(), vault = createVault({ masterKey: randomBytes(32) });
  // Only the authentication boundary is substituted. HTTP middleware and every
  // authorization decision use the real persisted users/services/repository.
  const auth = { demo: true, accessIdentity: createTenantAccessIdentityAdapter({ demo: true }), verify: async req => req.get('x-test-user') ? repository.getUser(req.get('x-test-user')) : null };
  const services = createNagabotApp({ repository, vault, auth, publicUrl: origin, catalogueOptions: { seed: [] }, tenantMediaStorage: media ? createMemoryTenantMediaStorage() : undefined, tenantAI, tenantWhatsApp, tenantReport });
  await services.service.bootstrap({ uid: 'root', email: 'root@example.test' });
  const a = await services.service.createTenant('root', { name: 'Pousada HTTP fictícia', mode: 'hospedagem' }), b = await services.service.createTenant('root', { name: 'Outro cliente HTTP', mode: 'hospedagem' });
  for (const [uid, memberships] of [['owner', { [a.id]: 'admin' }], ['operator', { [a.id]: 'operator' }], ['other', { [b.id]: 'admin' }]]) await services.service.putUser('root', uid, { email: uid + '@example.test', memberships });
  const server = services.app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = async (path, { method = 'GET', data, raw, user = 'owner', headers = {}, requestOrigin = origin } = {}) => {
    const body = raw !== undefined ? raw : data !== undefined ? JSON.stringify(data) : undefined;
    const response = await fetch(base + path, { method, headers: { Origin: requestOrigin, ...(user ? { 'X-Test-User': user } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers }, ...(body === undefined ? {} : { body }) });
    const type = response.headers.get('content-type') || '';
    return { status: response.status, headers: response.headers, data: type.includes('json') ? await response.json() : type.startsWith('image/') || type.includes('pdf') ? Buffer.from(await response.arrayBuffer()) : await response.text() };
  };
  const route = suffix => `/api/nagabot/tenants/${a.id}/${suffix}`;
  const profile = async () => (await request(route('profile'))).data.profile;
  const saveProfile = async patch => request(route('profile'), { method: 'PUT', data: { businessName: a.name, businessCategory: 'hospedagem', summary: 'Apresentação fictícia para conferir o painel HTTP.', website: 'https://example.test/pousada', serviceNotes: 'PRIVATE-BRIEF-HTTP', ...patch } });
  return { ...services, repository, a, b, route, request, profile, saveProfile };
}

test('HTTP workspace persiste contatos/conversas próprios e bloqueia origem, associação e módulos revogados', async t => {
  const f = await fixture(t), leads = f.route('workspace/leads');
  assert.equal((await f.request(leads, { user: '' })).status, 401);
  assert.equal((await f.request(leads, { user: 'other' })).status, 403);
  assert.equal((await f.request(leads, { method: 'POST', requestOrigin: 'https://attacker.example', data: { name: 'Não criar' } })).status, 403);
  const created = await f.request(leads, { method: 'POST', user: 'operator', data: { name: 'Contato de teste', email: 'visitor@example.test', stage: 'new', notes: 'Combinar horário' } });
  assert.equal(created.status, 201); const id = created.data.lead.id;
  assert.equal((await f.request(leads)).data.leads[0].name, 'Contato de teste');
  const changed = await f.request(leads + '/' + id, { method: 'PATCH', data: { stage: 'qualified' } }); assert.equal(changed.data.lead.stage, 'qualified');
  assert.equal((await f.request(`/api/nagabot/tenants/${f.b.id}/workspace/leads/${id}`, { user: 'other' })).status, 404);
  const conversation = await f.request(f.route('workspace/conversations'), { method: 'POST', data: { contactName: 'Visitante de teste', initialMessage: 'Olá', channel: 'manual' } });
  assert.equal(conversation.status, 201); const messages = f.route('workspace/conversations/' + conversation.data.conversation.id + '/messages');
  const message = { text: 'Vamos conversar.', requestId: 'http-message-1' };
  for (let attempt = 0; attempt < 2; attempt++) assert.equal((await f.request(messages, { method: 'POST', data: message })).status, 200);
  const detailed = await f.request(f.route('workspace/conversations/' + conversation.data.conversation.id)); assert.equal(detailed.data.conversation.messages.filter(value => value.role === 'operator').length, 1); assert.ok(!Object.hasOwn(detailed.data.conversation, 'receipts'));
  await f.service.updateTenant('root', f.a.id, { modules: { leads: false } });
  assert.equal((await f.request(leads)).data.code, 'module_disabled');
  await f.repository.putUser('owner', { ...(await f.repository.getUser('owner')), status: 'suspended' }); assert.equal((await f.request(f.route('workspace/conversations'))).status, 403);
});

test('HTTP acomodação/reserva têm permissões reais e confirmação externa não ativa cobrança ou inventário integrado', async t => {
  const f = await fixture(t), properties = f.route('workspace/properties');
  const raw = { name: 'Suíte fictícia', category: 'Standard', capacity: 2, inventory: 1, services: ['Café da manhã'] };
  assert.equal((await f.request(properties, { method: 'POST', data: raw, user: 'operator' })).status, 403);
  const property = await f.request(properties, { method: 'POST', data: raw }); assert.equal(property.status, 201); assert.equal(property.data.property.inventorySource, 'manual');
  const created = await f.request(f.route('workspace/requests'), { method: 'POST', user: 'operator', data: { guestName: 'Hóspede de teste', checkIn: '2026-12-10', checkOut: '2026-12-11', guests: 2, propertyId: property.data.property.id } }); assert.equal(created.status, 201); assert.equal(created.data.request.providerConfirmed, false);
  const path = f.route('workspace/requests/' + created.data.request.id);
  assert.equal((await f.request(path, { method: 'PATCH', data: { status: 'confirmed_externally' } })).status, 422);
  const confirmed = await f.request(path, { method: 'PATCH', data: { status: 'confirmed_externally', externalReference: 'EXT-TEST-123' } }); assert.equal(confirmed.status, 200); assert.equal(confirmed.data.request.providerConfirmed, false);
  assert.equal((await f.repository.getTenant(f.a.id)).salesEnabled, false); assert.deepEqual(await f.repository.listPlatformBoletos(), []);
});

test('HTTP upload confere origem e proprietário antes de analisar JSON grande; operador só consulta galeria', async t => {
  const f = await fixture(t), path = f.route('media'), broken = '{' + ' '.repeat(40 * 1024);
  for (const [options, status, code] of [[{ user: '' }, 401, 'AUTH_REQUIRED'], [{ user: 'other' }, 403, 'tenant_access_denied'], [{ user: 'operator' }, 403, 'tenant_access_denied'], [{ requestOrigin: 'https://attacker.example' }, 403, 'ORIGIN_REJECTED']]) {
    const result = await f.request(path, { ...options, method: 'POST', raw: broken }); assert.equal(result.status, status); assert.equal(result.data.code, code);
  }
  await f.saveProfile();
  const parsed = await f.request(path, { method: 'POST', raw: broken }); assert.equal(parsed.status, 400); assert.equal(parsed.data.code, 'INVALID_JSON');
  // This exceeds the ordinary 32 KiB API parser but fits the upload parser.
  const largeCaption = await f.request(path, { method: 'POST', data: { ...uploadedImage, caption: 'x'.repeat(40 * 1024), expectedVersion: (await f.profile()).version } }); assert.equal(largeCaption.status, 422); assert.equal(largeCaption.data.code, 'tenant_media_invalid');
  const tooLarge = await f.request(path, { method: 'POST', raw: JSON.stringify({ base64: 'A'.repeat(11300 * 1024) }) }); assert.equal(tooLarge.status, 413); assert.equal(tooLarge.data.code, 'BODY_TOO_LARGE');
  assert.equal((await f.request(path, { user: 'operator' })).status, 200); assert.equal((await f.request(path, { user: 'other' })).status, 403); assert.equal((await f.repository.getTenant(f.a.id)).mediaFiles, undefined);
});

test('HTTP foto permanece privada até revisão geral, publicação invalida catálogo e edição respeita versão', async t => {
  const f = await fixture(t); await f.saveProfile();
  assert.equal((await f.request('/api/piria/catalogue', { user: '' })).data.total, 0);
  const before = await f.profile(), upload = await f.request(f.route('media'), { method: 'POST', data: { ...uploadedImage, expectedVersion: before.version } });
  assert.equal(upload.status, 201); assert.equal(upload.data.photoCount, 1); const photo = upload.data.photo;
  const privatePath = f.route('media/' + photo.id + '/content'), publicPath = `/api/piria/media/${f.a.id}/${photo.id}`;
  assert.equal((await f.request(privatePath, { user: '' })).status, 401); assert.equal((await f.request(privatePath, { user: 'other' })).status, 403);
  const preview = await f.request(privatePath, { user: 'operator' }); assert.equal(preview.status, 200); assert.equal(preview.headers.get('content-type'), 'image/webp'); assert.equal(preview.headers.get('cache-control'), 'private, no-store'); assert.ok(preview.data.length > 0);
  assert.equal((await f.request(publicPath, { user: '' })).status, 404);
  assert.equal((await f.request(f.route('profile'), { method: 'PUT', data: { summary: 'Texto que não pode sobrescrever.', expectedVersion: before.version } })).status, 409);
  assert.equal((await f.request(f.route('profile/submit'), { method: 'POST', data: {} })).status, 200);
  const publication = `/api/nagabot/admin/tenants/${f.a.id}/publication`;
  assert.equal((await f.request(publication)).status, 403);
  const reviewed = await f.request(publication, { user: 'root' }); assert.equal(reviewed.status, 200); assert.equal(reviewed.data.canPublish, true); assert.ok(!JSON.stringify(reviewed.data).includes('PRIVATE-BRIEF-HTTP'));
  const body = { confirm: true, expectedVersion: reviewed.data.profileVersion };
  assert.equal((await f.request(publication, { method: 'POST', data: body, user: 'root', requestOrigin: 'https://attacker.example' })).status, 403);
  assert.equal((await f.request(publication, { method: 'POST', data: body })).status, 403);
  const published = await f.request(publication, { method: 'POST', data: body, user: 'root' }); assert.equal(published.status, 200); assert.equal(published.data.businessId, 'tenant-' + f.a.id);
  assert.equal((await f.request('/api/piria/catalogue', { user: '' })).data.total, 0, 'Publishing a profile alone does not make it a partner');
  assert.equal((await f.request(`/api/nagabot/admin/tenants/${f.a.id}/crm`, { method: 'PUT', user: 'root', data: { partnerStatus: 'active', isFeatured: false, startTrial:true } })).status, 200);
  const catalogue = await f.request('/api/piria/catalogue', { user: '' }); assert.equal(catalogue.data.total, 1); assert.equal(catalogue.data.businesses[0].photos.length, 1); assert.ok(!JSON.stringify(catalogue.data).includes('PRIVATE-BRIEF-HTTP'));
  assert.equal((await f.request(publicPath, { user: '' })).status, 200);
});

test('HTTP ativação usa token em header, exige origem/JSON e cria só a associação aprovada sem cobrança', async t => {
  const f = await fixture(t), form = await f.registrations.createAdmin('root', { businessName: 'Ativação HTTP fictícia' });
  await f.registrations.submitPublic(tokenOf(form.registrationUrl), { businessName: 'Ativação HTTP fictícia', personType: 'pf', legalName: 'Pessoa de teste', document: '52998224725', contactName: 'Responsável de teste', email: 'new-http@example.test', phone: '+55 62 99999-9999', billingAddress: { street: 'Rua de teste', number: '1', district: 'Centro', city: 'Pirenópolis', state: 'GO', zipcode: '72980000', complement: '' }, businessCategory: 'servicos', summary: 'Cadastro fictício para ativação local.', website: '', instagram: '', acceptedPrivacy: true });
  const approved = await f.registrations.approveAdmin('root', form.invitation.id, { confirm: true }), invitePath = `/api/nagabot/admin/tenants/${approved.tenantId}/access-invites`;
  assert.equal((await f.request(invitePath, { method: 'POST', data: { confirm: true } })).status, 403);
  const invite = await f.request(invitePath, { method: 'POST', data: { confirm: true }, user: 'root' }); assert.equal(invite.status, 201);
  const token = tokenOf(invite.data.activationUrl), path = '/api/piria/access-activation', headers = { 'X-Access-Token': token };
  const view = await f.request(path, { user: '', headers }); assert.equal(view.status, 200); assert.equal(view.headers.get('cache-control'), 'no-store'); assert.equal(view.data.emailMasked, 'n***@example.test'); assert.ok(!JSON.stringify(view.data).includes('new-http@example.test'));
  assert.equal((await f.request(path + '?token=' + token, { user: '', headers })).status, 422);
  const body = { password: 'SomenteTesteHTTP2027!' };
  const blocked = await f.request(path, { method: 'POST', data: body, user: '', headers, requestOrigin: 'https://attacker.example' }); assert.equal(blocked.status, 403);
  assert.equal((await f.request(path, { method: 'POST', raw: '{}', user: '', headers: { ...headers, 'Content-Type': 'text/plain' } })).status, 415);
  assert.equal((await f.request(path, { method: 'POST', raw: '{', user: '', headers })).status, 400);
  const activated = await f.request(path, { method: 'POST', data: body, user: '', headers }); assert.equal(activated.status, 200); assert.equal(activated.data.activated, true);
  const tenant = await f.repository.getTenant(approved.tenantId), user = await f.repository.getUser(tenant.accessUid); assert.equal(user.platformRole, null); assert.deepEqual(user.memberships, { [tenant.id]: 'admin' }); assert.ok(!JSON.stringify(user).includes(body.password)); assert.equal((await f.repository.listPlatformBoletos()).length, 0);
  assert.equal((await f.request('/ativar/', { user: '' })).status, 200);
});

test('HTTP indisponibilidade explícita não simula fotos, IA, WhatsApp ou PDF concluídos', async t => {
  const f = await fixture(t, { media: false }); await f.saveProfile();
  assert.equal((await f.request(f.route('media'))).data.storage.configured, false);
  const upload = await f.request(f.route('media'), { method: 'POST', data: { ...uploadedImage, expectedVersion: (await f.profile()).version } }); assert.equal(upload.status, 503); assert.equal(upload.data.code, 'tenant_media_storage_unavailable');
  const ai = await f.request(f.route('workspace/ai/preview'), { method: 'POST', data: { message: 'Olá', requestId: 'http-preview-test' } }); assert.equal(ai.status, 503); assert.equal(ai.data.code, 'tenant_ai_unavailable');
  const wa = await f.request(f.route('workspace/whatsapp')); assert.equal(wa.data.connection.configured, false); assert.equal((await f.request(f.route('workspace/whatsapp/connect'), { method: 'POST', data: { confirm: true } })).status, 503);
  assert.equal((await f.request(f.route('workspace/report.pdf'))).status, 503); assert.equal((await f.request(f.route('workspace/report.pdf'), { user: 'other' })).status, 403);
  const shell = await f.request('/', { user: '' }); assert.match(shell.data, /tenant-workspace\.js/); assert.match(shell.data, /tenant-media\.js/); assert.match(shell.headers.get('content-security-policy'), /img-src[^;]*blob:/);
});

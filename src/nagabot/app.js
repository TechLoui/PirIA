import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { fileURLToPath } from 'node:url';
import { createNagabotService } from './service.js';
import { providerCatalog } from './providers.js';
import { createCatalogueService } from './catalogue.js';
import { createGooglePlacesAdapter } from './places.js';
import { requireSuperadmin, resolveActor } from './policy.js';
import { createTenantProfileService } from './profile.js';
import { createPlatformBillingService } from './billing.js';
import { createConfiguredPublicChat } from './public-chat.js';
import { createPlatformDashboardService } from './platform-dashboard.js';
import { createTenantCrmService } from './crm.js';
import { createPlatformBoletoService } from './boletos.js';
import { createCrmProspectsService } from './crm-prospects.js';
import { createClientRegistrationService } from './client-registration.js';
import { createPlatformCommunicationsService } from './communications.js';
import { createPlatformBoletoReconciliationService, createIpagBoletoCallbackRouter } from './boleto-reconciliation.js';

const publicDir = fileURLToPath(new URL('../../public/nagabot/', import.meta.url));
export function createNagabotApp({ repository, vault, auth, adapters = {}, billingAdapter, boletoAdapter, boletoOptions = {}, callbackSignatureKey = '', whatsapp, registrationOptions = {}, communicationsOptions = {}, publicUrl, trustProxy = false, healthCacheMs = 5000, healthTimeoutMs = 5000, catalogueOptions = {}, placesAdapter = createGooglePlacesAdapter(), publicChatOptions = {} }) {
  const app = express();
  if (trustProxy) app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: { directives: { 'default-src': ["'self'"], 'img-src': ["'self'", 'data:', 'https:'], 'font-src': ["'self'"], 'script-src': ["'self'"], 'style-src': ["'self'"], 'connect-src': ["'self'"], 'upgrade-insecure-requests': null } }, referrerPolicy: { policy: 'no-referrer' } }));
  const service = createNagabotService({ repository, vault, adapters });
  const catalogue = createCatalogueService({ ...catalogueOptions, repository });
  const publicChat = createConfiguredPublicChat({ catalogue, ...publicChatOptions });
  const dashboard = createPlatformDashboardService({ repository, catalogue });
  const profiles = createTenantProfileService({ repository });
  const crm = createTenantCrmService({ repository, vault });
  const crmProspects = createCrmProspectsService({ repository });
  const boletoReconciliation = createPlatformBoletoReconciliationService({ repository, adapter: boletoAdapter, signatureKey: callbackSignatureKey });
  const boletos = createPlatformBoletoService({ ...boletoOptions, repository, vault, adapter: boletoAdapter, reconciliation: boletoReconciliation });
  const registrations = createClientRegistrationService({ repository, vault, publicUrl: registrationOptions.publicUrl || 'https://piritur.com.br', ...registrationOptions });
  const communications = createPlatformCommunicationsService({ repository, vault, whatsapp, demo: auth.demo === true, registrationPublicUrl: registrationOptions.publicUrl || 'https://piritur.com.br', ...communicationsOptions });
  const billing = repository.getPlatformSubscription && repository.updatePlatformSubscription ? createPlatformBillingService({ repository, adapter: billingAdapter }) : null;
  const billingService = () => { if (!billing) throw Object.assign(new Error('Persistência do financeiro indisponível.'), { code: 'BILLING_STORAGE_UNAVAILABLE', status: 503 }); return billing; };
  const run = fn => (req, res, next) => Promise.resolve().then(() => fn(req, res, next)).catch(next);
  app.use('/api/piria/ipag/callback', createIpagBoletoCallbackRouter({ service: boletoReconciliation }));
  const api = express.Router();
  const allowedOrigin = new URL(publicUrl).origin;
  api.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  api.use(rateLimit({ windowMs: 60_000, limit: 180, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Muitas solicitações. Aguarde um minuto.', code: 'RATE_LIMITED' } }));
  api.use(express.json({ limit: '32kb' }));
  api.use((req, res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      if (req.get('sec-fetch-site') === 'cross-site' || req.get('origin') !== allowedOrigin) return res.status(403).json({ error: 'Origem não autorizada.', code: 'ORIGIN_REJECTED' });
      if (!req.is('application/json')) return res.status(415).json({ error: 'Envie os dados como JSON.', code: 'JSON_REQUIRED' });
    }
    next();
  });
  const session = async user => ({ authenticated: Boolean(user), demo: auth.demo, ...(user ? await service.session(user.uid) : {}) });
  const loginLimit = rateLimit({ windowMs: 60_000, limit: 12, skipSuccessfulRequests: true, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Muitas tentativas. Aguarde um minuto.', code: 'LOGIN_LIMIT' } });
  api.get('/session', run(async (req, res) => res.json(await session(await auth.verify(req)))));
  api.post('/auth/demo', loginLimit, run(async (req, res) => res.json(await session(await auth.demoLogin(req, res)))));
  api.post('/auth/login', loginLimit, run(async (req, res) => res.json(await session(await auth.login(req, res)))));
  api.post('/auth/logout', run(async (req, res) => { await auth.logout(req, res); res.json({ authenticated: false, demo: auth.demo }); }));
  api.use(run(async (req, res, next) => { req.actor = await auth.verify(req); if (!req.actor) return res.status(401).json({ error: 'Entre para continuar.', code: 'AUTH_REQUIRED' }); next(); }));
  api.get('/providers', run(async (_req, res) => res.json({ providers: providerCatalog() })));
  api.get('/admin/tenants', run(async (req, res) => res.json({ tenants: await service.listTenants(req.actor) })));
  api.post('/admin/tenants', run(async (req, res) => res.status(201).json({ tenant: await service.createTenant(req.actor, req.body) })));
  api.patch('/admin/tenants/:id', run(async (req, res) => res.json({ tenant: await service.updateTenant(req.actor, req.params.id, req.body) })));
  api.get('/admin/crm', run(async (req, res) => res.json(await crm.listAdmin(req.actor))));
  api.get('/admin/crm/prospects', run(async (req, res) => res.json(await crmProspects.listAdmin(req.actor))));
  api.get('/admin/crm/prospects/:id', run(async (req, res) => res.json({ prospect: await crmProspects.getAdmin(req.actor, req.params.id) })));
  api.post('/admin/crm/prospects', run(async (req, res) => res.status(201).json({ prospect: await crmProspects.createAdmin(req.actor, req.body) })));
  api.post('/admin/crm/prospects/import-initial', run(async (req, res) => res.json(await crmProspects.importInitialAdmin(req.actor, req.body))));
  api.put('/admin/crm/prospects/:id', run(async (req, res) => res.json({ prospect: await crmProspects.saveAdmin(req.actor, req.params.id, req.body) })));
  api.post('/admin/crm/prospects/:id/contacts', run(async (req, res) => res.json({ prospect: await crmProspects.registerContactAdmin(req.actor, req.params.id, req.body) })));
  api.get('/admin/tenants/:id/crm', run(async (req, res) => res.json({ profile: await crm.getAdmin(req.actor, req.params.id) })));
  api.put('/admin/tenants/:id/crm', run(async (req, res) => res.json({ profile: await crm.saveAdmin(req.actor, req.params.id, req.body) })));
  api.get('/admin/boletos', run(async (req, res) => res.json(await boletos.listAdmin(req.actor))));
  api.post('/admin/tenants/:id/boletos/:boletoId/sync', run(async (req, res) => { if (Object.keys(req.body || {}).length) return res.status(422).json({ code: 'INVALID_INPUT', error: 'A consulta não recebe dados adicionais.' }); res.json({ boleto: await boletoReconciliation.syncAdmin(req.actor, req.params.id, req.params.boletoId) }); }));
  api.get('/admin/registration-invites', run(async (req, res) => res.json(await registrations.listAdmin(req.actor))));
  api.post('/admin/registration-invites', run(async (req, res) => res.status(201).json(await registrations.createAdmin(req.actor, req.body))));
  api.get('/admin/registration-invites/:id', run(async (req, res) => res.json(await registrations.getAdmin(req.actor, req.params.id))));
  api.post('/admin/registration-invites/:id/revoke', run(async (req, res) => res.json(await registrations.revokeAdmin(req.actor, req.params.id, req.body))));
  api.post('/admin/registration-invites/:id/approve', run(async (req, res) => res.json(await registrations.approveAdmin(req.actor, req.params.id, req.body))));
  api.get('/admin/communications/state', run(async (req, res) => res.json(await communications.stateAdmin(req.actor))));
  api.post('/admin/communications/connection/connect', run(async (req, res) => res.json(await communications.connectAdmin(req.actor, req.body))));
  api.post('/admin/communications/connection/disconnect', run(async (req, res) => res.json(await communications.disconnectAdmin(req.actor, req.body))));
  api.put('/admin/communications/templates/:id', run(async (req, res) => res.json(await communications.saveTemplateAdmin(req.actor, req.params.id, req.body))));
  api.post('/admin/communications/preview', run(async (req, res) => res.json(await communications.previewAdmin(req.actor, req.body))));
  api.post('/admin/communications/queue', run(async (req, res) => res.json(await communications.queueAdmin(req.actor, req.body))));
  api.post('/admin/communications/queue/:id/send', run(async (req, res) => res.json(await communications.sendAdmin(req.actor, req.params.id, req.body))));
  api.post('/admin/communications/queue/:id/cancel', run(async (req, res) => res.json(await communications.cancelAdmin(req.actor, req.params.id, req.body))));
  api.get('/admin/tenants/:id/boletos', run(async (req, res) => res.json(await boletos.listAdmin(req.actor, req.params.id))));
  api.post('/admin/tenants/:id/boletos/preview', run(async (req, res) => res.json(await boletos.previewAdmin(req.actor, req.params.id, req.body))));
  api.post('/admin/tenants/:id/boletos/:previewId/issue', run(async (req, res) => res.json({ boleto: await boletos.issueAdmin(req.actor, req.params.id, req.params.previewId, req.body) })));
  api.get('/admin/users', run(async (req, res) => res.json({ users: await service.listUsers(req.actor) })));
  api.get('/admin/dashboard', run(async (req, res) => res.json(await dashboard.getAdmin(req.actor, req.query))));
  api.get('/admin/billing', run(async (req, res) => res.json(await billingService().listAdmin(req.actor))));
  api.put('/admin/tenants/:id/billing', run(async (req, res) => res.json({ subscription: await billingService().saveSubscriptionAdmin(req.actor, req.params.id, req.body) })));
  api.post('/admin/tenants/:id/billing/sync', run(async (req, res) => res.json({ subscription: await billingService().syncAdmin(req.actor, req.params.id) })));
  api.get('/admin/catalogue/providers/google-places', run(async (req, res) => { requireSuperadmin(await resolveActor(repository, req.actor)); res.json({ provider: placesAdapter.status() }); }));
  api.post('/admin/catalogue/providers/google-places/search', run(async (req, res) => { requireSuperadmin(await resolveActor(repository, req.actor)); res.json(await placesAdapter.search(req.body)); }));
  api.get('/admin/catalogue', run(async (req, res) => res.json(await catalogue.listAdmin(req.actor, req.query))));
  api.get('/admin/catalogue/summary', run(async (req, res) => res.json(await catalogue.summaryAdmin(req.actor))));
  api.get('/admin/catalogue/:id', run(async (req, res) => res.json({ business: await catalogue.getAdmin(req.actor, req.params.id) })));
  api.put('/admin/catalogue/:id', run(async (req, res) => res.json({ business: await catalogue.save(req.actor, req.params.id, req.body) })));
  api.put('/admin/users/:uid', run(async (req, res) => {
    // Provision access for an existing Firebase UID only; never create credentials here.
    if (req.actor.platformRole !== 'superadmin') return res.status(403).json({ error: 'Esta ação exige o administrador geral.', code: 'superadmin_required' });
    if (!auth.demo && auth.assertUserExists) await auth.assertUserExists(req.params.uid, req.body?.email);
    res.json({ user: await service.putUser(req.actor, req.params.uid, req.body) });
  }));
  api.get('/tenants/:id/state', run(async (req, res) => res.json(await service.tenantState(req.actor, req.params.id))));
  api.get('/tenants/:id/profile', run(async (req, res) => res.json({ profile: await profiles.get(req.actor, req.params.id) })));
  api.put('/tenants/:id/profile', run(async (req, res) => res.json({ profile: await profiles.save(req.actor, req.params.id, req.body) })));
  api.post('/tenants/:id/profile/submit', run(async (req, res) => res.json({ profile: await profiles.submit(req.actor, req.params.id) })));
  api.get('/tenants/:id/billing', run(async (req, res) => res.json({ subscription: await billingService().getTenant(req.actor, req.params.id) })));
  api.get('/tenants/:id/payments/onboarding', run(async (req, res) => res.json(await service.paymentOnboarding(req.actor, req.params.id))));
  api.post('/tenants/:id/payments/provider', run(async (req, res) => res.json(await service.selectPaymentProvider(req.actor, req.params.id, req.body))));
  api.put('/tenants/:id/integrations/:kind/:provider', run(async (req, res) => res.json({ integration: await service.saveIntegration(req.actor, req.params.id, req.params.kind, req.params.provider, req.body) })));
  api.post('/tenants/:id/integrations/:kind/:provider/test', run(async (req, res) => res.json({ integration: await service.testIntegration(req.actor, req.params.id, req.params.kind, req.params.provider) })));
  api.post('/tenants/:id/sales/enable', run(async (req, res) => res.json({ tenant: await service.enableSales(req.actor, req.params.id) })));
  api.use((_req, res) => res.status(404).json({ error: 'Recurso não disponível nesta etapa do PirIA.', code: 'NOT_IMPLEMENTED' }));
  app.use('/api/nagabot', api);
  const publicCatalogue = express.Router();
  publicCatalogue.use(rateLimit({ windowMs: 60_000, limit: 90, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Aguarde um instante antes de consultar novamente.', code: 'RATE_LIMITED' } }));
  const registrationOrigins = new Set(['https://piritur.com.br', 'http://localhost:8086', allowedOrigin, new URL(registrationOptions.publicUrl || 'https://piritur.com.br').origin]);
  const registrationToken = req => { if (Object.keys(req.query).length) throw Object.assign(new Error('Use o link de cadastro recebido.'), { status: 422, code: 'registration_invalid' }); return req.get('x-registration-token'); };
  publicCatalogue.get('/registration', run(async (req, res) => { res.set('Cache-Control', 'no-store'); res.json(await registrations.getPublic(registrationToken(req))); }));
  publicCatalogue.post('/registration', rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false }), (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!registrationOrigins.has(req.get('origin')) || req.get('sec-fetch-site') === 'cross-site') return res.status(403).json({ code: 'ORIGIN_REJECTED', error: 'Origem não autorizada.' });
    if (!req.is('application/json')) return res.status(415).json({ code: 'JSON_REQUIRED', error: 'Envie os dados como JSON.' });
    next();
  }, express.json({ limit: '24kb' }), run(async (req, res) => res.json(await registrations.submitPublic(registrationToken(req), req.body))));
  publicCatalogue.get('/catalogue', run(async (req, res) => { res.set('Cache-Control', 'public, max-age=60'); res.json(await catalogue.listPublic(req.query)); }));
  const chatLimit = rateLimit({ windowMs: 60_000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Aguarde um instante antes de enviar outra mensagem.', code: 'CHAT_RATE_LIMITED' } });
  const chatOrigins = new Set(['https://piritur.com.br', 'http://localhost:8086', allowedOrigin]);
  publicCatalogue.get('/chat', chatLimit, run(async (_req, res) => { res.set('Cache-Control', 'no-store'); res.json(publicChat.status()); }));
  publicCatalogue.post('/chat', chatLimit, (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!chatOrigins.has(req.get('origin'))) return res.status(403).json({ error: 'Origem não autorizada.', code: 'ORIGIN_REJECTED' });
    if (!req.is('application/json')) return res.status(415).json({ error: 'Envie os dados como JSON.', code: 'JSON_REQUIRED' });
    next();
  }, express.json({ limit: '48kb' }), run(async (req, res) => res.json(await publicChat.chat(req.body))));
  app.use('/api/piria', publicCatalogue);
  let healthCheck, lastHealth;
  const checkHealth = () => {
    if (lastHealth && Date.now() - lastHealth.checkedAt < healthCacheMs) return Promise.resolve(lastHealth);
    if (healthCheck) return healthCheck;
    healthCheck = (async () => {
      let timeout;
      try {
        await Promise.race([repository.checkHealth(), new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('storage deadline')), healthTimeoutMs); })]);
        lastHealth = { ok: true, checkedAt: Date.now() };
      } catch { lastHealth = { ok: false, checkedAt: Date.now() }; }
      finally { clearTimeout(timeout); healthCheck = undefined; }
      return lastHealth;
    })();
    return healthCheck;
  };
  app.get('/api/health', run(async (_req, res) => {
    const health = await checkHealth();
    res.set('Cache-Control', 'no-store').status(health.ok ? 200 : 503).json({ ok: health.ok, service: 'PirIA', stage: 'city_catalogue', demo: auth.demo,
      storage: repository.provider, namespace: 'nagabot/main', checkedAt: new Date(health.checkedAt).toISOString(),
      ...(!health.ok ? { error: 'Persistência temporariamente indisponível.' } : {}), runtime: { catalogue: true, whatsapp: whatsapp?.status?.().configured === true, checkout: false, pms: false } });
  }));
  app.get('/assets/manrope-latin.woff2', (_req, res) => res.sendFile(fileURLToPath(new URL('../../public/reservapiri/manrope-latin.woff2', import.meta.url))));
  app.get('/explorar', (_req, res) => res.sendFile(fileURLToPath(new URL('../../public/nagabot/explorar.html', import.meta.url))));
  app.get('/cadastro/', (_req, res) => { res.set('Cache-Control', 'no-store'); res.sendFile(fileURLToPath(new URL('../../public/nagabot/client-registration.html', import.meta.url))); });
  app.use(express.static(publicDir, { index: 'index.html', etag: true, maxAge: 0 }));
  app.use((_req, res) => res.status(404).json({ error: 'Página não encontrada.', code: 'NOT_FOUND' }));
  app.use((error, _req, res, _next) => {
    const status = error.type === 'entity.parse.failed' ? 400 : error.type === 'entity.too.large' ? 413 : Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 500;
    const code = error.type === 'entity.parse.failed' ? 'INVALID_JSON' : error.type === 'entity.too.large' ? 'BODY_TOO_LARGE' : /^[A-Za-z0-9_]{1,80}$/.test(error.code || '') ? error.code : 'REQUEST_FAILED';
    res.status(status).json({ error: status >= 500 ? 'Esta integração ainda não está disponível ou não foi possível concluir. Confira o estado da configuração.' : error.type === 'entity.parse.failed' ? 'JSON inválido.' : error.type === 'entity.too.large' ? 'Solicitação grande demais.' : error.message, code });
  });
  return { app, service, catalogue, profiles, crm, crmProspects, billing, boletos, boletoReconciliation, registrations, communications, publicChat };
}

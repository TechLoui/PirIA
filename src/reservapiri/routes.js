import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAdminAuth } from './admin-auth.js';
import { createStore } from './store.js';
import { createWhatsApp } from './whatsapp.js';
import { createPayments } from './payments.js';
import { createEngine } from './engine.js';
import { createPhotoService } from './photo-service.js';
import { checkDeepSeekAccess } from './deepseek.js';

const root = fileURLToPath(new URL('../../', import.meta.url));

export function createReservaPiri(options = {}) {
  const publicUrl = (options.publicUrl || process.env.AGENTE_PUBLIC_URL || process.env.RESERVAPIRI_PUBLIC_URL || `http://localhost:${process.env.AGENTE_PORT || process.env.RESERVAPIRI_PORT || process.env.PORT || 8091}`).replace(/\/$/, '');
  const dataDir = path.resolve(options.dataDir || process.env.AGENTE_DATA_DIR || process.env.RESERVAPIRI_DATA_DIR || path.join(root, '.reservapiri'));
  const store = options.store || createStore(dataDir);
  const auth = createAdminAuth({ env: options.authEnv || process.env, publicUrl, adminToken: store.adminToken, ...options.authOptions });
  const mode = options.mode || process.env.AGENTE_PAYMENTS_MODE || process.env.RESERVAPIRI_PAYMENTS_MODE || 'demo';
  let engine;
  const whatsapp = options.whatsapp || createWhatsApp({ authDir: path.join(dataDir, 'whatsapp'), onMessage: message => engine.receive(message) });
  const payments = options.payments || createPayments({ mode });
  const photos = options.photoService || createPhotoService({ directory: path.join(dataDir, 'photos') });
  engine = createEngine({ store, whatsapp, payments: { ...payments, mode }, publicUrl, photoService: photos, authStatus: () => auth.getStatus(), ...options.engineOptions });
  const router = express.Router();
  router.use((req, _res, next) => {
    if (/^\/api\/agente(?:\/|\?|$)/.test(req.url)) req.url = req.url.replace(/^\/api\/agente/, '/api/reservapiri');
    next();
  });
  router.use(['/agente', '/reservapiri', '/api/reservapiri'], helmet({
    contentSecurityPolicy: { directives: { 'img-src': ["'self'", 'data:', 'https:'], 'connect-src': ["'self'"], 'upgrade-insecure-requests': null } },
    referrerPolicy: { policy: 'no-referrer' }
  }));
  router.use('/api/reservapiri', express.json({ limit: '32kb' }), (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  const adminLimiter = rateLimit({ windowMs: 60_000, max: 180, standardHeaders: true, legacyHeaders: false, message: { error: 'Muitas solicitações. Aguarde um minuto.' } });
  const loginLimiter = rateLimit({ windowMs: 60_000, max: 15, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false, message: { error: 'Muitas tentativas. Aguarde um minuto.' } });
  router.use('/api/reservapiri/checkout', rateLimit({ windowMs: 60_000, max: 120, standardHeaders: true, legacyHeaders: false, message: { error: 'Aguarde um instante e tente novamente.' } }));
  router.use('/api/reservapiri/webhooks', rateLimit({ windowMs: 60_000, max: 60, standardHeaders: true, legacyHeaders: false }));
  // Browser mutations, including login/logout, must originate from this service.
  router.use('/api/reservapiri', (req, res, next) => {
    const origin = req.get('origin');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('sec-fetch-site') === 'cross-site') return res.status(403).json({ error: 'Origem não autorizada.' });
    if (origin && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const allowed = [new URL(publicUrl).origin, `${req.protocol}://${req.get('host')}`];
      if (!allowed.includes(origin)) return res.status(403).json({ error: 'Origem não autorizada.' });
    }
    next();
  });
  router.use('/api/reservapiri/admin', adminLimiter);
  router.post('/api/reservapiri/admin/auth/login', loginLimiter, (req, res, next) => {
    if (!req.is('application/json')) return res.status(415).json({ error: 'Envie os dados de acesso como JSON.' });
    auth.login(req, res).catch(next);
  });
  router.get('/api/reservapiri/admin/auth/session', (req, res, next) => auth.status(req, res).catch(next));
  router.post('/api/reservapiri/admin/auth/logout', (req, res, next) => auth.logout(req, res).catch(next));
  router.use('/api/reservapiri/admin', (req, res, next) => auth.require(req, res, next).catch(next));
  const flush = async () => { await store.flush?.(); store.assertHealthy?.(); };
  const route = (fn, status = 200) => async (req, res, next) => {
    try { await flush(); const value = await fn(req); await flush(); res.status(status).json(value); }
    catch (error) { next(error); }
  };
  router.get('/api/reservapiri/admin/state', route(() => engine.state()));
  // Manual diagnostics only. Reading state/status never contacts a bank.
  router.get('/api/reservapiri/admin/integrations/payments', route(() => payments.integrations()));
  router.post('/api/reservapiri/admin/integrations/check', route(async req => {
    if (!req.is('application/json') || !req.body || Array.isArray(req.body) || Object.keys(req.body).some(key => key !== 'provider') || req.body.provider !== 'deepseek') {
      throw Object.assign(new Error('Selecione a integração DeepSeek para verificar o acesso.'), { code: 'invalid_integration_provider', status: 422 });
    }
    return { deepseek: await checkDeepSeekAccess({ settings: store.data.settings, env: options.integrationEnv || process.env, fetchImpl: options.integrationFetch || fetch }) };
  }));
  router.post('/api/reservapiri/admin/integrations/payments/check', route(req => {
    const raw = req.body;
    if (!req.is('application/json') || !raw || Array.isArray(raw) || Object.keys(raw).some(key => key !== 'provider') || !['all', 'itau', 'rede'].includes(raw.provider || 'all')) {
      throw Object.assign(new Error('Informe apenas o provedor: itau, rede ou all.'), { code: 'invalid_payment_provider', status: 422 });
    }
    if (!payments.checkIntegrations) throw Object.assign(new Error('A verificação bancária não está disponível nesta integração.'), { code: 'payment_check_unavailable', status: 503 });
    return payments.checkIntegrations(raw.provider || 'all');
  }));
  router.get('/api/reservapiri/admin/properties', route(() => engine.properties()));
  router.get('/api/reservapiri/admin/properties/:id/photos/:index', async (req,res,next) => {
    try {
      await flush();
      const property=store.data.properties?.find(item=>item.id===req.params.id);
      const index=/^\d{1,2}$/.test(req.params.index)?Number(req.params.index):-1;
      const photo=index>=0?property?.photos?.[index]:null;
      const url=typeof photo==='string'?photo:photo?.url;
      if(!url)return res.status(404).json({error:'Foto não encontrada nesta propriedade.'});
      const variant=req.query.variant||'thumbnail';
      if(!['thumbnail','message'].includes(variant))return res.status(422).json({error:'Versão de foto inválida.'});
      const result=await photos.load(url,{variant});
      res.set({'Cache-Control':'private, max-age=86400',ETag:result.etag,'Content-Type':result.contentType,'X-Content-Type-Options':'nosniff'});
      if(req.get('if-none-match')===result.etag)return res.status(304).end();
      res.send(result.buffer);
    }catch(error){next(error);}
  });
  router.post('/api/reservapiri/admin/properties', route(req => engine.createProperty(req.body || {}), 201));
  router.patch('/api/reservapiri/admin/properties/:id', route(req => engine.updateProperty(req.params.id, req.body || {})));
  router.patch('/api/reservapiri/admin/properties/:id/credentials', route(req => engine.updatePropertyCredentials(req.params.id, req.body || {})));
  router.delete('/api/reservapiri/admin/properties/:id', route(req => engine.deleteProperty(req.params.id)));
  router.get('/api/reservapiri/admin/conversations', route(req => engine.conversations(req.query)));
  router.get('/api/reservapiri/admin/leads', route(req => engine.leads(req.query)));
  router.patch('/api/reservapiri/admin/leads/:id', route(req => engine.updateLead(req.params.id, req.body || {})));
  router.get('/api/reservapiri/admin/reports', route(req => engine.reports(req.query)));
  router.patch('/api/reservapiri/admin/settings', route(req => engine.settings(req.body || {})));
  router.post('/api/reservapiri/admin/whatsapp/connect', route(async () => { await whatsapp.connect(); return whatsapp.getStatus(); }));
  router.post('/api/reservapiri/admin/whatsapp/disconnect', route(async () => { await whatsapp.disconnect(); return whatsapp.getStatus(); }));
  router.post('/api/reservapiri/admin/simulate', route(req => engine.receive({
    source: 'simulator', text: req.body?.text, name: req.body?.name, conversationId: req.body?.conversationId, propertyId: req.body?.propertyId
  })));
  router.post('/api/reservapiri/admin/bookings/:id/confirm-demo', route(req => engine.confirmDemo(req.params.id)));
  router.post('/api/reservapiri/admin/bookings/:id/retry-notification', route(req => engine.retryNotification(req.params.id)));
  router.post('/api/reservapiri/admin/conversations/:id/resume', route(req => engine.resume(req.params.id)));
  router.post('/api/reservapiri/admin/conversations/:id/human', route(req => engine.human(req.params.id)));
  router.get('/api/reservapiri/checkout/:token', route(req => engine.get(req.params.token)));
  router.patch('/api/reservapiri/checkout/:token/guest', route(req => engine.updateGuest(req.params.token, req.body || {})));
  router.post('/api/reservapiri/checkout/:token/pix', route(req => engine.pix(req.params.token), 201));
  router.post('/api/reservapiri/checkout/:token/card', route(req => {
    // Never pass arbitrary client fields (especially amount or reference) to the payment adapter.
    const raw = req.body || {};
    return engine.card(req.params.token, { card: raw.card, installments: raw.installments });
  }));
  router.get('/api/reservapiri/checkout/:token/status', route(req => engine.status(req.params.token)));
  router.post('/api/reservapiri/webhooks/itau/pix', (req, res) => {
    const txids = (Array.isArray(req.body?.pix) ? req.body.pix : []).map(p => p?.txid).filter(t => typeof t === 'string' && /^[A-Za-z0-9]{26,35}$/.test(t)).slice(0, 30);
    res.status(200).json({ received: true });
    // The payload only prompts an authoritative bank lookup; it never marks a payment paid.
    engine.webhook(txids).catch(() => {});
  });
  const publicDir = path.join(root, 'public', 'reservapiri');
  router.get('/', (_req, res) => res.redirect(302, '/agente/'));
  router.get(['/agente/checkout/:token', '/reservapiri/checkout/:token'], (_req, res) => { res.set('Cache-Control', 'no-store'); res.sendFile(path.join(publicDir, 'checkout.html')); });
  router.use('/agente', express.static(publicDir, { index: 'index.html', etag: false, maxAge: 0 }));
  router.use('/reservapiri', express.static(publicDir, { index: 'index.html', etag: false, maxAge: 0 }));
  router.use('/api/reservapiri', (_req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));
  router.use((error, req, res, next) => {
    if (!req.path.startsWith('/api/reservapiri')) return next(error);
    const status = error.status >= 400 && error.status < 600 ? error.status : 500;
    res.status(status).json({ error: error.type === 'entity.parse.failed' ? 'O corpo da solicitação contém JSON inválido.' : status === 500 ? 'Não foi possível concluir. Tente novamente.' : error.message,
      ...(error.code && typeof error.code === 'string' ? { code: error.code } : {}) });
  });
  const timer = options.reconcile === false ? null : setInterval(() => engine.reconcile().catch(() => {}), 30_000);
  timer?.unref();
  let closing;
  return { router, engine, store,
    close() { return closing ||= (async () => { clearInterval(timer); try { await engine.close(); } finally { try { await auth.close(); } finally { try { await whatsapp.close?.(); } finally { try { await photos.close?.(); } finally { await store.close(); } } } } })(); }
  };
}

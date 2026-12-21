import { privateQuestion } from './reply-privacy.js';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { createMemoryRepository, createFirestoreRepository } from './repository.js';
import { createNagabotFirebase } from './firebase.js';
import { createNagabotAuth } from './auth.js';
import { createVault } from './vault.js';
import { createNagabotApp } from './app.js';
import { createAsaasAdapter } from './adapters/asaas.js';
import { createItauAdapter } from './adapters/itau.js';
import { createConfiguredGooglePlacesAdapter } from './places.js';
import { createPaytourAdapter } from './adapters/paytour.js';
import { createConfiguredIpagBillingAdapter } from './adapters/ipag-billing.js';
import { createConfiguredIpagBoletoAdapter } from './adapters/ipag-boleto.js';
import { createFirestorePublicChatBudget, createMemoryPublicChatBudget } from './public-chat-budget.js';
import { createPlatformWhatsApp } from './platform-whatsapp.js';
import { createConfiguredTenantMediaStorage } from './adapters/tenant-media-storage.js';
import { createTenantAi } from './tenant-ai.js';
import { createArtaxAdapter } from './adapters/artax.js';
import { createTenantPmsService } from './tenant-pms.js';
import { createTenantWhatsApp } from './tenant-whatsapp.js';
import { buildTenantReport } from './tenant-report.js';
import {createTripStore} from './saved-trip.js';
import { createCityWhatsApp } from './city-whatsapp.js';
import { createCityPhotoLoader } from './city-photo.js';
import { createConfiguredCityRoutes } from './city-routes.js';

dotenv.config({ path: fileURLToPath(new URL('../../.env.nagabot.local', import.meta.url)) });
const env = process.env;
const demo = env.NAGABOT_DEMO === 'true' || (env.NODE_ENV !== 'production' && !env.NAGABOT_FIREBASE_PROJECT_ID);
if (env.NODE_ENV === 'production' && demo) throw new Error('Demonstração não pode ser publicada em produção.');
const port = Number(env.NAGABOT_PORT || env.PORT || 8093);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Porta PirIA inválida.');
const host = env.NAGABOT_HOST || (demo ? '127.0.0.1' : '0.0.0.0');
if (demo && !['127.0.0.1', '::1', 'localhost'].includes(host)) throw new Error('Demonstração restrita à interface local.');
const publicUrl = env.NAGABOT_PUBLIC_URL || (demo ? `http://localhost:${port}` : '');
if (!publicUrl) throw new Error('Configure NAGABOT_PUBLIC_URL antes de publicar.');
const firebase = demo ? null : await createNagabotFirebase(env);
const repository = demo ? createMemoryRepository() : createFirestoreRepository(firebase.db);
await repository.checkHealth();
const vault = createVault({ masterKey: demo ? randomBytes(32) : env.NAGABOT_ENCRYPTION_KEY });
const auth = createNagabotAuth({ repository, firebaseAuth: firebase?.auth, env, publicUrl, demo });
const adapters = demo ? {} : { payments: { asaas: createAsaasAdapter(), itau: createItauAdapter() }, pms: { paytour: createPaytourAdapter(), artax: createArtaxAdapter() } };
const billingAdapter = createConfiguredIpagBillingAdapter({ env, demo });
const callbackReady = typeof env.PIRIA_IPAG_CALLBACK_SIGNATURE_KEY === 'string' && env.PIRIA_IPAG_CALLBACK_SIGNATURE_KEY.length >= 8;
const boletoAdapter = createConfiguredIpagBoletoAdapter({ env: callbackReady ? env : { ...env, PIRIA_IPAG_BOLETO_CALLBACK_URL: '' }, demo });
let cityWhatsApp, partners, merchantSales, enrollment, dailyWork;
const whatsapp = createPlatformWhatsApp({ repository, vault, onConnection:status=>console.info('PirIA WhatsApp · '+status), enabled: env.PIRITUR_WHATSAPP_ENABLED === 'true', demo, receiveLocations: true, receiveDocuments:true, receiveImages: env.PIRITUR_PARTNER_WHATSAPP_ENABLED === 'true', onMessage: async (event,isLive) => { if(privateQuestion(event.text)||await ambassadors.handlesEditorialTurn(event))return cityWhatsApp?.receive(event,isLive);const daily=await dailyWork?.receive(event);if(daily?.handled)return;const commercial=await merchantSales?.receive(event);if(commercial?.handled)return;const signup=await enrollment?.receive(event);if(signup?.handled)return;const handled = await partners?.receive(event); if (!handled?.handled) await cityWhatsApp?.receive(event,isLive); } });
const tenantMediaStorage = await createConfiguredTenantMediaStorage({ env, demo, app: firebase?.app });
const tenantPms = createTenantPmsService({ repository, vault, adapters });
const tenantAI = createTenantAi({ repository, pms: tenantPms, env: demo ? {} : env });
const tenantWhatsApp = createTenantWhatsApp({ repository, vault, ai: tenantAI, enabled: env.PIRITUR_TENANT_WHATSAPP_ENABLED === 'true', enabledTenantIds: env.PIRIA_SERRA_ASSISTANT_WHATSAPP_ENABLED==='true'&&env.PIRIA_SERRA_ASSISTANT_TENANT_ID?[env.PIRIA_SERRA_ASSISTANT_TENANT_ID]:[], demo });
const placesAdapter = createConfiguredGooglePlacesAdapter({ env, demo, db: firebase?.db });
const publicChatBudget = demo ? createMemoryPublicChatBudget({ demo: true }) : createFirestorePublicChatBudget({ db: firebase.db });
const { app, catalogue, bookingReviews, publicChat, ambassadors, partnerManagement, merchantOnboarding, partnerEnrollment, communications, catalogueTriage, cityResearchSchedule, registrationAccessDelivery, dayWorkWhatsApp } = createNagabotApp({ repository, vault, auth, adapters, billingAdapter, boletoAdapter, placesAdapter, whatsapp, tenantAI, tenantPms, tenantWhatsApp, tenantMediaStorage, tenantReport: buildTenantReport, bridgeKey: env.NAGABOT_HOSTINGER_BRIDGE_KEY || '', bridgeRequired: env.NAGABOT_HOSTINGER_BRIDGE_REQUIRED === 'true', callbackSignatureKey: env.PIRIA_IPAG_CALLBACK_SIGNATURE_KEY || '', registrationOptions: { publicUrl: env.PIRITUR_REGISTRATION_PUBLIC_URL || (demo ? 'http://localhost:8086' : 'https://piritur.com.br') }, publicUrl, partnerManagementOptions: { enabled: !demo && env.PIRITUR_PARTNER_WHATSAPP_ENABLED === 'true' }, profileAiRevisionOptions: { env: demo ? {} : env }, publicChatOptions: { env: demo ? {} : env, demo, budget: publicChatBudget }, triageOptions: { networkEnabled: !demo && env.PIRITUR_CATALOGUE_AUTO_ENABLED === 'true', dailyLimit: Number(env.PIRITUR_CATALOGUE_DAILY_SOURCE_LIMIT || 100) }, trustProxy: env.NAGABOT_TRUST_PROXY === 'true' });
partners = partnerManagement;
merchantSales=merchantOnboarding;
enrollment=partnerEnrollment;
dailyWork=dayWorkWhatsApp;
const cityPermissions = { ...ambassadors, isAuthorizedPhone: async phone => await ambassadors.isAuthorizedPhone(phone) || await partners.isAuthorizedPhone(phone) };
const trips=demo?null:createTripStore({db:firebase?.db,key:env.NAGABOT_ENCRYPTION_KEY,vault});
const tripCleanup=trips?setInterval(()=>void trips.purge().catch(()=>{}),3600000):null;
tripCleanup?.unref();
cityWhatsApp = createCityWhatsApp({ settleMs:700, trips, localRoutes:true, ambassadors: cityPermissions, publicChat, getBusiness: id => catalogue.getPublic(id), loadPhoto: createCityPhotoLoader(), routes: createConfiguredCityRoutes({ env, demo, db: firebase?.db }),typing:payload=>whatsapp.typing(payload), sendText: payload => whatsapp.sendText(payload), sendImage: payload => whatsapp.sendImage(payload), sendLocation: payload => whatsapp.sendLocation(payload), enabled: !demo && env.PIRIA_WHATSAPP_ASSISTANT_ENABLED === 'true', pilotOnly: env.PIRIA_WHATSAPP_PILOT_ONLY !== 'false' });
const server = app.listen(port, host, () => {
  console.log(`PirIA: ${publicUrl}`);
  console.log(demo ? 'Modo local: dados em memória, sem vendas ou envios reais.' : 'PiriTur: cadastro, financeiro e comunicação no namespace privado nagabot/main.');
  console.log(publicChat.status().available ? 'Chat público PirIA configurado com limite diário de consultas.' : 'Chat público PirIA aguardando configuração privada.');
});
let resumeTimer, resumeAttempts = 0;
const resumeWhatsApp = async () => {
  try { await whatsapp.resume(); }
  catch (error) {
    // During a rolling deploy the previous process may hold its 60s lease.
    // Wait for release; never take its socket or credentials by force.
    if (error.code === 'PLATFORM_WHATSAPP_LEASE_HELD' && resumeAttempts++ < 6) { resumeTimer = setTimeout(() => { void resumeWhatsApp(); }, 15000); resumeTimer.unref(); }
    else console.warn('A conexão do WhatsApp precisa ser conferida na central.');
  }
};
server.once('listening', () => {
  // Warm the public catalogue without spending model usage or sending messages.
  if (!demo && publicChat.status().available) void publicChat.warm().catch(() => { console.warn('O catálogo público será consultado novamente na próxima conversa.'); });
  void resumeWhatsApp(); void tenantWhatsApp.resume().catch(() => { console.warn('Confira as conexões dos clientes na central.'); });
});
let partnerReporting = false;
const partnerReportTimer = setInterval(() => { if (partnerReporting) return; partnerReporting = true; void Promise.allSettled([partners.runDue(),partners.runOpeningChecks()]).finally(() => { partnerReporting = false; }); }, 60000);
partnerReportTimer.unref();
let reviewing = false;
const reviewTimer = !demo ? setInterval(() => {
  if (reviewing) return;
  reviewing = true;
  void bookingReviews.runDue().catch(()=>console.warn('PirIA não conseguiu consultar os convites de avaliação.')).finally(()=>{ reviewing = false; });
}, 300000) : null;
reviewTimer?.unref();
let dispatching = false;
const dispatchTimer = setInterval(() => {
  if (dispatching) return;
  dispatching = true;
  void Promise.allSettled([communications.runDue(),registrationAccessDelivery.runDue()]).finally(() => { dispatching = false; });
}, 15000);
dispatchTimer.unref();
const catalogueActor = String(env.NAGABOT_SUPERADMIN_UIDS || '').split(',').map(value => value.trim()).find(Boolean);
let triageTick = false;
const triageTimer = !demo && env.PIRITUR_CATALOGUE_AUTO_ENABLED === 'true' && catalogueActor ? setInterval(() => {
  if (triageTick) return;
  triageTick = true;
  void catalogueTriage.runDue(catalogueActor).catch(() => {}).finally(() => { triageTick = false; });
}, 300000) : null;
triageTimer?.unref?.();
let researchingCity=false;
const cityResearchTimer=!demo&&catalogueActor?setInterval(()=>{if(researchingCity)return;researchingCity=true;void cityResearchSchedule.runDue(catalogueActor).catch(()=>{}).finally(()=>{researchingCity=false;});},300000):null;
cityResearchTimer?.unref?.();
let closing = false;
const close = async () => { if (closing) return; closing = true; if(tripCleanup)clearInterval(tripCleanup); if (reviewTimer) clearInterval(reviewTimer); clearInterval(dispatchTimer); clearInterval(partnerReportTimer); if (triageTimer) clearInterval(triageTimer); if(cityResearchTimer)clearInterval(cityResearchTimer); clearTimeout(resumeTimer); server.close(); cityWhatsApp.close(); await Promise.allSettled([whatsapp.close(), tenantWhatsApp.close(), catalogueTriage.close()]); await repository.close(); await firebase?.close(); };
process.once('SIGINT', () => close().then(() => process.exit(0)));
process.once('SIGTERM', () => close().then(() => process.exit(0)));
server.once('error', async error => { console.error('Não foi possível iniciar a PirIA:', error.code); await close(); process.exitCode = 1; });

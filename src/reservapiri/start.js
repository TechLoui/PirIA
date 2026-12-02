import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
if (JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).name === 'nagabot') throw new Error('Runtime legado bloqueado no Nagabot. Use npm start para iniciar a aplicação multiempresa.');
dotenv.config({ path: fileURLToPath(new URL('../../.env.agente.local', import.meta.url)) });
dotenv.config({ path: fileURLToPath(new URL('../../.env.reservapiri.local', import.meta.url)) });
for (const name of ['PORT', 'HOST', 'PUBLIC_URL', 'DATA_DIR', 'ADMIN_TOKEN', 'TRUST_PROXY', 'PAYMENTS_MODE', 'ALLOWED_PHONES']) {
  if (process.env[`AGENTE_${name}`] !== undefined) process.env[`RESERVAPIRI_${name}`] = process.env[`AGENTE_${name}`];
}
const { default: express } = await import('express');
const { createReservaPiri } = await import('./routes.js');
const { createRuntimeStore } = await import('./runtime-store.js');

const port = Number(process.env.AGENTE_PORT || process.env.PORT || process.env.RESERVAPIRI_PORT) || 8091;
const app = express();
if (process.env.RESERVAPIRI_TRUST_PROXY === 'true') app.set('trust proxy', 1);
const store = await createRuntimeStore();
let service;
try {
  service = createReservaPiri({ store });
  store.save();
  await store.flush?.();
} catch (error) { await store.close(); throw error; }
app.use(service.router);
app.get('/api/health', (_req, res) => {
  try { store.assertHealthy?.(); res.json({ ok: true, service: 'Agente Zanotto', storage: store.getStatus?.().provider || 'json' }); }
  catch { res.status(503).json({ ok: false, service: 'Agente Zanotto', error: 'Persistência indisponível.' }); }
});
const host = process.env.RESERVAPIRI_HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
const server = app.listen(port, host, () => {
  console.log(`Agente Zanotto disponível em http://localhost:${port}/agente/`);
  console.log(process.env.AGENTE_ADMIN_EMAIL ? 'Painel protegido por e-mail e senha; credenciais restritas ao ambiente do servidor.' : `Acesso local legado: abra o arquivo ${service.store.tokenFile}`);
  console.log('Grupo Zanotto Hotelaria · atendimento, propriedades e reservas.');
});
let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return; shuttingDown = true;
  server.close();
  await service.close();
  process.exit(0);
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
server.once('error', async error => { console.error('Agente Zanotto: falha ao iniciar o servidor:', error.code); await service.close(); process.exit(1); });

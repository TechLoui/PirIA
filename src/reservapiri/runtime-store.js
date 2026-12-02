import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from './store.js';
import { createFirestoreStore } from './firestore-store.js';

/** Only the agent's own data directory and explicitly selected store are used. */
export async function createRuntimeStore({ env = process.env, directory, firestoreFactory = createFirestoreStore,
  localFactory = createStore, now = Date.now, wait = ms => new Promise(resolve => setTimeout(resolve, ms)), leaseWaitMs = 90000 } = {}) {
  directory = path.resolve(directory || env.AGENTE_DATA_DIR || env.RESERVAPIRI_DATA_DIR || fileURLToPath(new URL('../../.reservapiri', import.meta.url)));
  const provider = env.AGENTE_STORE || 'firestore';
  if (provider === 'json') {
    if (env.NODE_ENV === 'production') throw Object.assign(new Error('Produção exige Firestore; armazenamento JSON não é permitido.'), { code: 'AGENTE_STORE_FIRESTORE_REQUIRED' });
    return localFactory(directory);
  }
  if (provider !== 'firestore') throw Object.assign(new Error('AGENTE_STORE deve ser json ou firestore.'), { code: 'AGENTE_STORE_INVALID_PROVIDER' });
  const deadline = now() + leaseWaitMs;
  for (;;) {
    try { return await firestoreFactory({ directory, env, localJournal: false, projectId: env.AGENTE_FIREBASE_PROJECT_ID || 'grupo-zanotto' }); }
    catch (error) {
      if (error.code !== 'AGENTE_STORE_LEASE_BUSY' || now() >= deadline) throw error;
      await wait(Math.min(2000, deadline - now()));
    }
  }
}

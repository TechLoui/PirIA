import { createHash, randomUUID } from 'node:crypto';

export const FIREBASE_PROJECT_ID = 'grupo-zanotto';
const failure = (code, message) => Object.assign(new Error(message), { code, status: 503 });
let shared;

export function firebaseEncryptionKey(env = process.env) {
  const value = env.AGENTE_STORE_ENCRYPTION_KEY;
  const key = typeof value === 'string' && /^[a-fA-F0-9]{64}$/.test(value) ? Buffer.from(value, 'hex') : typeof value === 'string' ? Buffer.from(value, 'base64') : null;
  if (key?.length !== 32) throw failure('AGENTE_FIREBASE_KEY_REQUIRED', 'Configure a chave de criptografia de 32 bytes do agente.');
  return key;
}

/** Shared, reference-counted Admin app; fixed project and no auth user mutations. */
export async function acquireFirebaseAdmin({ env = process.env } = {}) {
  const projectId = env.AGENTE_FIREBASE_PROJECT_ID || FIREBASE_PROJECT_ID;
  if (projectId !== FIREBASE_PROJECT_ID || env.FIREBASE_AUTH_EMULATOR_HOST || env.FIRESTORE_EMULATOR_HOST) throw failure('AGENTE_FIREBASE_PROJECT_MISMATCH', 'O agente usa somente o projeto Firebase grupo-zanotto de produção.');
  let credentials;
  const raw = env.AGENTE_FIREBASE_SERVICE_ACCOUNT_JSON || env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const encoded = env.AGENTE_FIREBASE_SERVICE_ACCOUNT_B64 || env.FIREBASE_SERVICE_ACCOUNT_B64;
  try { if (raw || encoded) credentials = JSON.parse(raw || Buffer.from(encoded, 'base64').toString('utf8')); }
  catch { throw failure('AGENTE_FIREBASE_INVALID_CREDENTIALS', 'Credencial Firebase Admin inválida.'); }
  if (credentials && (credentials.project_id || credentials.projectId) !== projectId) throw failure('AGENTE_FIREBASE_PROJECT_MISMATCH', 'A credencial Firebase Admin deve pertencer a grupo-zanotto.');
  const signature = createHash('sha256').update(JSON.stringify([projectId, credentials || env.GOOGLE_APPLICATION_CREDENTIALS || 'ADC'])).digest('hex');
  if (shared && shared.signature !== signature) throw failure('AGENTE_FIREBASE_CREDENTIALS_CHANGED', 'A credencial Firebase mudou durante a execução. Reinicie o serviço.');
  if (!shared) {
    const entry = { signature, references: 0 };
    entry.promise = (async () => {
      const [{ initializeApp, cert, applicationDefault, deleteApp }, { getAuth }, { getFirestore }] = await Promise.all([
        import('firebase-admin/app'), import('firebase-admin/auth'), import('firebase-admin/firestore'),
      ]);
      const app = initializeApp({ projectId, credential: credentials ? cert(credentials) : applicationDefault() }, `agente-shared-${randomUUID()}`);
      try { return { auth: getAuth(app), db: getFirestore(app), close: () => deleteApp(app) }; }
      catch (error) { await deleteApp(app); throw error; }
    })();
    shared = entry;
  }
  const entry = shared; entry.references++;
  let services;
  try { services = await entry.promise; }
  catch { entry.references--; if (shared === entry && !entry.references) shared = undefined; throw failure('AGENTE_FIREBASE_UNAVAILABLE', 'Não foi possível inicializar Firebase Admin.'); }
  let released = false;
  return { projectId, auth: services.auth, db: services.db,
    async release() {
      if (released) return; released = true; entry.references--;
      if (!entry.references && shared === entry) { shared = undefined; await services.close(); }
    },
  };
}

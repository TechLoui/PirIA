import { randomUUID } from 'node:crypto';

export async function createNagabotFirebase(env = process.env) {
  const projectId = env.NAGABOT_FIREBASE_PROJECT_ID;
  if (!projectId || !/^[a-z][a-z0-9-]{4,61}[a-z0-9]$/.test(projectId)) throw new Error('Configure um projeto Firebase próprio em NAGABOT_FIREBASE_PROJECT_ID.');
  if (projectId === 'grupo-zanotto') throw new Error('Nagabot exige um projeto separado; o Firebase do Zanotto permanece preservado.');
  if (env.FIRESTORE_EMULATOR_HOST || env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Emuladores exigem configuração de desenvolvimento própria; não são permitidos neste runtime.');
  let account;
  try { account = JSON.parse(env.NAGABOT_FIREBASE_SERVICE_ACCOUNT_JSON || 'null'); } catch { throw new Error('Credencial Firebase Nagabot inválida.'); }
  if (account && account.project_id !== projectId) throw new Error('A credencial Firebase não pertence ao projeto Nagabot configurado.');
  const { initializeApp, cert, applicationDefault, deleteApp } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  const { getAuth } = await import('firebase-admin/auth');
  const app = initializeApp({ projectId, credential: account ? cert(account) : applicationDefault() }, 'nagabot-' + randomUUID());
  return { db: getFirestore(app), auth: getAuth(app), close: () => deleteApp(app) };
}

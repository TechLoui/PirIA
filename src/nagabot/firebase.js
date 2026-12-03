import { randomUUID } from 'node:crypto';

export function validateNagabotFirebaseConfig(env = process.env) {
  const projectId = env.NAGABOT_FIREBASE_PROJECT_ID;
  if (!projectId || !/^[a-z][a-z0-9-]{4,61}[a-z0-9]$/.test(projectId)) throw new Error('Configure explicitamente NAGABOT_FIREBASE_PROJECT_ID para o Firebase do Nagabot.');
  if (projectId === 'grupo-zanotto') throw new Error('O Firebase do Zanotto permanece preservado e não pode ser usado pelo Nagabot.');
  if (env.FIRESTORE_EMULATOR_HOST || env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Emuladores exigem configuração de desenvolvimento própria; não são permitidos neste runtime.');
  let account;
  try { account = JSON.parse(env.NAGABOT_FIREBASE_SERVICE_ACCOUNT_JSON || 'null'); } catch { throw new Error('Credencial Firebase Nagabot inválida.'); }
  if (account && account.project_id !== projectId) throw new Error('A credencial Firebase não pertence ao projeto Nagabot configurado.');
  return { projectId, account };
}

export async function createNagabotFirebase(env = process.env) {
  const { projectId, account } = validateNagabotFirebaseConfig(env);
  const { initializeApp, cert, applicationDefault, deleteApp } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  const { getAuth } = await import('firebase-admin/auth');
  const app = initializeApp({ projectId, credential: account ? cert(account) : applicationDefault() }, 'nagabot-' + randomUUID());
  return { app, db: getFirestore(app), auth: getAuth(app), close: () => deleteApp(app) };
}

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { acquireFirebaseAdmin, firebaseEncryptionKey } from '../src/reservapiri/firebase-admin.js';
import { prepareLegacyImport } from '../src/reservapiri/firestore-store.js';

const root = fileURLToPath(new URL('../', import.meta.url));
dotenv.config({ path: path.join(root, '.env.agente.local'), quiet: true });
const args = process.argv.slice(2), sourceIndex = args.indexOf('--source');
if (sourceIndex < 0 || !args[sourceIndex + 1] || args.some((arg, index) => !['--source', '--apply'].includes(arg) && index !== sourceIndex + 1)) throw new Error('Uso: node scripts/import-legacy-agent.mjs --source caminho/state.json [--apply]');
const filename = path.resolve(args[sourceIndex + 1]);
if (path.basename(filename) !== 'state.json' || fs.lstatSync(filename).isSymbolicLink() || fs.statSync(filename).size > 500_000) throw new Error('Selecione o state.json original do agente, com até 500KB.');
const source = JSON.parse(fs.readFileSync(filename, 'utf8'));
const prepared = prepareLegacyImport(source, { encryptionKey: firebaseEncryptionKey(), sourceLabel: 'local-agent-transfer' });
const counts = { conversations: source.conversations.length, messages: source.conversations.reduce((sum, entry) => sum + entry.messages.length, 0), bookings: source.bookings.length, messageIds: source.messageIds?.length || 0 };
if (!args.includes('--apply')) console.log(JSON.stringify({ dryRun: true, counts, encrypted: true }));
else {
  const admin = await acquireFirebaseAdmin();
  try {
    const reference = admin.db.collection('agenteZanotto').doc('main').collection('imports').doc(prepared.id);
    let status;
    await admin.db.runTransaction(async transaction => {
      const existing = await transaction.get(reference);
      if (existing.exists) {
        const wire = existing.data();
        if (wire.fingerprint !== prepared.id || wire.kind !== 'legacy-import') throw new Error('O arquivo remoto contém outro formato de importação.');
        status = wire.status; return;
      }
      transaction.set(reference, prepared.wire); status = 'pending';
    });
    console.log(JSON.stringify({ queued: true, status, counts, encrypted: true, sourcePreserved: true, namespace: 'agenteZanotto/main/imports' }));
  } finally { await admin.release(); }
}

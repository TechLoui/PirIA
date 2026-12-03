import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { initializeApp, cert, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { seedResearchCatalogue, RESEARCH_PROJECT } from '../src/nagabot/catalogue-seed.js';

const args = process.argv.slice(2);
const option = name => { const index = args.indexOf(name); return index < 0 ? undefined : args[index + 1]; };
if (args.some((arg, i) => arg.startsWith('--') && !['--service-account', '--input', '--apply'].includes(arg))) throw new Error('Opção desconhecida.');
const credentialPath = option('--service-account');
if (!credentialPath || credentialPath.startsWith('--')) throw new Error('Informe --service-account com a credencial existente da PirIA.');
const account = JSON.parse(await readFile(credentialPath, 'utf8'));
if (account.project_id !== RESEARCH_PROJECT) throw new Error('A credencial não pertence ao projeto autorizado da PirIA.');
const input = await readFile(option('--input') || new URL('../data/pirenopolis/businesses.json', import.meta.url), 'utf8');
const parsed = JSON.parse(input), records = Array.isArray(parsed) ? parsed : parsed.businesses;
if (!Array.isArray(records)) throw new Error('Base inválida.');
const fingerprint = createHash('sha256').update(input).digest('hex');
const importId = 'research-' + randomUUID();
const app = initializeApp({ projectId: RESEARCH_PROJECT, credential: cert(account) }, importId);
try {
  const result = await seedResearchCatalogue({ db: getFirestore(app), records, importId, sourceSha256: fingerprint, apply: args.includes('--apply') });
  const report = { projectId: RESEARCH_PROJECT, namespace: 'nagabot/main/businesses', importId, sourceSha256: fingerprint, at: new Date().toISOString(), ...result };
  const output = new URL('../output/', import.meta.url);
  await mkdir(output, { recursive: true });
  await writeFile(new URL('piria-firestore-import-' + (result.applied ? 'applied' : 'preview') + '.json', output), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  console.error(JSON.stringify({ error: 'Importação interrompida. Os lotes já concluídos são seguros para repetição.', code: error.code || 'import_failed' }));
  process.exitCode = 1;
} finally { await deleteApp(app); }

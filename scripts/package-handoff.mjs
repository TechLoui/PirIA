import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'dotenv';

// The handoff is source for a Node server, never a public_html deployment.
const root = realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
const output = path.join(root, 'entrega-hostinger');
const args = process.argv.slice(2);
if (args.some(arg => arg !== '--check')) throw new Error('Uso: node scripts/package-handoff.mjs [--check]');
const checkOnly = args.includes('--check');
const files = [];
const seen = new Set();
const slash = value => value.split(path.sep).join('/');
const forbiddenPart = /^(?:\.git|node_modules|\.env(?:\..*)?|\.agente|\.reservapiri|data|tmp|test|tests|testdata|fixtures|sessions?|auth_info|uploads?|entrega-hostinger)$/iu;
const forbiddenName = /(?:^\.firebase|service[-_]?account|credentials?\.json$|creds\.json$|admin-token\.txt$|state\.json$|\.(?:log|pem|key|crt|csr|pfx|p12|db|sqlite3?|zip|tar|gz)$)/iu;

function absolute(relative) {
  const resolved = path.resolve(root, relative);
  if (!resolved.startsWith(`${root}${path.sep}`)) throw new Error('Caminho fora do projeto recusado.');
  return resolved;
}

function assertSafe(relative) {
  if (relative.split(/[\\/]/u).some(part => forbiddenPart.test(part)) || forbiddenName.test(path.basename(relative))) {
    throw new Error(`Arquivo proibido na lista de entrega: ${slash(relative)}`);
  }
  const resolved = absolute(relative);
  const stat = lstatSync(resolved);
  if (stat.isSymbolicLink() || realpathSync(resolved) !== resolved) throw new Error(`Link recusado: ${slash(relative)}`);
  return stat;
}

function addFile(relative, destination) {
  if (!assertSafe(relative).isFile()) throw new Error(`Arquivo regular obrigatório: ${slash(relative)}`);
  if (seen.has(destination)) throw new Error(`Destino repetido: ${destination}`);
  seen.add(destination);
  files.push({ relative, destination, buffer: readFileSync(absolute(relative)) });
}

function addTree(relative, allowedExtensions) {
  if (!assertSafe(relative).isDirectory()) throw new Error(`Diretório obrigatório: ${relative}`);
  for (const entry of readdirSync(absolute(relative), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const child = path.join(relative, entry.name);
    const stat = assertSafe(child);
    if (stat.isDirectory()) addTree(child, allowedExtensions);
    else if (stat.isFile() && allowedExtensions.has(path.extname(entry.name).toLowerCase())) {
      if (path.extname(entry.name).toLowerCase() === '.txt' && !/(?:^license|[-_]ofl)\.txt$/iu.test(entry.name)) {
        throw new Error(`Texto público fora da lista de licenças: ${slash(child)}`);
      }
      addFile(child, `aplicacao-node/${slash(child)}`);
    } else throw new Error(`Tipo não permitido na entrega: ${slash(child)}`);
  }
}

// Ensure the handoff itself cannot accidentally enter a later commit/build.
execFileSync('git', ['check-ignore', '--quiet', 'entrega-hostinger/probe.txt'], { cwd: root, stdio: 'pipe' });
const dockerIgnore = readFileSync(path.join(root, '.dockerignore'), 'utf8').split(/\r?\n/u).map(line => line.trim());
if (!dockerIgnore.some(line => /^\/?entrega-hostinger\/?$/u.test(line))) throw new Error('Adicione entrega-hostinger à .dockerignore antes de empacotar.');
if (!checkOnly && existsSync(output)) throw new Error('entrega-hostinger já existe. Preserve a entrega anterior e escolha sua organização manualmente antes de gerar outra.');

for (const name of ['package.json', 'package-lock.json', 'Dockerfile', '.dockerignore']) {
  addFile(name, `aplicacao-node/${name}`);
}
for (const name of ['railway.json', 'railway.toml']) {
  if (existsSync(path.join(root, name))) addFile(name, `aplicacao-node/${name}`);
}
addTree('src', new Set(['.js', '.mjs', '.cjs']));
addTree(path.join('public', 'reservapiri'), new Set(['.html', '.css', '.js', '.png', '.svg', '.jpg', '.jpeg', '.webp', '.ico', '.woff', '.woff2', '.txt']));
for (const name of ['README.md', 'AGENTE-ZANOTTO.md', 'AGENTE-ZANOTTO-ARTAX.md', 'AGENTE-ZANOTTO-FIREBASE.md', 'AGENTE-ZANOTTO-JARDIM-PIRI.md', 'AGENTE-ZANOTTO-LINKS-OFICIAIS.md', 'AGENTE-ZANOTTO-FOTOS.md', 'RESERVAPIRI-CATALOGO.md', 'RESERVAPIRI-PAGAMENTOS.md', 'ASSET-LOGIN.md']) {
  if (existsSync(path.join(root, name))) addFile(name, `aplicacao-node/${name}`);
}
addFile('HOSTINGER.md', 'HOSTINGER.md');
if (existsSync(path.join(root, 'RELATORIO-ESTADO-ATUAL.md'))) addFile('RELATORIO-ESTADO-ATUAL.md', 'RELATORIO-ESTADO-ATUAL.md');

// Compare private local values in memory; errors identify names/paths only.
const secrets = [];
function remember(name, value) {
  if (typeof value === 'string' && value.trim().length >= 8) {
    secrets.push({ name, bytes: Buffer.from(value) });
    const escaped = JSON.stringify(value).slice(1, -1);
    if (escaped !== value) secrets.push({ name, bytes: Buffer.from(escaped) });
  }
}
for (const name of ['.env.agente.local', '.env.reservapiri.local', '.env']) {
  if (!existsSync(path.join(root, name))) continue;
  for (const [key, value] of Object.entries(parse(readFileSync(path.join(root, name))))) {
    if (/(?:secret|key|token|password|passphrase|credential|cert|_b64)/iu.test(key)) remember(key, value);
  }
}
for (const [key, value] of Object.entries(process.env)) {
  if (/^(?:AGENTE|RESERVAPIRI|ARTAX|DEEPSEEK|ITAU|REDE|FIREBASE)_/u.test(key) && /(?:secret|key|token|password|passphrase|credential|cert|_b64)/iu.test(key)) remember(key, value);
}
const serviceAccount = path.join(root, '.firebase-agente-service-account.json');
if (existsSync(serviceAccount)) remember('FIREBASE_PRIVATE_KEY', JSON.parse(readFileSync(serviceAccount, 'utf8')).private_key);
for (const file of files) {
  const match = secrets.find(secret => file.buffer.includes(secret.bytes));
  if (match) throw new Error(`Valor privado detectado; entrega cancelada: ${file.relative} (${match.name}).`);
  const text = file.buffer.toString('utf8');
  if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]+?-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/u.test(text)) {
    throw new Error(`Material de chave privada detectado; entrega cancelada: ${file.relative}.`);
  }
}

files.sort((a, b) => a.destination.localeCompare(b.destination));
const manifest = {
  formatVersion: 1,
  application: 'Agente Zanotto',
  purpose: 'Transferência de código Node; não publicar este diretório em public_html.',
  generatedAt: new Date().toISOString(),
  gitCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  files: files.map(file => ({ path: file.destination, bytes: file.buffer.length, sha256: createHash('sha256').update(file.buffer).digest('hex') })),
};
if (checkOnly) {
  console.log(JSON.stringify({ checked: true, files: files.length, privateLiteralMatches: 0, outputCreated: false }));
} else {
  await mkdir(output);
  for (const file of files) {
    const destination = path.join(output, ...file.destination.split('/'));
    await mkdir(path.dirname(destination), { recursive: true });
    // Write the already-scanned bytes, avoiding source changes during copying.
    await writeFile(destination, file.buffer, { flag: 'wx' });
  }
  await writeFile(path.join(output, 'MANIFESTO-SHA256.json'), `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx' });
  console.log(JSON.stringify({ output, files: files.length, manifest: 'MANIFESTO-SHA256.json', secretsIncluded: false }));
}

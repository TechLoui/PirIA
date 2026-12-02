import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { parse } from 'dotenv';

const root = fs.realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
if (JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).name === 'nagabot') throw new Error('Empacotador legado do Zanotto bloqueado nesta cópia. A publicação do Nagabot terá um pacote próprio após a adaptação.');
const args = process.argv.slice(2);
let checkOnly = false, outputName = 'output/agent', outputSpecified = false;
const usage = () => { throw new Error('Uso: node scripts/package-hostinger.mjs [--check] [--out output/nome]'); };
for (let index = 0; index < args.length; index++) {
  if (args[index] === '--check' && !checkOnly) checkOnly = true;
  else if (args[index] === '--out' && !outputSpecified && args[index + 1] && !args[index + 1].startsWith('--')) { outputSpecified = true; outputName = args[++index]; }
  else usage();
}
const staging = path.resolve(root, outputName);
if (!staging.startsWith(path.join(root, 'output') + path.sep)) throw new Error('A saída deve ficar em output/ dentro deste projeto.');
const zipFile = `${staging}.zip`, manifestFile = `${staging}.manifest.json`;
if (!checkOnly && [staging, zipFile, manifestFile].some(filename => fs.existsSync(filename))) throw new Error('A entrega já existe; preserve-a e use --out output/outro-nome.');
const files = [];
const allowed = new Set(['.html', '.css', '.js', '.png', '.svg', '.jpg', '.jpeg', '.webp', '.ico', '.woff', '.woff2', '.txt']);
function add(source, destination) {
  const absolute = path.resolve(root, source), stat = fs.lstatSync(absolute);
  if (!absolute.startsWith(root + path.sep) || stat.isSymbolicLink() || fs.realpathSync(absolute) !== absolute || !stat.isFile()) throw new Error(`Arquivo público inválido: ${source}`);
  const buffer = fs.readFileSync(absolute);
  if (buffer.length > 25 * 1024 * 1024) throw new Error(`Arquivo público grande demais: ${source}`);
  files.push({ destination, buffer });
}
function tree(relative, destination) {
  const absolute = path.resolve(root, relative), stat = fs.lstatSync(absolute);
  if (stat.isSymbolicLink() || fs.realpathSync(absolute) !== absolute) throw new Error('Links não são permitidos no pacote.');
  for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
    const source = path.join(relative, entry.name), output = destination ? `${destination}/${entry.name}` : entry.name;
    if (entry.isSymbolicLink() || entry.name.startsWith('.')) throw new Error(`Arquivo não público: ${source}`);
    if (entry.isDirectory()) tree(source, output);
    else if (entry.isFile() && allowed.has(path.extname(entry.name).toLowerCase()) && (path.extname(entry.name) !== '.txt' || /(?:[-_]OFL|license)\.txt$/i.test(entry.name))) add(source, output);
    else throw new Error(`Tipo não permitido no pacote público: ${source}`);
  }
}
tree('public/reservapiri', '');
for (const name of ['.htaccess', 'config.php', 'index.php', 'proxy.php']) add(`deploy/hostinger/public_html/${name}`, name);
// Flat document root: the HTML and every asset are directly inside agent/.
// API paths use the physical PHP gateway instead of depending on rewrite rules.
for (const file of files) {
  if (file.destination.endsWith('.html')) {
    const html = file.buffer.toString('utf8').replace(/((?:src|href)=["'])\/(?:agente|reservapiri)\//g, '$1/');
    if (!html.includes('<head>')) throw new Error(`Cabeçalho HTML ausente: ${file.destination}`);
    file.buffer = Buffer.from(html.replace('<head>', '<head><meta name="agente-hosting" content="hostinger-root">'));
  } else if (file.destination.endsWith('.css')) {
    file.buffer = Buffer.from(file.buffer.toString('utf8').replace(/(url\(\s*['"]?)\/(?:agente|reservapiri)\//g, '$1/'));
  }
}
if (!files.some(file => file.destination === 'index.html') || !files.some(file => file.destination === 'deployment.js')) throw new Error('A entrega exige index.html e deployment.js diretamente na raiz.');
for (const file of files.filter(file => file.destination.endsWith('.css'))) {
  for (const match of file.buffer.toString('utf8').matchAll(/url\(\s*['"]?(\/[^)'"\s]+)['"]?\s*\)/g)) {
    const resource = match[1].slice(1).split(/[?#]/)[0];
    if (!files.some(candidate => candidate.destination === resource)) throw new Error(`Recurso CSS ausente no pacote: ${resource}`);
  }
}
// Compare private literals only in memory. Values and credentials are never output.
const privateValues = [];
for (const filename of ['.env.agente.local', '.env.reservapiri.local', '.env']) {
  if (!fs.existsSync(path.join(root, filename))) continue;
  for (const [name, value] of Object.entries(parse(fs.readFileSync(path.join(root, filename))))) {
    if (/(?:secret|key|token|password|passphrase|credential|cert|_b64)/i.test(name) && value.length >= 8) privateValues.push({ name, buffer: Buffer.from(value) });
  }
}
for (const file of files) {
  const match = privateValues.find(value => file.buffer.includes(value.buffer));
  if (match || /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(file.buffer.toString('utf8'))) throw new Error(`Conteúdo privado detectado em ${file.destination}; pacote cancelado${match ? ` (${match.name})` : ''}.`);
}
files.sort((left, right) => left.destination.localeCompare(right.destination));

// Small ZIP writer using only Node built-ins, preserving .htaccess on Windows.
const crcTable = Array.from({ length: 256 }, (_, number) => { let crc = number; for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); return crc >>> 0; });
const crc32 = buffer => { let crc = 0xffffffff; for (const byte of buffer) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]; return (crc ^ 0xffffffff) >>> 0; };
function zip(entries) {
  const locals = [], central = []; let offset = 0;
  const stamp = new Date(), year = Math.min(2107, Math.max(1980, stamp.getFullYear()));
  const dosDate = ((year - 1980) << 9) | ((stamp.getMonth() + 1) << 5) | stamp.getDate();
  const dosTime = (stamp.getHours() << 11) | (stamp.getMinutes() << 5) | Math.floor(stamp.getSeconds() / 2);
  for (const entry of entries) {
    const name = Buffer.from(entry.destination), compressed = deflateRawSync(entry.buffer), crc = crc32(entry.buffer);
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt16LE(dosTime, 10); local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(compressed.length, 18); local.writeUInt32LE(entry.buffer.length, 22); local.writeUInt16LE(name.length, 26);
    const record = Buffer.alloc(46); record.writeUInt32LE(0x02014b50); record.writeUInt16LE(20, 4); record.writeUInt16LE(20, 6); record.writeUInt16LE(0x800, 8); record.writeUInt16LE(8, 10);
    record.writeUInt16LE(dosTime, 12); record.writeUInt16LE(dosDate, 14);
    record.writeUInt32LE(crc, 16); record.writeUInt32LE(compressed.length, 20); record.writeUInt32LE(entry.buffer.length, 24); record.writeUInt16LE(name.length, 28); record.writeUInt32LE(offset, 42);
    locals.push(local, name, compressed); central.push(record, name); offset += local.length + name.length + compressed.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}
const manifest = { purpose: 'Somente public_html do subdomínio agent; sem Node, env ou credenciais', generatedAt: new Date().toISOString(),
  files: files.map(file => ({ path: file.destination, bytes: file.buffer.length, sha256: createHash('sha256').update(file.buffer).digest('hex') })) };
if (!checkOnly) {
  fs.mkdirSync(staging, { recursive: true });
  for (const file of files) { const filename = path.join(staging, ...file.destination.split('/')); fs.mkdirSync(path.dirname(filename), { recursive: true }); fs.writeFileSync(filename, file.buffer, { flag: 'wx' }); }
  fs.writeFileSync(zipFile, zip(files), { flag: 'wx' });
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
}
console.log(JSON.stringify({ checked: true, files: files.length, secretsIncluded: false, ...(checkOnly ? {} : { directory: staging, zip: zipFile, manifest: manifestFile }) }));

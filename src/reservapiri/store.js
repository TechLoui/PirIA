import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { propertyBrief } from './catalog.js';
import { migrateAgentData } from './properties.js';

const ownedDirectories = new Set();

export const defaultSettings = () => ({
  enabled: true, agentName: 'Agente Zanotto', model: 'deepseek-flash', temperature: 0.3, priceSource: 'artax', propertyBrief, allowedPhones: ['556282253764'],
  groupBrief: 'Recepção central do Grupo Zanotto. Identifique a propriedade escolhida e o objetivo do contato, acolha dúvidas e ofereça apoio humano quando necessário. Use as informações específicas da propriedade selecionada e as condições da cotação para orientar cada hospedagem.',
  instructions: 'Converse com gentileza, educação e atenção. Entenda primeiro se a pessoa quer tirar dúvidas ou reservar. Responda à necessidade sem forçar a venda. Pergunte como pode chamá-la com naturalidade, sem impedir uma resposta útil. Aproveite os dados já informados. Para reservar, colete apenas o necessário, apresente o resumo, pergunte a forma de pagamento e gere o checkout. Seja proativo sem pressionar e ofereça apoio humano quando necessário.',
  deepseekApiKey: ''
});

/** Single-process, atomic local storage. Mount this directory on a persistent volume. */
export function createStore(directory) {
  directory = path.resolve(directory);
  if (ownedDirectories.has(directory)) throw new Error('O armazenamento do ReservaPiri já está em uso. Use uma única instância por volume.');
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const filename = path.join(directory, 'state.json');
  const lockfile = path.join(directory, 'process.lock');
  try {
    fs.writeFileSync(lockfile, String(process.pid), { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const pid = Number(fs.readFileSync(lockfile, 'utf8'));
    // Containers can restart with the same PID. The in-process ownership set
    // distinguishes a second opener from a stale lock left by a previous process.
    let alive = pid !== process.pid;
    if (alive) try { process.kill(pid, 0); } catch (e) { if (e.code === 'ESRCH') alive = false; }
    if (alive) throw new Error('O armazenamento do ReservaPiri já está em uso. Use uma única instância por volume.');
    fs.unlinkSync(lockfile);
    fs.writeFileSync(lockfile, String(process.pid), { flag: 'wx', mode: 0o600 });
  }
  let data;
  try {
    data = fs.existsSync(filename) ? JSON.parse(fs.readFileSync(filename, 'utf8'))
      : { version: 1, settings: defaultSettings(), conversations: [], bookings: [], messageIds: [] };
    if (data.version !== 1 || !Array.isArray(data.bookings) || !Array.isArray(data.conversations)) throw new Error('Formato inválido');
    data.settings = { ...defaultSettings(), ...data.settings };
    migrateAgentData(data);
  } catch {
    fs.unlinkSync(lockfile);
    throw new Error('Não foi possível ler o estado ReservaPiri. Preserve state.json e restaure um backup.');
  }
  const tokenFile = path.join(directory, 'admin-token.txt');
  const configuredToken = process.env.AGENTE_ADMIN_TOKEN || process.env.RESERVAPIRI_ADMIN_TOKEN;
  const adminToken = configuredToken || (fs.existsSync(tokenFile) && fs.readFileSync(tokenFile, 'utf8').trim()) || randomBytes(32).toString('hex');
  if (adminToken.length < 24) { fs.unlinkSync(lockfile); throw new Error('RESERVAPIRI_ADMIN_TOKEN deve ter ao menos 24 caracteres.'); }
  if (!configuredToken) fs.writeFileSync(tokenFile, adminToken, { mode: 0o600 });
  let closed = false;
  const save = () => {
    if (closed) throw new Error('Armazenamento encerrado.');
    const temp = `${filename}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(temp, filename);
  };
  save();
  ownedDirectories.add(directory);
  return {
    data, adminToken, tokenFile, save,
    close() { if (!closed) { save(); closed = true; fs.unlinkSync(lockfile); ownedDirectories.delete(directory); } }
  };
}

import { open } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createNagabotFirebase } from '../src/nagabot/firebase.js';
import { createFirestoreRepository } from '../src/nagabot/repository.js';
import { createVault } from '../src/nagabot/vault.js';
import { createCrmProspectsService } from '../src/nagabot/crm-prospects.js';
import { createClientRegistrationService } from '../src/nagabot/client-registration.js';

// Explicit one-time preparation. Never creates a user, tenant, charge or message.
if (!process.argv.includes('--confirm')) throw Error('Use --confirm para preparar os convites da lista autorizada.');
const target = process.argv[process.argv.indexOf('--out') + 1];
const output = resolve(target || 'output/PiriTur-Links-Cadastro.txt');
if (!output.startsWith(resolve('output') + '\\') && !output.startsWith(resolve('output') + '/')) throw Error('O arquivo de entrega deve ficar em output/.');
const file = await open(output, 'wx', 0o600);
let firebase;
try {
  firebase = await createNagabotFirebase(process.env);
  const repository = createFirestoreRepository(firebase.db), vault = createVault({ masterKey: process.env.NAGABOT_ENCRYPTION_KEY });
  const admins = (await repository.listUsers()).filter(user => user.platformRole === 'superadmin' && user.status === 'active');
  if (admins.length !== 1) throw Error('Escolha explicitamente o administrador responsável antes de preparar convites.');
  const actor = { uid: admins[0].uid }, prospects = createCrmProspectsService({ repository });
  const imported = await prospects.importInitialAdmin(actor, { confirm: true });
  const { prospects: list } = await prospects.listAdmin(actor);
  const registrations = createClientRegistrationService({ repository, vault, publicUrl: process.env.PIRITUR_REGISTRATION_PUBLIC_URL || 'https://piritur.com.br' });
  const { invitations } = await registrations.listAdmin(actor);
  await file.write('PiriTur · Links individuais para cadastro\n\nCada cliente preenche seus próprios dados. A equipe confere antes de aprovar.\nOs links têm validade de 14 dias. Não há cobrança ou mensagem automática.\n\n');
  let created = 0, existing = 0;
  for (const prospect of list.filter(value => value.source === 'user_list_2026-12-03')) {
    if (invitations.some(value => value.prospectId === prospect.id && ['invited','submitted','approved'].includes(value.status))) { existing++; await file.write(`${prospect.name}\nJá possui um convite ou cadastro em andamento na central.\n\n`); continue; }
    const result = await registrations.createAdmin(actor, { prospectId: prospect.id, expiresInDays: 14 });
    const direct = new URL(result.registrationUrl); direct.host = 'nagabot-production.up.railway.app';
    await file.write(`${prospect.name}\nSite: ${result.registrationUrl}\nAcesso direto enquanto publica o site: ${direct.href}\n\n`);
    await file.sync(); created++;
  }
  console.log(JSON.stringify({ prospectsCreated: imported.created, invitationsCreated: created, existing, output }));
} finally { await file.close(); await firebase?.close(); }

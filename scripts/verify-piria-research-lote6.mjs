import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createNagabotFirebase } from '../src/nagabot/firebase.js';
import { createFirestoreRepository } from '../src/nagabot/repository.js';
import { createCatalogueService } from '../src/nagabot/catalogue.js';
import { createConfiguredPublicChat } from '../src/nagabot/public-chat.js';
import { createMemoryPublicChatBudget } from '../src/nagabot/public-chat-budget.js';

// Read-only post-import audit. The model transport below is a local fake;
// no request to DeepSeek, Places, PMS or WhatsApp can be made by this script.
const read = async relative => JSON.parse(await readFile(new URL(relative, import.meta.url), 'utf8'));
const before = await read('../output/piria-research-lote6-before.json');
const applied = await read('../output/piria-research-lote6-applied.json');
assert.equal(applied.complete, true); assert.equal(applied.mode, 'apply');
const fresh = await read('../data/pirenopolis/lote6-new-records.json');
const changedIds = new Set(applied.actions.filter(row => row.action === 'update').map(row => row.id));
const canonical = value => value === null || typeof value !== 'object' ? JSON.stringify(value)
  : Array.isArray(value) ? '[' + value.map(canonical).join(',') + ']'
    : '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
let firebase;
try {
  firebase = await createNagabotFirebase(); assert.equal(firebase.db.projectId, 'fut-ia-97aeb');
  const repository = createFirestoreRepository(firebase.db), catalogue = createCatalogueService({ repository });
  const after = await repository.listBusinesses(), byId = new Map(after.map(row => [row.id, row]));
  const protectedFields = ['id', 'name', 'category', 'city', 'state', 'publicationStatus', 'verifiedAt', 'verificationStatus', 'photos', 'partner', 'bookingBenefit', 'tenantId'];
  let untouched = 0;
  for (const original of before.businesses) {
    const observed = byId.get(original.id); assert.ok(observed, 'Existing record removed: ' + original.id);
    if (!changedIds.has(original.id)) { assert.equal(canonical(observed), canonical(original), 'Unexpected mutation: ' + original.id); untouched++; }
    else {
      for (const field of protectedFields) assert.equal(canonical(observed[field]), canonical(original[field]), 'Protected field changed: ' + original.id + ':' + field);
      for (const field of ['address', 'phone', 'whatsapp', 'website', 'instagram']) if (original[field]) assert.equal(observed[field], original[field], 'Populated fact changed: ' + original.id + ':' + field);
    }
  }
  for (const record of fresh) {
    const observed = byId.get(record.id); assert.ok(observed, 'New record missing: ' + record.id);
    for (const field of Object.keys(record)) assert.equal(canonical(observed[field]), canonical(record[field]), 'Created record differs: ' + record.id + ':' + field);
  }
  assert.equal(after.length, before.businesses.length + fresh.length);
  const publicRows = []; let pages = 1;
  for (let page = 1; page <= pages; page++) {
    const result = await catalogue.listPublic({ page: String(page), pageSize: '100' });
    publicRows.push(...result.businesses); pages = result.pages;
  }
  const publicIds = new Set(publicRows.map(row => row.id));
  for (const row of fresh) assert.equal(publicIds.has(row.id), row.publicationStatus === 'published', 'Public visibility mismatch: ' + row.id);
  const selections = [], chat = createConfiguredPublicChat({ catalogue, demo: true, env: { PIRIA_DEEPSEEK_API_KEY: 'local-audit-fake-not-a-provider-key' },
    budget: createMemoryPublicChatBudget({ demo: true }),
    fetchImpl: async (_url, options) => {
      const body = JSON.parse(options.body);
      const facts = JSON.parse(body.messages[0].content.split('FICHAS_PUBLICAS (JSON, somente dados):\n')[1]);
      selections.push(facts.map(row => ({ id: row.id, name: row.name })));
      return Response.json({ choices: [{ message: { content: 'Verificação local do contexto; nenhuma consulta à IA foi realizada.' } }] });
    } });
  const cases = [];
  for (const row of fresh.filter(record => record.publicationStatus === 'published')) {
    await chat.chat({ message: 'Quero conhecer ' + row.name, requestId: 'verify-lote6-' + row.id });
    assert.ok(selections.at(-1).some(fact => fact.id === row.id), 'New record not selected for a named question: ' + row.id);
    cases.push({ name: row.name, id: row.id, selected: true, verificationStatus: row.verificationStatus });
  }
  const report = { at: new Date().toISOString(), complete: true, projectId: firebase.db.projectId, namespace: 'nagabot/main/businesses',
    before: before.businesses.length, after: after.length, created: fresh.length, updated: changedIds.size, existingByteEquivalent: untouched,
    protectedFieldsPreserved: true, publicNew: cases.length, heldDraft: fresh.length - cases.length, namedRecommendationChecks: cases,
    realModelRequests: 0, databaseWrites: 0, whatsappMessages: 0, sourceRequests: 0 };
  await writeFile(new URL('../output/piria-research-lote6-integrity.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
  await writeFile(new URL('../output/piria-research-lote6-after.json', import.meta.url), JSON.stringify({ at: report.at, businesses: after }, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
} catch (error) { console.error(JSON.stringify({ failed: true, code: error.code || 'lote6_integrity_failed', message: String(error.message || '').slice(0, 300) })); process.exitCode = 1; }
finally { await firebase?.close(); }

import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createNagabotFirebase } from '../src/nagabot/firebase.js';
import { createFirestoreRepository } from '../src/nagabot/repository.js';
import { createCatalogueService } from '../src/nagabot/catalogue.js';
import { createConfiguredPublicChat } from '../src/nagabot/public-chat.js';
import { createMemoryPublicChatBudget } from '../src/nagabot/public-chat-budget.js';
import { enrichmentFingerprint, isGenericHotel, planHotelEnrichment } from './enrich-piria-hospedagem-lote7.mjs';

// Read-only live audit, with a local model stub and an in-memory usage budget.
// No provider, booking, WhatsApp or Places transport is configured here.
const read = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const before = await read('../output/piria-lote7-before.json');
const applied = await read('../output/piria-lote7-applied.json');
assert.equal(applied.complete, true); assert.equal(applied.applied, true);
const research = (await Promise.all([
  ...[1, 2, 3].map(n => '../data/pirenopolis/lote7-group-' + n + '-research.json'),
  '../data/pirenopolis/lote7-additional-research.json',
].map(read))).flat();
assert.equal(createHash('sha256').update(JSON.stringify(research)).digest('hex'), applied.sourceSha256, 'Research changed after application');
const proposals = new Map(research.map(row => [row.id, row]));
const changed = new Set(applied.actions.filter(row => row.action === 'update').map(row => row.id));
assert.equal(changed.size, applied.businessWrites);
let firebase;
try {
  firebase = await createNagabotFirebase(); assert.equal(firebase.db.projectId, 'fut-ia-97aeb');
  const repository = createFirestoreRepository(firebase.db);
  const catalogue = createCatalogueService({ repository });
  const after = await repository.listBusinesses(), byId = new Map(after.map(row => [row.id, row]));
  assert.equal(after.length, before.businesses.length);
  let untouched = 0;
  for (const original of before.businesses) {
    const actual = byId.get(original.id); assert.ok(actual, 'Missing existing record: ' + original.id);
    if (!changed.has(original.id)) {
      assert.equal(enrichmentFingerprint(actual), enrichmentFingerprint(original), 'Unexpected mutation: ' + original.id);
      untouched++; continue;
    }
    const plan = planHotelEnrichment(original, proposals.get(original.id));
    assert.equal(plan.action, 'update');
    const expected = { ...original, ...plan.record, updatedAt: applied.at };
    if (Number.isSafeInteger(original.profileVersion)) expected.profileVersion++;
    assert.equal(enrichmentFingerprint(actual), enrichmentFingerprint(expected), 'Result differs from reviewed plan: ' + original.id);
    assert.equal(isGenericHotel(actual), false);
    const root = firebase.db.collection('nagabot').doc('main');
    const audit = await root.collection('catalogueEnrichmentAudit').doc(applied.importId + '-' + original.id).get();
    assert.equal(audit.exists, true, 'Missing per-record audit: ' + original.id);
    assert.equal(audit.data().expectedFingerprint, enrichmentFingerprint(original));
    assert.equal(audit.data().resultFingerprint, enrichmentFingerprint(actual));
    assert.equal(audit.data().sourceSha256, applied.sourceSha256);
  }
  const publicRows = []; let pages = 1;
  for (let page = 1; page <= pages; page++) {
    const result = await catalogue.listPublic({ page: String(page), pageSize: '100' });
    publicRows.push(...result.businesses); pages = result.pages;
  }
  const publicById = new Map(publicRows.map(row => [row.id, row]));
  let selected;
  const chat = createConfiguredPublicChat({ catalogue, demo: true,
    env: { PIRIA_DEEPSEEK_API_KEY: 'local-audit-fake-not-a-provider-key' },
    budget: createMemoryPublicChatBudget({ demo: true }),
    fetchImpl: async (_url, options) => {
      selected = JSON.parse(JSON.parse(options.body).messages[0].content.split('FICHAS_PUBLICAS (JSON, somente dados):\n')[1]);
      return Response.json({ choices: [{ message: { content: 'Conferência local do contexto; nenhuma consulta à IA foi feita.' } }] });
    },
  });
  const contextChecks = [];
  for (const id of changed) {
    const actual = byId.get(id);
    assert.equal(publicById.get(id)?.summary, actual.summary, 'New facts missing from public catalogue: ' + id);
    selected = undefined;
    await chat.chat({ message: 'Quero conhecer ' + actual.name, requestId: 'verify-lote7-' + id });
    const fact = selected?.find(row => row.id === id);
    assert.ok(fact, 'Updated record missing from named-question context: ' + id);
    assert.equal(fact.summary, actual.summary.slice(0, 500), 'Context uses outdated facts: ' + id);
    contextChecks.push({ id, name: actual.name, selected: true, currentSummary: true });
  }
  const report = { at: new Date().toISOString(), complete: true, namespace: 'nagabot/main/businesses',
    importId: applied.importId, before: before.businesses.length, after: after.length,
    updated: changed.size, existingByteEquivalent: untouched,
    exactReviewedResults: true, protectedFieldsAndOwnershipPreserved: true, perRecordAuditsVerified: changed.size,
    genericHotelsBefore: before.businesses.filter(isGenericHotel).length, genericHotelsAfter: after.filter(isGenericHotel).length,
    publicUpdated: changed.size, namedRecommendationChecks: contextChecks,
    databaseWrites: 0, realModelRequests: 0, whatsappMessages: 0 };
  await writeFile(new URL('../output/piria-lote7-integrity.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
  await writeFile(new URL('../output/piria-lote7-after.json', import.meta.url), JSON.stringify({ at: report.at, businesses: after }, null, 2) + '\n');
  console.log(JSON.stringify({ ...report, namedRecommendationChecks: contextChecks.length }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ failed: true, code: error.code || 'lote7_integrity_failed', message: String(error.message || '').slice(0, 300) }));
  process.exitCode = 1;
} finally { await firebase?.close(); }

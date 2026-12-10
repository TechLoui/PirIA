import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { normalizeBusiness } from '../src/nagabot/catalogue.js';

// Offline projection of the already-applied and audited public records.
// Tenant records and private Firestore snapshots never become seed inputs.
const dir = new URL('../data/pirenopolis/', import.meta.url);
const read = async url => JSON.parse(await readFile(url, 'utf8'));
const save = async (url, value) => writeFile(url, JSON.stringify(value, null, 2) + '\n');
const applied = await read(new URL('../output/piria-lote7-applied.json', import.meta.url));
const integrity = await read(new URL('../output/piria-lote7-integrity.json', import.meta.url));
const after = await read(new URL('../output/piria-lote7-after.json', import.meta.url));
assert.equal(applied.complete, true); assert.equal(applied.applied, true);
assert.equal(integrity.complete, true); assert.equal(integrity.importId, applied.importId);
const selected = new Set(applied.actions.filter(row => row.action === 'update').map(row => row.id));
assert.equal(selected.size, applied.businessWrites);
const records = new Map();
for (const row of after.businesses.filter(row => selected.has(row.id))) {
  assert.equal(row.publicationStatus, 'published'); assert.ok(!row.tenantId && !row.partner && !row.bookingBenefit);
  const { createdAt, updatedAt, updatedBy, profileVersion, ...fields } = row;
  records.set(row.id, normalizeBusiness(fields, row.id));
}
assert.equal(records.size, selected.size);
const manifestUrl = new URL('catalogue-inputs.json', dir), manifest = await read(manifestUrl);
const filename = 'lote7-hospedagem-revisions.json', covered = new Set();
let refreshedPriorRevisions = 0;
for (const name of manifest.revisions.filter(name => name !== filename)) {
  const url = new URL(name, dir), rows = await read(url); let changed = false;
  const next = rows.map(row => {
    if (!records.has(row.id)) return row;
    assert.equal(covered.has(row.id), false, 'Duplicate revision ID: ' + row.id);
    covered.add(row.id); refreshedPriorRevisions++; changed = true;
    return records.get(row.id);
  });
  if (changed) await save(url, next);
}
const additional = [...records.values()].filter(row => !covered.has(row.id));
await save(new URL(filename, dir), additional);
if (!manifest.revisions.includes(filename)) manifest.revisions.push(filename);
await save(manifestUrl, manifest);
console.log(JSON.stringify({ complete: true, projectedPublicRecords: records.size,
  refreshedPriorRevisions, additionalRevisions: additional.length, remoteWrites: 0 }));

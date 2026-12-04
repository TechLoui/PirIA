import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadCatalogueWebsiteHints } from '../src/nagabot/catalogue-website-hints.js';

const hint = overrides => ({ id: 'example-business', website: 'https://example.org/', sourceUrl: 'https://goias.cc/api/locais/?cidade=pirenopolis', checkedAt: '2026-12-02', ...overrides });
async function fixture(t, hints, options = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'piria-hints-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, 'hints.json');
  await writeFile(path, options.raw ?? JSON.stringify({ checkedAt: '2026-12-02', hints, ...options.document }));
  return path;
}

test('loader returns deduplicated HTTPS candidates and preserves HTTP provenance on disk', async t => {
  const rows = [hint(), hint({ website: 'https://EXAMPLE.org:443/' }), hint({ website: 'http://another.org/path?a=1', httpsCandidate: 'https://another.org/path?a=1' }), hint({ id: 'other', website: 'https://third.org/' })];
  const path = await fixture(t, rows), original = await readFile(path, 'utf8');
  const result = await loadCatalogueWebsiteHints(path);
  assert.ok(result instanceof Map);
  assert.deepEqual(result.get('example-business'), ['https://example.org/', 'https://another.org/path?a=1']);
  assert.deepEqual(result.get('other'), ['https://third.org/']);
  assert.equal(await readFile(path, 'utf8'), original);
  assert.equal(JSON.parse(original).hints[2].website, 'http://another.org/path?a=1');
});

test('missing file returns an empty map and an explicitly empty manifest stays empty', async t => {
  const path = await fixture(t, []);
  assert.equal((await loadCatalogueWebsiteHints(path)).size, 0);
  assert.equal((await loadCatalogueWebsiteHints(join(path, 'missing'))).size, 0);
});

test('unsafe website and provenance URLs fail closed without returning partial candidates', async t => {
  const invalid = ['javascript:alert(1)', 'ftp://example.org/', 'https://user:secret@example.org/', 'https://127.0.0.1/', 'https://2130706433/', 'https://[::1]/', 'https://localhost/', 'https://host.internal/', 'https://device.local./', 'https://example.org/#section', 'https://example.org/#', 'https://example.org:8443/', 'https://example.org/?api_key=private', 'https://bad_label.org/'];
  for (const website of invalid) {
    const path = await fixture(t, [hint(), hint({ id: 'bad', website })]);
    await assert.rejects(loadCatalogueWebsiteHints(path), { code: 'catalogue_hints_invalid' });
  }
  for (const sourceUrl of ['http://example.org/', 'https://user:secret@example.org/', 'https://192.168.0.2/', 'https://local.lan/', 'https://example.org/#source']) {
    const path = await fixture(t, [hint({ sourceUrl })]);
    await assert.rejects(loadCatalogueWebsiteHints(path), { code: 'catalogue_hints_invalid' });
  }
});

test('HTTP-to-HTTPS is only a proposed protocol change and cannot replace host or path', async t => {
  for (const httpsCandidate of ['https://different.org/', 'https://example.org/other', 'http://example.org/']) {
    const path = await fixture(t, [hint({ website: 'http://example.org/', httpsCandidate })]);
    await assert.rejects(loadCatalogueWebsiteHints(path), { code: 'catalogue_hints_invalid' });
  }
});

test('IDs, provenance dates, JSON shape and volume are validated', async t => {
  for (const overrides of [{ id: '../tenant' }, { id: '' }, { id: 'a'.repeat(129) }, { checkedAt: '2026-02-30' }, { checkedAt: 'not a date' }, { website: null }, { sourceUrl: '' }]) {
    const path = await fixture(t, [hint(overrides)]);
    await assert.rejects(loadCatalogueWebsiteHints(path), { code: 'catalogue_hints_invalid' });
  }
  for (const raw of ['{malformed', '[]', '{}', '{"checkedAt":"2026-12-02","hints":{}}']) {
    const path = await fixture(t, [], { raw });
    await assert.rejects(loadCatalogueWebsiteHints(path), { code: 'catalogue_hints_invalid' });
  }
  const overLimit = await fixture(t, Array.from({ length: 10001 }, () => hint()));
  await assert.rejects(loadCatalogueWebsiteHints(overLimit), { code: 'catalogue_hints_invalid' });
});

test('versioned hints preserve 425 origin rows across 412 canonical IDs without promoting businesses', async () => {
  const data = JSON.parse(await readFile(new URL('../data/pirenopolis/website-hints.json', import.meta.url), 'utf8'));
  const businesses = JSON.parse(await readFile(new URL('../data/pirenopolis/businesses.json', import.meta.url), 'utf8')).businesses;
  const before = JSON.stringify(businesses), ids = new Set(businesses.map(row => row.id));
  const result = await loadCatalogueWebsiteHints();
  assert.equal(data.hints.length, 425);
  assert.equal(result.size, 412);
  assert.equal(data.hints.filter(row => row.website.startsWith('http:')).length, 273);
  for (const [id, urls] of result) { assert.ok(ids.has(id)); assert.ok(urls.every(url => url.startsWith('https:'))); }
  assert.equal(JSON.stringify(businesses), before);
  assert.equal(/(?:^|")[A-Z]:[\\/]|file:\/\//i.test(JSON.stringify(data)), false);
});

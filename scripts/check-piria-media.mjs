import { readFile, writeFile } from 'node:fs/promises';

const dir = new URL('../data/pirenopolis/', import.meta.url);
const { businesses } = JSON.parse(await readFile(new URL('businesses.json', dir), 'utf8'));
const urls = [...new Set(businesses.flatMap(b => b.photos.map(p => p.url)))];
const checks = []; let cursor = 0;
async function worker() {
  while (cursor < urls.length) {
    const url = urls[cursor++];
    try {
      const response = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(8000) });
      const type = response.headers.get('content-type') || '';
      checks.push({ url, status: response.status, type, reachableImage: response.ok && type.startsWith('image/') });
    } catch (error) { checks.push({ url, status: null, reachableImage: false, error: error.name }); }
  }
}
await Promise.all([worker(), worker(), worker()]);
checks.sort((a, b) => a.url.localeCompare(b.url));
const report = { checkedAt: '2026-12-02', method: 'HEAD', downloadedFiles: 0, total: checks.length, reachableImages: checks.filter(check => check.reachableImage).length, needsReview: checks.filter(check => !check.reachableImage).length, checks };
await writeFile(new URL('media-checks.json', dir), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ ...report, checks: report.checks.filter(check => !check.reachableImage) }));

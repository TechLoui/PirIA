import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const template = path.join(root, 'deploy/hostinger/public_html');
const shim = path.join(root, 'test/fixtures/hostinger-curl-shim.php');
const candidates = [process.env.AGENTE_PHP_BIN, 'C:/Users/Lenovo/.codex/tmp/php-hostinger-test/runtime/php.exe', 'php'].filter(Boolean);
const php = candidates.find(candidate => spawnSync(candidate, ['-n', '-v'], { encoding: 'utf8', timeout: 5000, windowsHide: true }).status === 0);
const enabled = { skip: php ? false : 'PHP CLI unavailable; set AGENTE_PHP_BIN to run the real PHP gateway tests' };
const origin = 'https://agent.grupozanottohotelaria.com.br';
const upstream = 'https://agente-zanotto-production.up.railway.app';
const request = (uri, server = {}) => {
  const result = spawnSync(php, ['-n', shim, path.join(template, 'proxy.php')], { cwd: root, encoding: 'utf8', timeout: 5000, windowsHide: true,
    env: { ...process.env, AGENTE_GATEWAY_TEST: Buffer.from(JSON.stringify({ REQUEST_URI: uri, REQUEST_METHOD: 'GET', ...server })).toString('base64') } });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return { status: JSON.parse(result.stderr).status, body: JSON.parse(result.stdout) };
};
const viaProxy = route => `/proxy.php?path=${encodeURIComponent(route)}`;

test('Hostinger PHP templates parse with the real PHP CLI', enabled, () => {
  for (const file of ['proxy.php', 'index.php', 'config.php']) {
    const result = spawnSync(php, ['-n', '-l', path.join(template, file)], { encoding: 'utf8', windowsHide: true });
    assert.equal(result.status, 0, result.stdout + result.stderr);
  }
});

test('explicit proxy route and legacy pretty route preserve the original query without relying on rewrite', enabled, () => {
  const route = '/api/agente/admin/reports?from=2026-12-01&to=2026-12-02&propertyId=casa-jardim-piri&tag=a%2Bb';
  for (const uri of [viaProxy(route), route]) {
    const response = request(uri, { HTTP_COOKIE: 'fixture-session=fixture', HTTP_AUTHORIZATION: 'Bearer fixture', HTTP_ORIGIN: origin });
    assert.equal(response.status, 200); assert.equal(response.body.url, upstream + route);
    assert.equal(response.body.followRedirects, false); assert.equal(response.body.verifyPeer, true); assert.equal(response.body.verifyHost, 2);
    assert.ok(response.body.headers.includes('Cookie: fixture-session=fixture'));
    assert.ok(response.body.headers.includes('Authorization: Bearer fixture'));
  }
  const health = request(viaProxy('/api/health')); assert.equal(health.status, 200); assert.equal(health.body.url, upstream + '/api/health');
});

test('explicit gateway rejects duplicate/array/extra parameters, absolute URLs, traversal, fragments and malformed encoding', enabled, () => {
  const valid = encodeURIComponent('/api/agente/admin/state');
  const invalid = ['/proxy.php', `/proxy.php?path=${valid}&path=${valid}`, `/proxy.php?path[]=${valid}`, `/proxy.php?path=${valid}&url=https://example.test`,
    '/proxy.php?path=%ZZ', '/proxy.php?path=', `/proxy.php?path=${valid}#fragment`,
    viaProxy('https://example.test/api/agente/admin/state'), viaProxy('//example.test/api/agente/admin/state'), viaProxy('/api/agente/admin/../state'),
    viaProxy('/api/agente/admin/%2e%2e/state'), viaProxy('/api/agente/admin/state#fragment'), viaProxy('/api/agente/admin/state\r\nX-Test: 1'),
    viaProxy('/api/agente/admin/\\state'), '/proxy.php?path=%252Fapi%252Fagente%252Fadmin%252Fstate',
    viaProxy('/api/agente/webhooks/itau/pix')];
  for (const uri of invalid) {
    const response = request(uri); assert.ok([400, 404].includes(response.status), uri);
    assert.ok(!response.body.url, 'invalid routes must never reach even the fake transport');
  }
});

test('explicit gateway preserves CSRF, method and body-size guards before transport', enabled, () => {
  const route = viaProxy('/api/agente/admin/auth/login');
  assert.equal(request(route, { REQUEST_METHOD: 'POST', HTTP_ORIGIN: 'https://attacker.test' }).status, 403);
  assert.equal(request(route, { REQUEST_METHOD: 'POST', HTTP_ORIGIN: origin, HTTP_SEC_FETCH_SITE: 'cross-site' }).status, 403);
  assert.equal(request(route, { REQUEST_METHOD: 'OPTIONS' }).status, 405);
  assert.equal(request(viaProxy('/api/health'), { REQUEST_METHOD: 'POST', HTTP_ORIGIN: origin }).status, 405);
  assert.equal(request(route, { REQUEST_METHOD: 'POST', HTTP_ORIGIN: origin, CONTENT_LENGTH: '32769' }).status, 413);
  const allowed = request(route, { REQUEST_METHOD: 'POST', HTTP_ORIGIN: origin });
  assert.equal(allowed.status, 200); assert.equal(allowed.body.method, 'POST');
});

test('index.php serves the fixed local root HTML instead of redirecting into a subfolder', enabled, () => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'agente-php-entry-'));
  try {
    fs.copyFileSync(path.join(template, 'index.php'), path.join(temporary, 'index.php'));
    const content = '<!doctype html><title>Root login fixture</title>';
    fs.writeFileSync(path.join(temporary, 'index.html'), content);
    const result = spawnSync(php, ['-n', path.join(temporary, 'index.php')], { encoding: 'utf8', windowsHide: true });
    assert.equal(result.status, 0); assert.equal(result.stdout, content); assert.equal(result.stderr, '');
    assert.ok(!fs.readFileSync(path.join(template, 'index.php'), 'utf8').includes('Location:'));
  } finally {
    assert.ok(path.resolve(temporary).startsWith(path.resolve(os.tmpdir()) + path.sep));
    fs.rmSync(temporary, { recursive: true });
  }
});

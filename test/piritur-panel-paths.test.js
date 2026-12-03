import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../public/nagabot/panel-paths.js', import.meta.url), 'utf8');
function helper(base, origin = 'https://piritur.com.br') {
  const home = {}, guide = {}, window = {};
  const document = { querySelector: () => base ? { content: base } : null, querySelectorAll: selector => selector === '[data-panel-home]' ? [home] : [guide] };
  vm.runInNewContext(source, { window, document, URL, location: { origin, href: origin + '/painel/' } });
  return { paths: window.PiriturPanelPaths, home, guide };
}

test('panel paths preserve the original root runtime without a configured deployment prefix', () => {
  const { paths, home, guide } = helper();
  assert.equal(paths.base, '/');
  assert.equal(paths.api('/api/nagabot/session'), '/api/nagabot/session');
  assert.equal(paths.asset('/assets/icons/chat.webp'), '/assets/icons/chat.webp');
  assert.equal(home.href, '/'); assert.equal(guide.href, '/explorar');
});

test('private media stays on the preview origin so its session cookie is preserved', () => {
  const { paths } = helper('/painel/', 'https://mutual-antiquewhite-bat-33.hostingersite.com');
  assert.equal(paths.resource('https://piritur.com.br/painel/api/nagabot/tenants/client/media/photo/content'), '/painel/api/nagabot/tenants/client/media/photo/content');
  assert.equal(paths.resource('https://piritur.com.br/painel/api/piria/media/client/photo'), '/painel/api/piria/media/client/photo');
  assert.equal(paths.resource('https://piritur.com.br.evil.test/painel/api/nagabot/session'), 'https://piritur.com.br.evil.test/painel/api/nagabot/session');
});

test('domain panel keeps login, activation, PDF filters and media on the public origin', () => {
  const { paths, home, guide } = helper('/painel/');
  assert.equal(paths.api('/api/nagabot/tenants/client/workspace/report.pdf?from=2026-12-01&to=2026-12-03'), '/painel/api/nagabot/tenants/client/workspace/report.pdf?from=2026-12-01&to=2026-12-03');
  assert.equal(paths.api('/api/piria/access-activation'), '/painel/api/piria/access-activation');
  assert.equal(paths.page('/ativar/'), '/painel/ativar/');
  assert.equal(paths.asset('/assets/brand/piria-avatar.webp'), '/painel/assets/brand/piria-avatar.webp');
  assert.equal(paths.resource('/api/nagabot/tenants/client/media/photo/content'), '/painel/api/nagabot/tenants/client/media/photo/content');
  assert.equal(home.href, '/painel/'); assert.equal(guide.href, '/#explorar');
});

test('already-prefixed resources stay stable and external images never become proxy destinations', () => {
  const { paths } = helper('/painel/');
  assert.equal(paths.api('/painel/api/nagabot/session'), '/painel/api/nagabot/session');
  assert.equal(paths.asset('/painel/assets/icons/chat.webp'), '/painel/assets/icons/chat.webp');
  assert.equal(paths.resource('https://piritur.com.br/api/piria/media/client/photo'), '/painel/api/piria/media/client/photo');
  assert.equal(paths.resource('https://images.example.test/photo.webp'), 'https://images.example.test/photo.webp');
  assert.equal(paths.resource('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');
  assert.throws(() => paths.api('https://other.example.test/api/nagabot/session'));
  assert.throws(() => paths.asset('//other.example.test/image.webp'));
});

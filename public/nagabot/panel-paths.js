(() => {
  'use strict';
  const configured = document.querySelector('meta[name="piritur-panel-base"]')?.content || '/';
  const base = /^\/(?:[A-Za-z0-9_-]+\/)*$/.test(configured) ? configured : '/';
  const prefix = value => {
    if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) throw new TypeError('Use um caminho interno do painel.');
    return base === '/' || value.startsWith(base) ? value : base.slice(0, -1) + value;
  };
  const api = value => {
    const internal = typeof value === 'string' && base !== '/' && value.startsWith(base) ? '/' + value.slice(base.length) : value;
    if (typeof internal !== 'string' || !/^\/api\/(?:nagabot|piria)(?:\/|\?|$)/.test(internal)) throw new TypeError('Use uma rota interna da plataforma.');
    return prefix(internal);
  };
  const page = (value = '/') => value === '/' ? base : prefix(value);
  const resource = value => {
    if (typeof value !== 'string') return value;
    if (/^\/api\/(?:nagabot|piria)(?:\/|\?|$)/.test(value)) return api(value);
    try {
      const url = new URL(value, location.href);
      const internal = base !== '/' && url.pathname.startsWith(base) ? '/' + url.pathname.slice(base.length) : url.pathname;
      const ownOrigin = url.origin === location.origin || base === '/painel/' && url.origin === 'https://piritur.com.br';
      if (ownOrigin && /^\/api\/(?:nagabot|piria)(?:\/|\?|$)/.test(internal)) return api(internal + url.search + url.hash);
    } catch {}
    return value;
  };
  window.PiriturPanelPaths = Object.freeze({ base, asset: prefix, api, page, resource });
  document.querySelectorAll('[data-panel-home]').forEach(link => { link.href = page(); });
  document.querySelectorAll('[data-piritur-explore]').forEach(link => { link.href = base === '/' ? '/explorar' : '/#explorar'; });
})();

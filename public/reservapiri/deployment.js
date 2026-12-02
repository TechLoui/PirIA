(() => {
  'use strict';
  const hostinger = document.querySelector('meta[name="agente-hosting"]')?.getAttribute('content') === 'hostinger-root';
  const prefix = '/api/agente';
  const validToken = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(value);
  function apiUrl(path = '') {
    if (typeof path !== 'string' || path && (!path.startsWith('/') || path.startsWith('//')) || /[\\#\x00-\x20]/.test(path)) throw new TypeError('Caminho da API inválido.');
    const full = prefix + path, parsed = new URL(full, location.origin);
    let decoded;
    try { decoded = decodeURIComponent(path.split('?')[0]); } catch { throw new TypeError('Caminho da API inválido.'); }
    if (!(parsed.pathname === prefix || parsed.pathname.startsWith(prefix + '/')) || /[\\\x00-\x1f]/.test(decoded) || decoded.split('/').some(segment => segment === '.' || segment === '..')) throw new TypeError('Caminho da API inválido.');
    return hostinger ? '/proxy.php?path=' + encodeURIComponent(full) : full;
  }
  function checkoutToken(value = location) {
    try {
      const url = value instanceof URL ? value : new URL(value.href || `${value.origin || location.origin}${value.pathname || '/'}${value.search || ''}`);
      if (url.origin !== location.origin) return '';
      const legacy = url.pathname.match(/^\/(?:(?:agente|reservapiri)\/)?checkout\/([^/]+)\/?$/);
      const page = /^\/(?:(?:agente|reservapiri)\/)?checkout\.html$/.test(url.pathname);
      if (!legacy && !page) return '';
      if (url.searchParams.has('token')) { const token = url.searchParams.get('token'); return validToken(token) ? token : ''; }
      if (!legacy) return '';
      const token = decodeURIComponent(legacy[1]);
      return validToken(token) ? token : '';
    } catch { return ''; }
  }
  function checkoutUrl(value = '', fallbackToken = '') {
    let token = validToken(fallbackToken) ? fallbackToken : '';
    if (!token && value) { try { token = checkoutToken(new URL(value, location.origin)); } catch {} }
    if (!token) return '';
    return location.origin + (hostinger ? '/checkout.html?token=' : '/agente/checkout/') + encodeURIComponent(token);
  }
  window.agenteDeployment = Object.freeze({ hosting: hostinger ? 'hostinger-root' : 'node', apiUrl, checkoutToken, checkoutUrl });
})();

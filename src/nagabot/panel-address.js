/** Public addresses belong to the PiriTur site, independently of the worker host. */
export const DEFAULT_PANEL_PUBLIC_URL = 'https://piritur.com.br/painel/';

export function panelPublicBase(value = DEFAULT_PANEL_PUBLIC_URL) {
  let url;
  try { url = new URL(value); } catch { throw Error('Configure o endereço público do painel.'); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash || url.protocol !== 'https:' && !(url.protocol === 'http:' && local) || !/^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]*\/?$/.test(url.pathname)) throw Error('Configure um endereço público seguro para o painel.');
  url.pathname = url.pathname.replace(/\/$/, '') + '/';
  return url;
}

export function panelApiPath(publicUrl, path) {
  if (typeof path !== 'string' || !path.startsWith('/api/')) throw Error('Caminho de API inválido.');
  return panelPublicBase(publicUrl).pathname.replace(/\/$/, '') + path;
}

export function panelApiUrl(publicUrl, path) {
  const base = panelPublicBase(publicUrl);
  return new URL(panelApiPath(base.href, path), base.origin).href;
}

import { createHash, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { panelPublicBase } from './panel-address.js';

/** The bridge authenticates transport only; normal user/tenant authorization still applies. */
export function createHostingerBridge({ key = '', required = false, publicUrl } = {}) {
  if (typeof required !== 'boolean' || typeof key !== 'string' || key && !/^[A-Za-z0-9_-]{32,256}$/.test(key) || required && !key) throw Error('Configure a chave privada da ponte Hostinger antes de exigir seu uso.');
  const base = panelPublicBase(publicUrl), digest = value => createHash('sha256').update(value).digest();
  const expected = key ? digest(key) : null;
  const authenticated = req => {
    const provided = req.get('x-piritur-bridge');
    return Boolean(expected && typeof provided === 'string' && provided.length <= 256 && timingSafeEqual(expected, digest(provided)));
  };
  const middleware = (req, res, next) => {
    req.piriturBridgeVerified = authenticated(req);
    if (req.piriturBridgeVerified) {
      // PHP sends REMOTE_ADDR; an unauthenticated visitor can never choose a limiter key.
      const address = req.get('x-piritur-client-ip');
      if (typeof address === 'string' && address.length <= 45 && /^[A-Fa-f0-9:.]+$/.test(address) && isIP(address)) Object.defineProperty(req, 'ip', { value: address, configurable: true });
      return next();
    }
    // During rollout, remove the worker UI before requiring the new PHP bridge for APIs.
    // Existing public-site gateways keep working until their Hostinger upload is verified.
    if (expected && ['GET', 'HEAD'].includes(req.method) && !req.path.startsWith('/api/')) {
      const destination = /^\/ativar\/?$/.test(req.path) ? new URL('ativar/', base) : /^\/cadastro\/?$/.test(req.path) ? new URL('/cadastro/', base) : /^\/explorar\/?$/.test(req.path) ? new URL('/#explorar', base) : base;
      return res.set('Cache-Control', 'no-store').redirect(302, destination.href);
    }
    if (!required || req.path === '/api/health' && ['GET', 'HEAD'].includes(req.method)) return next();
    return res.set('Cache-Control', 'no-store').status(404).json({ error: 'Página não encontrada.', code: 'NOT_FOUND' });
  };
  return { middleware, required };
}

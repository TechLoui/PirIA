import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { assertId, failure } from './policy.js';
import { normalizeKind } from './providers.js';

export function createVault({ masterKey } = {}) {
  const key = Buffer.isBuffer(masterKey) ? Buffer.from(masterKey) : typeof masterKey === 'string' && /^[a-f\d]{64}$/i.test(masterKey) ? Buffer.from(masterKey, 'hex') : typeof masterKey === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(masterKey) ? Buffer.from(masterKey, 'base64') : null;
  if (key?.length !== 32) throw failure('Configure a chave mestra privada do Nagabot com 32 bytes.', 'vault_key_required', 503);
  const scope = context => {
    if (!context || !['sandbox', 'production'].includes(context.environment)) throw failure('Contexto de credencial inválido.', 'invalid_vault_context');
    return JSON.stringify(['nagabot', 1, assertId(context.tenantId), normalizeKind(context.kind), assertId(context.provider), context.environment, assertId(context.version)]);
  };
  const derive = aad => Buffer.from(hkdfSync('sha256', key, Buffer.from('nagabot-credential-vault-v1'), Buffer.from(aad), 32));
  return {
    seal(value, context) {
      const aad = scope(context), iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', derive(aad), iv);
      cipher.setAAD(Buffer.from(aad));
      const plaintext = JSON.stringify(value);
      if (!plaintext || Buffer.byteLength(plaintext) > 100000) throw failure('Credencial inválida.', 'invalid_credentials');
      const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
      return { schema: 1, algorithm: 'aes-256-gcm', iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: encrypted.toString('base64') };
    },
    open(wire, context) {
      try {
        const aad = scope(context);
        if (wire?.schema !== 1 || wire.algorithm !== 'aes-256-gcm' || !/^[A-Za-z0-9+/]+={0,2}$/.test(wire.iv) || Buffer.from(wire.iv, 'base64').length !== 12 || Buffer.from(wire.tag, 'base64').length !== 16 || typeof wire.ciphertext !== 'string' || wire.ciphertext.length > 140000) throw Error('invalid');
        const decipher = createDecipheriv('aes-256-gcm', derive(aad), Buffer.from(wire.iv, 'base64'));
        decipher.setAAD(Buffer.from(aad)); decipher.setAuthTag(Buffer.from(wire.tag, 'base64'));
        return JSON.parse(Buffer.concat([decipher.update(Buffer.from(wire.ciphertext, 'base64')), decipher.final()]).toString('utf8'));
      } catch { throw failure('Não foi possível autenticar esta credencial no contexto solicitado.', 'vault_integrity_failed', 503); }
    },
  };
}
export const createCredentialVault = createVault;

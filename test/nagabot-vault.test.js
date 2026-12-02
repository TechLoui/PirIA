import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createVault } from '../src/nagabot/vault.js';

const context = { tenantId: 'tenant-a', kind: 'payments', provider: 'asaas', environment: 'sandbox', version: 'version-1' };

test('cofre Nagabot autentica o contexto completo e usa nonces novos', () => {
  const vault = createVault({ masterKey: randomBytes(32) }), credentials = { apiKey: 'not-a-real-api-key' };
  const wire = vault.seal(credentials, context), second = vault.seal(credentials, context);
  assert.deepEqual(vault.open(wire, context), credentials);
  assert.notEqual(wire.iv, second.iv); assert.notEqual(wire.ciphertext, second.ciphertext);
  assert.ok(!JSON.stringify(wire).includes(credentials.apiKey));
  for (const [key, value] of Object.entries({ tenantId: 'tenant-b', kind: 'pms', provider: 'itau', environment: 'production', version: 'version-2' })) {
    assert.throws(() => vault.open(wire, { ...context, [key]: value }), { code: 'vault_integrity_failed' });
  }
});

test('cofre rejeita conteúdo adulterado e chave de outro ambiente', () => {
  const vault = createVault({ masterKey: randomBytes(32) }), wire = vault.seal({ apiKey: 'dummy' }, context);
  const changed = Buffer.from(wire.ciphertext, 'base64'); changed[0] ^= 1;
  assert.throws(() => vault.open({ ...wire, ciphertext: changed.toString('base64') }, context), { code: 'vault_integrity_failed' });
  assert.throws(() => createVault({ masterKey: randomBytes(32) }).open(wire, context), { code: 'vault_integrity_failed' });
  assert.throws(() => createVault({ masterKey: 'short' }), { code: 'vault_key_required' });
});

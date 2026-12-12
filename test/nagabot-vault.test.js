import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createVault,WHATSAPP_SESSION_MAX_BYTES } from '../src/nagabot/vault.js';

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

test('large WhatsApp session envelopes retain authenticated scope without raising ordinary credential limits',()=>{
 const vault=createVault({masterKey:randomBytes(32)}),session={tenantId:'platform',kind:'payments',provider:'platform-whatsapp',environment:'production',version:'a'.repeat(64)},value={json:'x'.repeat(180000)};
 const wire=vault.seal(value,session);assert.deepEqual(vault.open(wire,session),value);assert.ok(Buffer.byteLength(JSON.stringify({id:session.version,sealed:wire,updatedAt:new Date().toISOString()}))<900000);
 assert.throws(()=>vault.seal(value,context),{code:'invalid_credentials'});assert.throws(()=>vault.open(wire,{...session,tenantId:'other'}),{code:'vault_integrity_failed'});
 assert.throws(()=>vault.seal({json:'x'.repeat(WHATSAPP_SESSION_MAX_BYTES)},session),{code:'invalid_credentials'});
 const tenant={...session,tenantId:'client-a',provider:'tenant-whatsapp'};assert.deepEqual(vault.open(vault.seal(value,tenant),tenant),value);assert.throws(()=>vault.open(wire,tenant),{code:'vault_integrity_failed'});
});

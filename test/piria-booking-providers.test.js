import test from 'node:test';
import assert from 'node:assert/strict';
import { getProvider, validateCredentials } from '../src/nagabot/providers.js';

test('Tô de Férias preserves the confirmed portal identity and keeps undocumented API access pending', () => {
  const provider = getProvider('pms', 'to_de_ferias');
  assert.equal(provider.label, 'Tô de Férias');
  assert.equal(provider.documentation.url, 'https://www.todeferias.com.br/');
  assert.deepEqual(provider.verticals, ['hospedagem']);
  assert.equal(provider.documentation.readiness, 'pending_documentation_and_access');
  assert.deepEqual(provider.fields, []); assert.deepEqual(provider.implementedCapabilities, []);
  assert.throws(() => validateCredentials(provider, { apiKey: 'unverified' }), { code: 'provider_contract_pending' });
  assert.ok(!JSON.stringify(provider).includes('tdfweb.com.br'));
});

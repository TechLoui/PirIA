import test from 'node:test';
import assert from 'node:assert/strict';
import { policyDisplayFields } from '../src/reservapiri/policy-language.js';

test('políticas reais conhecidas ganham exibição PT com 14 dias e 100%, preservando originais', () => {
  const original = {
    cancellationPolicy: 'The guest can cancel free of charge 14 days before arrival The guest must pay 100% the total price in case of cancellation in 14 days prior to arrival.',
    prepaymentPolicy: 'You will need to make a prepayment of  100% the total price  after booking. This prepayment can be charged at any time before the end of the free cancellation period'
  };
  const before = structuredClone(original), quote = { ...original, ...policyDisplayFields(original) };
  assert.equal(quote.cancellationPolicy, before.cancellationPolicy);
  assert.equal(quote.prepaymentPolicy, before.prepaymentPolicy);
  assert.match(quote.cancellationPolicyPt, /gratuito até 14 dias/);
  assert.match(quote.cancellationPolicyPt, /Após esse prazo.*100% do valor total/);
  assert.ok(!/13|7 dias|uma diária|1 diária/.test(quote.cancellationPolicyPt));
  assert.match(quote.prepaymentPolicyPt, /100% do valor total após a reserva/);
  assert.match(quote.prepaymentPolicyPt, /antes do fim do período de cancelamento gratuito/);
  assert.deepEqual(original, before);
});

test('texto desconhecido, alterado ou ausente não recebe uma tradução inferida', () => {
  for (const policies of [
    { cancellationPolicy: 'Free cancellation up to 7 days before arrival; one night afterwards.' },
    { prepaymentPolicy: 'You will need to make a prepayment of 50% after booking.' },
    { cancellationPolicy: '', prepaymentPolicy: null },
    {}
  ]) assert.deepEqual(policyDisplayFields(policies), {});
});

// Exact supplier texts verified in read-only API responses for both houses.
// Whitespace normalization tolerates the supplier's double spaces; no policy
// values or deadlines are inferred from an unfamiliar response.
const normalize = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';

const cancellation = new Map([[
  normalize('The guest can cancel free of charge 14 days before arrival The guest must pay 100% the total price in case of cancellation in 14 days prior to arrival.'),
  'Cancelamento gratuito até 14 dias antes da chegada. Após esse prazo, será cobrado 100% do valor total em caso de cancelamento.'
]]);

const prepayment = new Map([[
  normalize('You will need to make a prepayment of  100% the total price  after booking. This prepayment can be charged at any time before the end of the free cancellation period'),
  'É necessário um pré-pagamento de 100% do valor total após a reserva. Esse valor pode ser cobrado a qualquer momento antes do fim do período de cancelamento gratuito.'
]]);

export function policyDisplayFields({ cancellationPolicy, prepaymentPolicy } = {}) {
  const cancellationPolicyPt = cancellation.get(normalize(cancellationPolicy));
  const prepaymentPolicyPt = prepayment.get(normalize(prepaymentPolicy));
  return {
    ...(cancellationPolicyPt ? { cancellationPolicyPt } : {}),
    ...(prepaymentPolicyPt ? { prepaymentPolicyPt } : {})
  };
}

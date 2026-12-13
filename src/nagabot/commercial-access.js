export const COMMERCIAL_TRIAL_DAYS = 15;
export const commercialDate = value => typeof value === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const endOfDay = value => commercialDate(value) ? Date.parse(value + 'T23:59:59.999-03:00') + 1 : 0;

// Administrative partnership approval alone is not evidence of payment.
// Financial credentials, amounts and contact information never enter this view.
export function commercialAccess(profile, timestamp = Date.now()) {
  if (profile?.partnerStatus !== 'active') return { state: 'inactive', visibleUntil: null };
  const manual = endOfDay(profile.commercialPaidUntil);
  const subscription = profile.subscription;
  const reconciled = subscription?.environment === 'production' && subscription.paymentConfirmed === true && subscription.status === 'paid' ? endOfDay(subscription.nextDueDate) : 0;
  const paidUntil = Math.max(manual, reconciled);
  if (paidUntil > timestamp) return { state: 'paid', visibleUntil: new Date(paidUntil).toISOString() };
  const start = Date.parse(profile.trialStartedAt), end = Date.parse(profile.trialEndsAt);
  if (Number.isFinite(start) && Number.isFinite(end) && end - start === COMMERCIAL_TRIAL_DAYS * 86400000 && start <= timestamp && timestamp < end) return { state: 'trial', visibleUntil: new Date(end).toISOString() };
  return { state: profile.trialStartedAt ? 'expired' : 'awaiting_payment', visibleUntil: null };
}

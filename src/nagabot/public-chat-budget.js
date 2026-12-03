import { createHash } from 'node:crypto';

const invalid = () => Object.assign(new Error('Orçamento do atendimento indisponível.'), { status: 503, code: 'CHAT_BUDGET_UNAVAILABLE' });
const receipt = requestId => createHash('sha256').update(requestId).digest('hex');
function checked({ day, limit, requestId }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isInteger(limit) || limit < 1 || limit > 1000 || typeof requestId !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(requestId)) throw invalid();
  return receipt(requestId);
}
function nextReservation(previous, { day, limit, requestId }, now) {
  const id = checked({ day, limit, requestId });
  const requests = previous?.requests ?? 0;
  const requestIds = previous?.requestIds ?? {};
  if (!Number.isInteger(requests) || requests < 0 || requests > 1000 || !requestIds || typeof requestIds !== 'object' || Array.isArray(requestIds) || Object.keys(requestIds).length > 1000) throw invalid();
  if (Object.hasOwn(requestIds, id)) return { allowed: false, duplicate: true };
  if (requests >= limit) return { allowed: false, duplicate: false };
  return { allowed: true, record: { date: day, requests: requests + 1, requestIds: { ...requestIds, [id]: true }, updatedAt: new Date(now()).toISOString() } };
}

/** Counters contain no prompts, replies, IPs, guest details or provider credentials. */
export function createFirestorePublicChatBudget({ db, now = Date.now } = {}) {
  if (!db || typeof db.runTransaction !== 'function' || typeof db.collection !== 'function') throw invalid();
  return {
    provider: 'firestore', durable: true,
    async reserve(input) {
      checked(input);
      const ref = db.collection('nagabot').doc('main').collection('publicChatUsage').doc(input.day);
      return db.runTransaction(async transaction => {
        const snapshot = await transaction.get(ref);
        const result = nextReservation(snapshot.exists ? snapshot.data() : null, input, now);
        if (result.allowed) transaction.set(ref, result.record);
        return { allowed: result.allowed, duplicate: Boolean(result.duplicate) };
      });
    },
  };
}

/** Explicit local/test mode only. Production must use the durable transaction above. */
export function createMemoryPublicChatBudget({ demo = false, now = Date.now } = {}) {
  if (!demo) throw invalid();
  const days = new Map();
  return {
    provider: 'memory', durable: false,
    async reserve(input) {
      const result = nextReservation(days.get(input.day), input, now);
      if (result.allowed) days.set(input.day, result.record);
      for (const day of days.keys()) if (day !== input.day) days.delete(day);
      return { allowed: result.allowed, duplicate: Boolean(result.duplicate) };
    },
  };
}

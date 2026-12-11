import { createHash } from 'node:crypto';

const invalid = () => Object.assign(new Error('Orçamento do atendimento indisponível.'), { status: 503, code: 'CHAT_BUDGET_UNAVAILABLE' });
const receipt = requestId => createHash('sha256').update(requestId).digest('hex');
function checked({ day, limit, requestId }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || limit !== null && (!Number.isInteger(limit) || limit < 1 || limit > 1000) || typeof requestId !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(requestId)) throw invalid();
  return receipt(requestId);
}
function nextReservation(previous, { day, limit, requestId }, now, duplicate = false) {
  const id = checked({ day, limit, requestId });
  const requests = previous?.requests ?? 0;
  const requestIds = previous?.requestIds ?? {};
  if (!Number.isSafeInteger(requests) || requests < 0 || requests === Number.MAX_SAFE_INTEGER || !requestIds || typeof requestIds !== 'object' || Array.isArray(requestIds) || Object.keys(requestIds).length > 1000) throw invalid();
  if (duplicate || Object.hasOwn(requestIds, id)) return { allowed: false, duplicate: true };
  if (limit !== null && requests >= limit) return { allowed: false, duplicate: false };
  // Keep legacy hashes readable without growing an unbounded Firestore document.
  return { allowed: true, record: { date: day, requests: requests + 1, requestIds, updatedAt: new Date(now()).toISOString() } };
}

/** Counters contain no prompts, replies, IPs, guest details or provider credentials. */
export function createFirestorePublicChatBudget({ db, now = Date.now } = {}) {
  if (!db || typeof db.runTransaction !== 'function' || typeof db.collection !== 'function') throw invalid();
  return {
    provider: 'firestore', durable: true,
    async reserve(input) {
      const id = checked(input), root = db.collection('nagabot').doc('main');
      const ref = root.collection('publicChatUsage').doc(input.day);
      const requestRef = root.collection('publicChatReceipts').doc(receipt(input.day + ':' + id));
      return db.runTransaction(async transaction => {
        const [snapshot, savedRequest] = await Promise.all([transaction.get(ref), transaction.get(requestRef)]);
        const result = nextReservation(snapshot.exists ? snapshot.data() : null, input, now, savedRequest.exists);
        if (result.allowed) {
          transaction.set(ref, result.record);
          transaction.set(requestRef, {date:input.day, createdAt:new Date(now()).toISOString()});
        }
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
      const id = checked(input), previous = days.get(input.day);
      const result = nextReservation(previous?.record, input, now, previous?.receipts.has(id));
      if (result.allowed) { const receipts = previous?.receipts || new Set(); receipts.add(id); days.set(input.day, {record:result.record,receipts}); }
      for (const day of days.keys()) if (day !== input.day) days.delete(day);
      return { allowed: result.allowed, duplicate: Boolean(result.duplicate) };
    },
  };
}

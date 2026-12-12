import { assertId, failure, requireTenantRole } from './policy.js';
const copy = value => value == null ? null : structuredClone(value);
const invalid = () => failure('Reserva da assistente inválida.', 'tenant_ai_budget_invalid');
const usageId = input => input.purpose === 'profile_revision' ? 'revision-' + input.day : input.day;
const validate = input => {
  assertId(input.tenantId); if (!/^[a-f0-9]{64}$/.test(input.requestHash) || !/^[a-f0-9]{64}$/.test(input.fingerprint) || !/^20\d\d-\d{2}-\d{2}$/.test(input.day) || !Number.isFinite(Date.parse(input.day)) || new Date(input.day).toISOString().slice(0,10) !== input.day || !Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100 || !Number.isInteger(input.globalLimit??100)||(input.globalLimit??100)<1||(input.globalLimit??100)>1000|| !Number.isFinite(Date.parse(input.at))) throw invalid();
  if (input.purpose !== undefined && input.purpose !== 'profile_revision') throw invalid();
};
const access = (input, tenant, user, settings) => {
  if (!tenant || tenant.status !== 'active') throw failure('Cliente inativo.', 'tenant_suspended', 403);
  if (!input.internal) { if (!user || user.uid !== input.actorUid || user.status !== 'active') throw failure('Acesso não autorizado.', 'access_denied', 403); requireTenantRole(user, tenant, ['admin']); }
  if (tenant.modules?.ia !== true && user?.platformRole !== 'superadmin') throw failure('Módulo não habilitado.', 'module_disabled', 403);
  if (input.internal && settings?.ai?.enabled !== true) throw failure('Assistente desativada neste cliente.', 'tenant_ai_disabled', 409);
  return Math.min(input.limit, Number.isInteger(settings?.ai?.dailyLimit) && settings.ai.dailyLimit >= 1 && settings.ai.dailyLimit <= 100 ? settings.ai.dailyLimit : 20);
};
const reserve = (input, tenant, user, settings, previousReceipt, previousUsage, previousGlobal) => {
  validate(input); const limit = access(input, tenant, user, settings), count = previousUsage?.count || 0;
  if(previousUsage&&(previousUsage.id!==usageId(input)||previousUsage.tenantId!==input.tenantId||previousUsage.day!==input.day)||previousGlobal&&(previousGlobal.id!==input.day||previousGlobal.day!==input.day))throw invalid();
  if (!Number.isSafeInteger(count) || count < 0 || count > 100) throw invalid();
  if (previousReceipt) {
    if(previousReceipt.id!=='ai-'+input.requestHash||previousReceipt.tenantId!==input.tenantId)throw invalid();
    if (previousReceipt.fingerprint !== input.fingerprint) throw failure('Este identificador já pertence a outra pergunta.', 'tenant_ai_request_conflict', 409);
    return { response: { allowed: false, duplicate: true, receipt: previousReceipt, count, limit } };
  }
  if (count >= limit) return { response: { allowed: false, duplicate: false, count, limit } };
  const globalCount=previousGlobal?.count||0;if(!Number.isSafeInteger(globalCount)||globalCount<0||globalCount>1000)throw invalid();
  if(globalCount>=(input.globalLimit??100))return{response:{allowed:false,duplicate:false,globalLimited:true,count,limit}};
  const receipt = { id: 'ai-' + input.requestHash, tenantId: input.tenantId, requestHash: input.requestHash, fingerprint: input.fingerprint, day: input.day, status: 'pending', reply: '', createdAt: input.at, updatedAt: input.at };
  const usage = { id: usageId(input), tenantId: input.tenantId, day: input.day, count: count + 1, createdAt: previousUsage?.createdAt || input.at, updatedAt: input.at };
  const globalUsage={id:input.day,day:input.day,count:globalCount+1,createdAt:previousGlobal?.createdAt||input.at,updatedAt:input.at};
  return { receipt, usage, globalUsage, response: { allowed: true, duplicate: false, receipt, count: count + 1, limit } };
};
const finish = (input, previous) => {
  assertId(input.tenantId);
  if (!previous || previous.fingerprint !== input.fingerprint || previous.requestHash !== input.requestHash || !['completed','failed'].includes(input.status) || typeof input.reply !== 'string' || input.reply.length > 6000 || !Number.isFinite(Date.parse(input.at))) throw invalid();
  if (previous.status !== 'pending') return previous;
  if(input.booking!==undefined&&(!input.booking||input.booking.provider!=='artax'||input.booking.readOnly!==true||!Array.isArray(input.booking.rates)||input.booking.rates.length>12||JSON.stringify(input.booking).length>40000))throw invalid();
  return { ...previous, status: input.status, reply: input.status === 'completed' ? input.reply : '',...(input.status==='completed'&&input.booking?{booking:copy(input.booking)}:{}), updatedAt: input.at };
};
export function createMemoryTenantAiBudget({ serial, record, users, tenants, workspaceRecords }) {
  const key = (tid, kind, id) => `${tid}/${kind}/${id}`;
  const globalUsage=new Map();
  return {
    reserveTenantAiRequest(input) { return serial(() => {
      validate(input); const tid = input.tenantId, rid = 'ai-' + input.requestHash;
      const result = reserve(input, tenants.get(tid), input.actorUid ? users.get(input.actorUid) : null, workspaceRecords.get(key(tid,'settings','main')), workspaceRecords.get(key(tid,'receipts',rid)), workspaceRecords.get(key(tid,'usage',usageId(input))),globalUsage.get(input.day));
      if (result.receipt) { const receipt=record(result.receipt),usage=record(result.usage),global=record(result.globalUsage);workspaceRecords.set(key(tid,'receipts',rid), receipt); workspaceRecords.set(key(tid,'usage',usageId(input)), usage);globalUsage.set(input.day,global); }
      return copy(result.response);
    }); },
    completeTenantAiRequest(input) { return serial(() => { const tid = assertId(input.tenantId); if (tenants.get(tid)?.status !== 'active') throw failure('Cliente inativo.', 'tenant_suspended',403); const path = key(tid,'receipts','ai-'+input.requestHash), next = record(finish(input, workspaceRecords.get(path))); workspaceRecords.set(path,next); return copy(next); }); },
  };
}
export function createFirestoreTenantAiBudget({ db, root, record }) {
  const ref = (tid, kind, id) => root.collection('tenants').doc(assertId(tid)).collection('workspace_'+kind).doc(assertId(id));
  return {
    reserveTenantAiRequest(input) { return db.runTransaction(async tx => {
      validate(input); const tid = input.tenantId, rid = 'ai-' + input.requestHash;
      const globalRef=root.collection('tenantAIUsage').doc(input.day);
      const [tenant,user,settings,receipt,usage,global] = await Promise.all([tx.get(root.collection('tenants').doc(tid)), input.actorUid ? tx.get(root.collection('users').doc(assertId(input.actorUid))) : null, tx.get(ref(tid,'settings','main')),tx.get(ref(tid,'receipts',rid)),tx.get(ref(tid,'usage',usageId(input))),tx.get(globalRef)]);
      const result = reserve(input, tenant.exists ? tenant.data() : null, user?.exists ? user.data() : null,settings.exists ? settings.data() : null,receipt.exists ? receipt.data() : null,usage.exists ? usage.data() : null,global.exists?global.data():null);
      if(result.receipt){tx.set(ref(tid,'receipts',rid),record(result.receipt));tx.set(ref(tid,'usage',usageId(input)),record(result.usage));tx.set(globalRef,record(result.globalUsage));} return result.response;
    }); },
    completeTenantAiRequest(input) { return db.runTransaction(async tx => { const tid = assertId(input.tenantId), rid = 'ai-'+input.requestHash; const [tenant,saved] = await Promise.all([tx.get(root.collection('tenants').doc(tid)),tx.get(ref(tid,'receipts',rid))]); if (!tenant.exists || tenant.data().status !== 'active') throw failure('Cliente inativo.', 'tenant_suspended',403); const next = record(finish(input,saved.exists?saved.data():null)); tx.set(ref(tid,'receipts',rid),next);return next; }); },
  };
}

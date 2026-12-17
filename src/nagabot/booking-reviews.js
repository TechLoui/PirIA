import { createHash, randomBytes } from 'node:crypto';
import { failure } from './policy.js';

const digest = value => createHash('sha256').update(value).digest('hex');
const day = 86400000;
const iso = value => new Date(value).toISOString();
const closed = () => failure('Este convite já foi usado, expirou ou foi cancelado.', 'review_unavailable', 410);
const invalid = message => failure(message, 'review_invalid', 422);
const eligible = tenant => tenant?.status === 'active' && tenant.modules?.reservas === true;
const company = tenant => String(tenant.businessProfile?.businessName || tenant.name).replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,120);
const phoneFor = value => {
  if (typeof value !== 'string' || !/^\+?[\d(). -]+$/.test(value)) return '';
  let phone = value.replace(/\D/g,'');
  if (!value.startsWith('+') && /^\d{10,11}$/.test(phone)) phone = '55' + phone;
  return /^55[1-9]\d\d{8,9}$/.test(phone) ? phone : '';
};

// All schedule decisions refer to the local date of departure in Goiás.
export function planReview(previous, request, authorized, actor, now) {
  const current = previous.review;
  if (authorized !== undefined && typeof authorized !== 'boolean') throw invalid('Confira a autorização de contato.');
  const confirmed = request.status === 'confirmed_externally';
  if (current && current.state !== 'scheduled') {
    if (current.state === 'submitted') return current;
    if (!confirmed || authorized === false || request.externalReference !== previous.externalReference) {
      return { key: current.key, state: 'revoked' };
    }
    return current;
  }
  if (!confirmed || authorized === false || (!current && authorized !== true)) return undefined;
  if (!phoneFor(request.phone)) throw invalid('Para pedir a avaliação, use um WhatsApp brasileiro com DDD.');
  const due = Date.parse(request.checkOut + 'T10:00:00-03:00') + day;
  if (!Number.isFinite(due) || due + 2 * day <= now) throw invalid('O prazo para convidar este cliente já terminou.');
  const key = digest(JSON.stringify([request.tenantId, request.externalReference.normalize('NFKC').trim().toUpperCase()]));
  if (current?.key === key) return current;
  return { state: 'scheduled', key, dueAt: iso(due), authorizedBy: actor, authorizedAt: iso(now) };
}

export function requestForPanel(request, now) {
  if (!request.review) return request;
  const {state, dueAt, sentAt, rating, comment, answeredAt, expiresAt} = request.review;
  const expired = (state === 'sent' && Date.parse(expiresAt) <= now) || (state === 'scheduled' && Date.parse(dueAt) + 2 * day <= now);
  return { ...request, review: {state: expired ? 'expired' : state, dueAt, sentAt, rating, comment, answeredAt} };
}

// The global index contains only routing fields. The rating and guest data
// stay on the tenant's request. The key also locks duplicate booking references.
export function reviewIndexChange(previous, next) {
  const old = previous?.review, current = next.review;
  if (!old && !current) return null;
  const due = item => item?.state === 'scheduled' ? item.dueAt : item?.state === 'sending' ? item.claimUntil : null;
  if (old?.key === current?.key && due(old) === due(current)) return null;
  const key = current?.key;
  return {
    remove: old && old.key !== key ? old.key : null,
    key,
    entry: key ? {tenantId: next.tenantId, id: next.id, ...(due(current) ? {dueAt: due(current)} : {})} : null,
    check(existing) {
      if (existing && (existing.id !== next.id || existing.tenantId !== next.tenantId))
        throw failure('Já existe um convite para essa referência de reserva.', 'review_duplicate', 409);
    },
  };
}

export function createBookingReviews({repository, whatsapp, publicUrl, now = Date.now}) {
  const base = new URL('/piria/avaliar/', publicUrl || 'https://piritur.com.br').href;
  const connected = async () => typeof whatsapp?.sendText === 'function' && (await whatsapp.status())?.status === 'connected';
  const update = (entry, fn) => repository.updateTenantWorkspaceRecord(entry.tenantId, 'requests', entry.id, fn, {internal:true});
  const read = entry => repository.getTenantWorkspaceRecord(entry.tenantId, 'requests', entry.id);
  const withinHours = () => {
    const hour = Number(new Intl.DateTimeFormat('pt-BR', {timeZone:'America/Sao_Paulo',hour:'2-digit',hourCycle:'h23'}).format(now()));
    return hour >= 10 && hour < 19;
  };
  const processOne = async entry => {
    const source = await read(entry);
    if (source?.review?.key !== entry.key) return;
    const active = (await repository.getTenantCrm(entry.tenantId))?.partnerStatus === 'active';
    const secret = randomBytes(32).toString('base64url'), tokenHash = digest(secret);
    const claimed = await update(entry, (request,{tenant}) => {
      const r = request?.review;
      if (!r || r.key !== entry.key) throw closed();
      if (r.state === 'sending' && Date.parse(r.claimUntil) <= now())
        return {...request, review:{key:r.key,state:'uncertain'}};
      if (r.state !== 'scheduled' || Date.parse(r.dueAt) > now()) throw closed();
      if (!eligible(tenant) || !active || request.status !== 'confirmed_externally' || !phoneFor(request.phone))
        return {...request, review:{key:r.key,state:'revoked'}};
      if (now() >= Date.parse(r.dueAt) + 2*day) return {...request, review:{key:r.key,state:'expired'}};
      return {...request,review:{...r,state:'sending',tokenHash,claimUntil:iso(now()+10*60000)}};
    });
    const owns = request => request?.status === 'confirmed_externally' && request.review?.state === 'sending' && request.review.tokenHash === tokenHash;
    if (!owns(claimed)) return;
    const finish = async fields => update(entry, request => {
      if (!owns(request)) throw closed();
      const {claimUntil,tokenHash:discard,...rest} = request.review;
      return {...request,review:{...rest,...fields}};
    });
    const [tenant,crm] = await Promise.all([repository.getTenant(entry.tenantId), repository.getTenantCrm(entry.tenantId)]);
    if (!eligible(tenant) || crm?.partnerStatus !== 'active') return finish({state:'revoked'});
    if (!withinHours() || !await connected()) return finish({state:'scheduled'});
    if (!owns(await read(entry))) return;
    const url = base + '#' + entry.key + '.' + secret;
    const name = company(tenant);
    const text = 'Oi! Aqui é a PirIA. Como foi sua experiência em ' + name + '? 💙\nDê uma nota de 1 a 5 e, se quiser, deixe um comentário privado para a equipe.\n' + url;
    let accepted = false;
    try {
      const result = await whatsapp.sendText({phone:phoneFor(claimed.phone), text, idempotencyKey:'review-'+entry.key});
      accepted = result?.accepted === true && Boolean(result.messageId);
    } catch { /* No automatic retry after a possibly accepted delivery. */ }
    await finish(accepted ? {state:'sent',sentAt:iso(now()),expiresAt:iso(now()+7*day),tokenHash,company:name} : {state:'uncertain'});
  };
  return {
    async runDue() {
      if (!withinHours() || !await connected()) return;
      const entries = await repository.dueBookingReviews(iso(now()));
      for (const entry of entries) {
        if (!await connected()) break;
        try { await processOne(entry); }
        catch (error) {
          if (error.code === 'tenant_suspended') await repository.deferBookingReview(entry,iso(now()+day));
          else if (error.code !== 'review_unavailable') console.warn('PirIA não conseguiu processar um convite de avaliação.');
        }
      }
    },
    async respond(body) {
      if (!body || typeof body.token !== 'string' || !/^[a-f0-9]{64}\.[A-Za-z0-9_-]{43}$/.test(body.token)) throw closed();
      const [key,secret] = body.token.split('.');
      const {action,rating,comment=''} = body;
      if (!['open','submit','decline'].includes(action) || Object.keys(body).some(k=>!['token','action',...(action==='submit'?['rating','comment']:[])].includes(k)))
        throw invalid('Confira os dados da avaliação.');
      if (action==='submit' && (!Number.isInteger(rating) || rating<1 || rating>5 || typeof comment!=='string' || comment.length>600 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(comment)))
        throw invalid('Escolha de 1 a 5 estrelas e use até 600 caracteres.');
      const entry = await repository.bookingReviewEntry(key);
      if (!entry) throw closed();
      const verify = (request,tenant) => {
        const r = request?.review;
        if (!eligible(tenant) || request?.status !== 'confirmed_externally' || r?.key !== key || r.state !== 'sent' || r.tokenHash !== digest(secret) || !(Date.parse(r.expiresAt)>now())) throw closed();
        return r;
      };
      if (action === 'open') {
        const r = verify(await read(entry), await repository.getTenant(entry.tenantId));
        return {company:r.company};
      }
      await update(entry, (request,{tenant}) => {
        const {tokenHash, ...rest} = verify(request,tenant);
        const result = action==='submit' ? {state:'submitted',rating,comment:comment.trim()} : {state:'declined'};
        return {...request, review:{...rest,...result,answeredAt:iso(now())}};
      });
      return {received:true};
    },
  };
}

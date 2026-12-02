import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { createAdminAuth } from '../src/reservapiri/admin-auth.js';
import { acquireFirebaseAdmin, firebaseEncryptionKey } from '../src/reservapiri/firebase-admin.js';
import { createReservaPiri } from '../src/reservapiri/routes.js';
import { defaultSettings } from '../src/reservapiri/store.js';

const email = 'admin@example.test', password = 'unit-password-not-stored', uid = 'unit-allowed-admin';
const env = { NODE_ENV: 'production', AGENTE_ADMIN_EMAIL: email, AGENTE_ADMIN_UID: uid, AGENTE_FIREBASE_WEB_API_KEY: 'unit_public_firebase_web_api_key' };
const legacyToken = 'unit-legacy-token-must-not-work';
const cookieFrom = response => response.headers.get('set-cookie').split(';')[0];

function firebaseFixture({ now = Date.now, ttlMs = 8 * 3600000 } = {}) {
  const documents = new Map(), tokens = new Map(), cookies = new Map();
  const calls = { signIn: 0, verifyId: [], create: 0, verifySession: [], accesses: [] };
  let disabled = false, unavailable = false, firestoreUnavailable = false, claimedEmail = email, claimedUid = uid, project = 'grupo-zanotto', recent = true;
  const claims = session => ({ uid: claimedUid, sub: claimedUid, email: claimedEmail, aud: project,
    iss: session ? `https://session.firebase.google.com/${project}` : `https://securetoken.google.com/${project}`,
    auth_time: Math.floor(now() / 1000) - (recent ? 0 : 3600), exp: Math.ceil((now() + ttlMs) / 1000) });
  const invalid = code => { throw Object.assign(new Error('Private upstream diagnostic must not reach client'), { code }); };
  const ref = location => ({
    collection: id => collection(`${location}/${id}`),
    async get() { calls.accesses.push(location); if (firestoreUnavailable) throw new Error('Private Firestore failure'); return { exists: documents.has(location) }; },
    async set(value) { calls.accesses.push(location); if (firestoreUnavailable) throw new Error('Private Firestore failure'); documents.set(location, structuredClone(value)); },
  });
  const collection = location => ({ doc: id => ref(`${location}/${id}`) });
  const db = { projectId: 'grupo-zanotto', collection };
  const auth = {
    async verifyIdToken(value, checkRevoked) { calls.verifyId.push(checkRevoked); if (unavailable) invalid('auth/insufficient-permission'); if (!tokens.has(value)) invalid('auth/invalid-id-token'); return claims(false); },
    async createSessionCookie(value, options) {
      calls.create++; if (unavailable) invalid('auth/insufficient-permission'); assert.equal(options.expiresIn, ttlMs); assert.ok(tokens.has(value));
      const cookie = `eyJhbGciOiJSUzI1NiJ9.${randomBytes(32).toString('base64url')}.unit_signature`;
      cookies.set(cookie, claims(true)); return cookie;
    },
    async verifySessionCookie(value, checkRevoked) { calls.verifySession.push(checkRevoked); if (unavailable) invalid('auth/insufficient-permission'); if (disabled) invalid('auth/user-disabled'); const valueClaims = cookies.get(value); if (!valueClaims) invalid('auth/invalid-session-cookie'); return valueClaims; },
  };
  const fetchImpl = async (url, options) => {
    calls.signIn++; assert.ok(url.startsWith('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='));
    assert.equal(options.method, 'POST'); assert.equal(options.redirect, 'error');
    const body = JSON.parse(options.body); assert.equal(body.returnSecureToken, true);
    if (unavailable) return new Response('private-server-diagnostic', { status: 503 });
    if (body.email !== email || body.password !== password) return new Response(JSON.stringify({ error: { message: 'INVALID_LOGIN_CREDENTIALS_PRIVATE' } }), { status: 400 });
    const idToken = 'unit-id-token-' + randomBytes(12).toString('hex'); tokens.set(idToken, true);
    return new Response(JSON.stringify({ idToken, refreshToken: 'unit-refresh-token-private', localId: claimedUid }));
  };
  return { db, auth, fetchImpl, calls, documents, cookies, tokens,
    set(options) { if ('disabled' in options) disabled = options.disabled; if ('unavailable' in options) unavailable = options.unavailable; if ('firestoreUnavailable' in options) firestoreUnavailable = options.firestoreUnavailable; if ('email' in options) claimedEmail = options.email; if ('uid' in options) claimedUid = options.uid; if ('project' in options) project = options.project; if ('recent' in options) recent = options.recent; } };
}

async function fixture(t, options = {}) {
  const firebase = options.firebase || firebaseFixture(options);
  const store = { data: { settings: { ...defaultSettings(), allowedPhones: [], priceSource: 'demo' }, conversations: [], bookings: [], messageIds: [] }, adminToken: legacyToken, save() {}, close() {} };
  const service = createReservaPiri({ publicUrl: 'https://agent.example.test', authEnv: env,
    authOptions: { firebaseAuth: firebase.auth, db: firebase.db, fetchImpl: firebase.fetchImpl, ...options }, store, mode: 'demo', reconcile: false,
    whatsapp: { getStatus: () => ({ status: 'disconnected' }), close() {}, send() { assert.fail('No external WhatsApp sends'); } }, payments: { mode: 'demo', integrations: () => ({ mode: 'demo' }) } });
  const app = express(); app.use(service.router);
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => { await new Promise(resolve => server.close(resolve)); await service.close(); });
  const request = (pathname, { method = 'GET', headers = {}, body } = {}) => fetch(`${origin}/api/agente${pathname}`, { method,
    headers: { ...headers, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { firebase, store, service, request, login: (body = { email, password }, headers = {}) => request('/admin/auth/login', { method: 'POST', body, headers }) };
}

test('Firebase password login issues a secure session cookie without exposing/storing password, ID token or refresh token', async t => {
  const f = await fixture(t);
  const success = await f.login(); assert.equal(success.status, 200);
  assert.deepEqual(await success.json(), { authenticated: true, user: { email, role: 'admin' } });
  const setCookie = success.headers.get('set-cookie');
  assert.match(setCookie, /^__Host-agente_session=/);
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', 'Max-Age=28800']) assert.ok(setCookie.includes(flag));
  assert.ok(!setCookie.includes('Domain='));
  const response = await f.request('/admin/state', { headers: { Cookie: cookieFrom(success) } }); assert.equal(response.status, 200);
  const serialized = JSON.stringify({ state: await response.json(), data: f.store.data, firestore: [...f.firebase.documents] });
  for (const value of [password, legacyToken, 'unit-id-token-', 'unit-refresh-token-private', cookieFrom(success).split('=')[1]]) assert.ok(!serialized.includes(value));
  assert.deepEqual(f.firebase.calls.verifyId, [true]); assert.ok(f.firebase.calls.verifySession.every(Boolean));
  assert.ok(f.firebase.calls.accesses.every(location => /^agenteZanotto\/main\/authSessionRevocations\/[a-f0-9]{64}$/.test(location)));
});

test('integration status distinguishes declared Firebase credentials, verified access and a recoverable outage', async t => {
  const f = await fixture(t);
  assert.equal(f.service.engine.state().integrations.auth.status, 'not_checked');
  await f.login({ email, password: 'incorrect-password' });
  assert.equal(f.service.engine.state().integrations.auth.status, 'not_checked', 'A wrong password is not a provider outage');
  const cookie = cookieFrom(await f.login());
  assert.equal((await f.request('/admin/state', { headers: { Cookie: cookie } })).status, 200);
  let status = f.service.engine.state().integrations.auth;
  assert.equal(status.verified, true); assert.ok(status.lastCheckedAt); assert.equal(status.lastError, null);
  f.firebase.set({ unavailable: true });
  assert.equal((await f.request('/admin/state', { headers: { Cookie: cookie } })).status, 503);
  status = f.service.engine.state().integrations.auth;
  assert.equal(status.status, 'failed'); assert.equal(status.verified, false);
  assert.equal(status.lastError.code, 'FIREBASE_AUTH_UNAVAILABLE');
  assert.ok(!JSON.stringify(status).includes('Private'));
  f.firebase.set({ unavailable: false });
  await f.request('/admin/state', { headers: { Cookie: cookie } });
  assert.equal(f.service.engine.state().integrations.auth.status, 'verified');
  assert.equal(f.service.engine.state().integrations.auth.lastError, null);
});

test('only the configured admin email and UID may enter, regardless of Firebase account existence', async t => {
  const f = await fixture(t);
  const rejected = await f.login({ email: 'someone-else@example.test', password }); assert.equal(rejected.status, 401); assert.equal(f.firebase.calls.signIn, 0);
  for (const changed of [{ email: 'someone-else@example.test' }, { email, uid: 'other-uid' }, { email, uid, project: 'different-project' }, { project: 'grupo-zanotto', recent: false }]) {
    f.firebase.set(changed); const response = await f.login(); assert.equal(response.status, 401); assert.equal(response.headers.get('set-cookie'), null);
  }
  assert.equal(f.firebase.calls.create, 0);
});

test('wrong credentials, fabricated cookies, duplicate cookies and the old Bearer token cannot authenticate', async t => {
  const f = await fixture(t);
  for (const body of [{ email, password: 'wrong-password' }, { email, password: {} }, { email, password: '' }]) {
    const response = await f.login(body); assert.equal(response.status, 401); assert.deepEqual(await response.json(), { error: 'E-mail ou senha incorretos.' });
  }
  for (const headers of [{}, { Authorization: `Bearer ${legacyToken}` }, { Cookie: '__Host-agente_session=eyJfake.payload.signature' }]) assert.equal((await f.request('/admin/state', { headers })).status, 401);
  const cookie = cookieFrom(await f.login());
  assert.equal((await f.request('/admin/state', { headers: { Cookie: `${cookie}; ${cookie}` } })).status, 401);
});

test('logout durably revokes only this cookie in Firestore and copied cookies remain blocked after app recreation', async t => {
  const f = await fixture(t), first = cookieFrom(await f.login()), second = cookieFrom(await f.login());
  const logout = await f.request('/admin/auth/logout', { method: 'POST', headers: { Cookie: first }, body: {} });
  assert.equal(logout.status, 200); assert.match(logout.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal(f.firebase.documents.size, 1);
  assert.ok([...f.firebase.documents.values()].every(record => record.revokedAt instanceof Date && record.expiresAt instanceof Date));
  assert.equal((await f.request('/admin/state', { headers: { Cookie: first } })).status, 401);
  assert.equal((await f.request('/admin/state', { headers: { Cookie: second } })).status, 200, 'Another session of this admin is not globally revoked');
  const restarted = await fixture(t, { firebase: f.firebase });
  assert.equal((await restarted.request('/admin/state', { headers: { Cookie: first } })).status, 401);
  assert.equal((await restarted.request('/admin/state', { headers: { Cookie: second } })).status, 200);
});

test('expired/disabled Firebase users are rejected; missing IAM or unavailable Firestore fails closed with redacted 503', async t => {
  let clock = Date.now(); const f = await fixture(t, { now: () => clock, ttlMs: 300000 });
  const cookie = cookieFrom(await f.login()); clock += 301000;
  assert.equal((await f.request('/admin/state', { headers: { Cookie: cookie } })).status, 401);
  clock -= 301000; f.firebase.set({ disabled: true });
  assert.equal((await f.request('/admin/state', { headers: { Cookie: cookie } })).status, 401);
  f.firebase.set({ disabled: false, unavailable: true });
  const denied = await f.request('/admin/state', { headers: { Cookie: cookie } }); assert.equal(denied.status, 503); assert.equal((await denied.json()).code, 'AGENTE_AUTH_UNAVAILABLE');
  f.firebase.set({ unavailable: false, firestoreUnavailable: true });
  for (const pathname of ['/admin/state', '/admin/auth/session']) assert.equal((await f.request(pathname, { headers: { Cookie: cookie } })).status, 503);
  const failedLogout = await f.request('/admin/auth/logout', { method: 'POST', headers: { Cookie: cookie }, body: {} }); assert.equal(failedLogout.status, 503);
  assert.ok(!(await failedLogout.text()).includes('Private'));
  assert.equal((await f.login()).status, 503, 'Never issue a cookie while the revocation boundary is unavailable');
});

test('login/logout and mutations reject cross-origin requests; repeated failures remain rate-limited', async t => {
  const f = await fixture(t);
  for (const headers of [{ Origin: 'https://attacker.example' }, { 'Sec-Fetch-Site': 'cross-site' }]) assert.equal((await f.login({ email, password }, headers)).status, 403);
  const cookie = cookieFrom(await f.login());
  const headers = { Cookie: cookie, Origin: 'https://attacker.example' };
  assert.equal((await f.request('/admin/auth/logout', { method: 'POST', headers, body: {} })).status, 403);
  assert.equal((await f.request('/admin/settings', { method: 'PATCH', headers, body: { enabled: false } })).status, 403);
  assert.equal((await f.request('/admin/auth/login', { method: 'POST', headers: { 'Content-Type': 'text/plain' } })).status, 415);
  const limited = await fixture(t);
  for (let index = 0; index < 15; index++) assert.equal((await limited.login({ email, password: '' })).status, 401);
  assert.equal((await limited.login()).status, 429);
});

test('Firebase production config rejects local-hash fallback, another project, emulator and insecure origins', async () => {
  assert.throws(() => createAdminAuth({ env: { NODE_ENV: 'production', AGENTE_ADMIN_EMAIL: email, AGENTE_ADMIN_PASSWORD_HASH: 'old-hash' }, publicUrl: 'https://example.test' }), /FIREBASE_WEB_API_KEY/);
  assert.throws(() => createAdminAuth({ env, publicUrl: 'http://example.test' }), /HTTPS/);
  assert.throws(() => createAdminAuth({ env: { ...env, AGENTE_FIREBASE_PROJECT_ID: 'other' }, publicUrl: 'https://example.test' }), /grupo-zanotto/);
  assert.throws(() => createAdminAuth({ env: { ...env, FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9099' }, publicUrl: 'https://example.test' }), /grupo-zanotto/);
  await assert.rejects(acquireFirebaseAdmin({ env: { AGENTE_FIREBASE_PROJECT_ID: 'other' } }), { code: 'AGENTE_FIREBASE_PROJECT_MISMATCH' });
  assert.throws(() => firebaseEncryptionKey({}), { code: 'AGENTE_FIREBASE_KEY_REQUIRED' });
  assert.equal(firebaseEncryptionKey({ AGENTE_STORE_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64') }).length, 32);
});

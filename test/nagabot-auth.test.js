import test from 'node:test';
import assert from 'node:assert/strict';
import { createNagabotAuth } from '../src/nagabot/auth.js';
import { createMemoryRepository } from '../src/nagabot/repository.js';

const env = { NAGABOT_FIREBASE_PROJECT_ID: 'nagabot-unit-test', NAGABOT_FIREBASE_WEB_API_KEY: 'unit-api-key', NAGABOT_SUPERADMIN_UIDS: 'owner' };
const now = 1_800_000_000_000;
const claims = (uid, session = false) => ({ uid, sub: uid, aud: env.NAGABOT_FIREBASE_PROJECT_ID, iss: `https://${session ? 'session.firebase.google.com' : 'securetoken.google.com'}/${env.NAGABOT_FIREBASE_PROJECT_ID}`, email: 'owner@example.test', exp: now / 1000 + 3600, auth_time: now / 1000 });
function fixture() {
  const repository = createMemoryRepository(); let idClaims = claims('owner');
  const issued = new Map(), calls = { password: 0, accountRevocations: 0 };
  const firebaseAuth = {
    async verifyIdToken(_value, revoked) { assert.equal(revoked, true); return idClaims; },
    async createSessionCookie() { const token = `token.${issued.size + 1}.signature`; issued.set(token, claims('owner', true)); return token; },
    async verifySessionCookie(token, revoked) { assert.equal(revoked, true); if (!issued.has(token)) throw Object.assign(new Error(), { code: 'auth/invalid-session-cookie' }); return issued.get(token); },
    async revokeRefreshTokens() { calls.accountRevocations++; },
    async getUser(uid) { if (uid !== 'owner') throw Object.assign(new Error(), { code: 'auth/user-not-found' }); return { uid, email: 'owner@example.test', disabled: false }; },
  };
  const fetchImpl = async (url, options) => { calls.password++; assert.equal(new URL(url).hostname, 'identitytoolkit.googleapis.com'); assert.equal(options.redirect, 'error'); return new Response(JSON.stringify({ idToken: 'id-token', localId: idClaims.uid, refreshToken: 'never-return-me' })); };
  const options = { repository, firebaseAuth, env, publicUrl: 'https://nagabot.example.test', fetchImpl, now: () => now };
  const auth = createNagabotAuth(options);
  const response = () => ({ cookies: [], cookie(name, value, config) { this.cookies.push({ name, value, config }); } });
  const login = async () => { const req = { body: { email: 'owner@example.test', password: 'unit-password' } }, res = response(); const user = await auth.login(req, res); assert.equal(req.body.password, undefined); return { user, res, request: { headers: { cookie: `${res.cookies[0].name}=${res.cookies[0].value}` } } }; };
  return { auth, options, repository, calls, login, response, setClaims: value => { idClaims = value; } };
}

test('Firebase bootstrap uses an explicit UID and a secure server session, never client roles', async () => {
  const f = fixture(), login = await f.login();
  assert.equal(login.user.platformRole, 'superadmin');
  const cookie = login.res.cookies[0]; assert.equal(cookie.name, '__Host-nagabot_session');
  assert.equal(cookie.config.httpOnly, true); assert.equal(cookie.config.secure, true); assert.equal(cookie.config.sameSite, 'strict'); assert.equal(cookie.config.domain, undefined);
  assert.equal((await f.auth.verify(login.request)).uid, 'owner');
});

test('another Firebase project, stale login and unknown account cannot gain platform access', async () => {
  const f = fixture(); f.setClaims({ ...claims('owner'), aud: 'grupo-zanotto' });
  await assert.rejects(f.login(), { code: 'AUTH_INVALID' }); assert.equal(await f.repository.getUser('owner'), null);
  f.setClaims({ ...claims('owner'), auth_time: now / 1000 - 600 }); await assert.rejects(f.login(), { code: 'AUTH_INVALID' });
  f.setClaims(claims('unknown')); await assert.rejects(f.login(), { code: 'ACCESS_DENIED' });
});

test('membership and suspension are read again for every session verification', async () => {
  const f = fixture(), login = await f.login(), user = await f.repository.getUser('owner');
  await f.repository.putUser('owner', { ...user, platformRole: null, memberships: { tenantA: 'operator' } });
  assert.equal((await f.auth.verify(login.request)).memberships.tenantA, 'operator');
  await f.repository.putUser('owner', { ...user, status: 'suspended' });
  await assert.rejects(f.auth.verify(login.request), { code: 'ACCESS_DENIED' });
});

test('logout revokes just one session and remains revoked after recreating auth', async () => {
  const f = fixture(), a = await f.login(), b = await f.login();
  await f.auth.logout(a.request, f.response());
  const restarted = createNagabotAuth(f.options);
  assert.equal(await restarted.verify(a.request), null);
  assert.equal((await restarted.verify(b.request)).uid, 'owner');
  assert.equal(f.calls.accountRevocations, 0);
});

test('existing Firebase account and email must match before granting membership', async () => {
  const f = fixture();
  await f.auth.assertUserExists('owner', 'owner@example.test');
  await assert.rejects(f.auth.assertUserExists('missing', 'missing@example.test'), { code: 'firebase_user_missing' });
  await assert.rejects(f.auth.assertUserExists('owner', 'different@example.test'), { code: 'firebase_user_mismatch' });
});

test('demo mode is restricted to localhost and does not accept a real password', async () => {
  const repository = createMemoryRepository();
  assert.throws(() => createNagabotAuth({ repository, demo: true, env: { NODE_ENV: 'production' }, publicUrl: 'https://nagabot.example.test' }));
  assert.throws(() => createNagabotAuth({ repository, demo: true, publicUrl: 'https://nagabot.example.test' }));
  const auth = createNagabotAuth({ repository, demo: true, publicUrl: 'http://localhost:8093' });
  await assert.rejects(auth.login({ body: { password: 'real-password' } }, {}), { code: 'DEMO_MODE' });
});

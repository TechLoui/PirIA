/** Read-only banking diagnostic. Never creates, captures, cancels or registers a webhook. */
import dotenv from 'dotenv';
import fs from 'node:fs';
import https from 'node:https';
import tls from 'node:tls';
import { X509Certificate, createPrivateKey, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: fileURLToPath(new URL('../../.env.reservapiri.local', import.meta.url)) });
const { config } = await import('../config.js');
const report = { certificate: {}, itau: {}, card: {}, chargesCreated: 0, productionChanged: false };
const material = (base64, filename) => base64 ? Buffer.from(base64, 'base64') : filename ? fs.readFileSync(filename) : null;
function request(url, { method = 'GET', headers = {}, body, cert, key, ca } = {}) {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    if (target.protocol !== 'https:') return reject(new Error('HTTPS_REQUIRED'));
    const req = https.request(target, { method, headers, cert, key, ca }, res => {
      const chunks = []; let size = 0;
      res.on('data', chunk => { size += chunk.length; if (size > 128 * 1024) req.destroy(new Error('RESPONSE_TOO_LARGE')); else chunks.push(chunk); });
      res.on('end', () => {
        let data = {};
        try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch {}
        resolve({ status: res.statusCode, data });
      });
      res.on('error', reject);
    });
    req.setTimeout(20_000, () => req.destroy(new Error('TIMEOUT')));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}
try {
  const cert = material(config.itau.certB64, config.itau.certPath);
  const key = material(config.itau.keyB64, config.itau.keyPath);
  if (!cert || !key) throw new Error('MISSING_MTLS_MATERIAL');
  const certificate = new X509Certificate(cert);
  report.certificate = {
    valid: Date.parse(certificate.validFrom) <= Date.now() && Date.parse(certificate.validTo) > Date.now(),
    keyMatches: certificate.checkPrivateKey(createPrivateKey(key))
  };
  if (!report.certificate.valid || !report.certificate.keyMatches) throw new Error('INVALID_MTLS_MATERIAL');
  const extraCa = material(config.itau.caB64, config.itau.caPath);
  const ca = extraCa ? [...tls.rootCertificates, extraCa.toString('utf8')] : undefined;
  const body = new URLSearchParams({ grant_type: 'client_credentials', client_id: config.itau.clientId, client_secret: config.itau.clientSecret }).toString();
  const oauth = await request(config.itau.oauthUrl, { method: 'POST', cert, key, ca, body,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) } });
  report.itau.oauthHttp = oauth.status;
  report.itau.authenticated = oauth.status === 200 && typeof oauth.data.access_token === 'string';
  if (report.itau.authenticated) {
    const txid = `RPTST${randomBytes(12).toString('hex')}`;
    const lookup = await request(`${config.itau.baseUrl}/cob/${txid}`, { cert, key, ca, headers: {
      Authorization: `Bearer ${oauth.data.access_token}`, 'x-itau-apikey': config.itau.clientId,
      'x-itau-correlationID': randomBytes(16).toString('hex'), 'x-itau-flowID': '1'
    } });
    report.itau.queryHttp = lookup.status;
    report.itau.queryAccessible = lookup.status === 404;
    report.itau.queryUsedRandomNonexistentReference = true;
  }
} catch (error) {
  const safeCodes = ['TIMEOUT', 'HTTPS_REQUIRED', 'MISSING_MTLS_MATERIAL', 'INVALID_MTLS_MATERIAL', 'RESPONSE_TOO_LARGE'];
  report.itau.error = safeCodes.includes(error.message) ? error.message : typeof error.code === 'string' ? error.code : 'BANK_CONNECTION_FAILED';
}
try {
  if (!config.rede.clientId || !config.rede.clientSecret) report.card.configured = false;
  else {
    report.card.configured = true;
    const body = 'grant_type=client_credentials';
    const oauth = await request(config.rede.oauthUrl, { method: 'POST', body, headers: {
      Authorization: `Basic ${Buffer.from(`${config.rede.clientId}:${config.rede.clientSecret}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body)
    } });
    report.card.oauthHttp = oauth.status;
    report.card.authenticated = oauth.status === 200 && typeof oauth.data.access_token === 'string';
  }
} catch (error) { report.card.error = typeof error.code === 'string' ? error.code : 'CARD_CONNECTION_FAILED'; }
console.log(JSON.stringify(report));
if (!report.itau.authenticated || !report.itau.queryAccessible || report.card.configured && !report.card.authenticated) process.exitCode = 1;

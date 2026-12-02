import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile, readdir, lstat } from 'node:fs/promises';
import path from 'node:path';

export const WHATSAPP_FIRESTORE_PATH = 'agenteZanotto/main/whatsappSessions';
const SCHEMA = 1, MAX_DOCUMENT_BYTES = 900000, MAX_TRANSACTION_BYTES = 7500000;
const fault = (code, message) => Object.assign(new Error(message), { code: `AGENTE_WHATSAPP_AUTH_${code}`, status: 503 });
const sha = value => createHash('sha256').update(value).digest('hex');
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const digest = records => sha(JSON.stringify([...records].sort(([a], [b]) => compare(a, b))));
const filename = (type, id) => {
  if (typeof type !== 'string' || !/^[a-z0-9-]+$/i.test(type) || typeof id !== 'string' || !id || id.length > 1000 || /[\\\x00-\x1f]/.test(id)) throw fault('INVALID_KEY', 'Identificador de chave do WhatsApp inválido.');
  return `${type}-${id}.json`.replaceAll('/', '__').replaceAll(':', '-');
};
const bytes = (value, size) => (Buffer.isBuffer(value) || value instanceof Uint8Array) && value.length === size;
function validCreds(creds) {
  const pair = value => bytes(value?.private, 32) && bytes(value?.public, 32);
  if (!creds || !pair(creds.noiseKey) || !pair(creds.signedIdentityKey) || !pair(creds.signedPreKey?.keyPair)
    || !bytes(creds.signedPreKey.signature, 64) || !Number.isSafeInteger(creds.signedPreKey.keyId)
    || !Number.isSafeInteger(creds.registrationId) || typeof creds.advSecretKey !== 'string' || Buffer.from(creds.advSecretKey, 'base64').length !== 32
    || typeof creds.registered !== 'boolean') throw fault('INVALID_CREDENTIALS', 'A sessão do WhatsApp está incompleta ou inválida. Preserve a origem para recuperação.');
}
function encryptionKey(value) {
  const key = Buffer.isBuffer(value) ? value : typeof value === 'string' && /^[a-f\d]{64}$/i.test(value) ? Buffer.from(value, 'hex') : typeof value === 'string' ? Buffer.from(value, 'base64') : null;
  if (key?.length !== 32) throw fault('KEY_REQUIRED', 'A sessão WhatsApp exige a chave de criptografia de 32 bytes do agente.');
  return key;
}

/** Firestore-only Baileys auth. All utilities/db can be injected; this module never writes a local file. */
export async function createFirestoreWhatsAppAuth({ db, env = process.env, encryptionKey: suppliedKey, baileys,
  legacyDir, sessionId = 'primary', onError = () => {}, maxMutations = 250, requireLegacy = false, acquireFirebaseAdmin } = {}) {
  if (!/^[a-z\d_-]{1,80}$/i.test(sessionId) || !Number.isInteger(maxMutations) || maxMutations < 2 || maxMutations > 380) throw fault('INVALID_OPTIONS', 'Opções de sessão WhatsApp inválidas.');
  let resource;
  try {
    if (!db) {
      const acquire = acquireFirebaseAdmin || (await import('./firebase-admin.js')).acquireFirebaseAdmin;
      resource = await acquire({ env }); db = resource.db;
    }
    if (db.projectId && db.projectId !== 'grupo-zanotto') throw fault('PROJECT_MISMATCH', 'A sessão WhatsApp aceita somente o projeto grupo-zanotto.');
    const key = suppliedKey ? encryptionKey(suppliedKey) : (await import('./firebase-admin.js')).firebaseEncryptionKey(env);
    baileys ||= await import('@whiskeysockets/baileys');
    const { BufferJSON, initAuthCreds, proto } = baileys;
    if (!BufferJSON?.replacer || !BufferJSON?.reviver || typeof initAuthCreds !== 'function' || !proto?.Message?.AppStateSyncKeyData?.fromObject) throw fault('SDK_INVALID', 'Utilitários de autenticação do WhatsApp indisponíveis.');
    const session = db.collection(WHATSAPP_FIRESTORE_PATH).doc(sessionId), collection = session.collection('auth');
    let records = new Map(), revision = 0, generation = null, tail = Promise.resolve(), failure = null, closed = false, imported = false;
    const encode = (value, location) => {
      const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
      cipher.setAAD(Buffer.from(`agente-whatsapp:${SCHEMA}:${location}`));
      const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
      const wire = { schema: SCHEMA, kind: location === session.path ? 'whatsapp-session' : 'whatsapp-auth', encrypted: { algorithm: 'aes-256-gcm', iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64') } };
      if (Buffer.byteLength(JSON.stringify(wire)) > MAX_DOCUMENT_BYTES) throw fault('TOO_LARGE', 'Um registro da sessão excede o tamanho seguro do Firestore.');
      return wire;
    };
    const decode = (wire, location) => {
      try {
        if (wire?.schema !== SCHEMA || wire.kind !== (location === session.path ? 'whatsapp-session' : 'whatsapp-auth') || wire.encrypted?.algorithm !== 'aes-256-gcm') throw new Error();
        const { iv, tag, ciphertext } = wire.encrypted, decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
        decipher.setAAD(Buffer.from(`agente-whatsapp:${SCHEMA}:${location}`)); decipher.setAuthTag(Buffer.from(tag, 'base64'));
        return JSON.parse(Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64')), decipher.final()]).toString());
      } catch { throw fault('INTEGRITY_FAILED', 'Não foi possível autenticar a sessão criptografada do WhatsApp. Preserve a origem e a chave.'); }
    };
    const revive = (name, value) => value?.type === 'Buffer' && Array.isArray(value.data) ? Buffer.from(value.data) : BufferJSON.reviver(name, value);
    const parse = value => JSON.parse(value, revive);
    const stringify = value => {
      const json = JSON.stringify(value, BufferJSON.replacer);
      if (typeof json !== 'string' || json === 'null') throw fault('INVALID_RECORD', 'Registro da sessão WhatsApp inválido.');
      parse(json); return json;
    };
    const normalizedError = error => error?.code?.startsWith('AGENTE_WHATSAPP_AUTH_') ? error : fault('UNAVAILABLE', 'Não foi possível confirmar a sessão do WhatsApp no Firestore. Os envios foram bloqueados.');
    const latch = error => { if (!failure) { failure = normalizedError(error); try { onError(failure); } catch {} } return failure; };
    const health = () => { if (closed) throw fault('CLOSED', 'Persistência da sessão WhatsApp encerrada.'); if (failure) throw failure; };
    const queue = (operation, allowFailure = false) => {
      const pending = tail.then(async () => { if (closed) throw fault('CLOSED', 'Persistência da sessão WhatsApp encerrada.'); if (!allowFailure) health(); return operation(); }).catch(error => { throw latch(error); });
      tail = pending.catch(() => {}); return pending;
    };
    const readManifest = snapshot => {
      if (!snapshot.exists) return null;
      const value = decode(snapshot.data(), session.path);
      if (!Number.isSafeInteger(value.revision) || value.revision < 1 || !Number.isSafeInteger(value.recordCount) || value.recordCount < 0 || typeof value.stateHash !== 'string'
        || !(value.generation === null && value.recordCount === 0 || typeof value.generation === 'string' && /^[a-f\d-]{36}$/.test(value.generation))) throw fault('INTEGRITY_FAILED', 'Manifesto da sessão WhatsApp inválido.');
      return value;
    };
    const checkedRecords = (documents, expectedGeneration) => {
      const result = new Map();
      for (const doc of documents) {
        const wire = doc.data(), value = decode(wire, doc.ref?.path || `${collection.path}/${doc.id}`);
        if (wire.generation !== expectedGeneration || typeof value.file !== 'string' || !value.file.endsWith('.json') || typeof value.json !== 'string'
          || doc.id !== `${expectedGeneration}_${sha(value.file)}` || result.has(value.file)) throw fault('INTEGRITY_FAILED', 'Registros da sessão WhatsApp não correspondem ao manifesto.');
        parse(value.json); result.set(value.file, value.json);
      }
      return result;
    };
    const checkRevision = snapshot => { const current = readManifest(snapshot); if ((current?.revision || 0) !== revision || (current?.generation || null) !== generation) throw fault('REVISION_CONFLICT', 'Outra revisão da sessão WhatsApp foi gravada. Os envios foram bloqueados.'); };
    const manifestWire = (next, nextGeneration, nextRevision) => encode({ revision: nextRevision, generation: nextGeneration, recordCount: next.size, stateHash: digest(next), initialized: true }, session.path);
    async function replaceGeneration(next, verifyLegacy) {
      const nextGeneration = randomUUID(), entries = [...next];
      let batch = [], bytes = 0;
      const writeBatch = async () => { if (!batch.length) return; await db.runTransaction(async tx => { checkRevision(await tx.get(session)); for (const { ref, wire } of batch) tx.set(ref, wire); }); batch = []; bytes = 0; };
      for (const [file, json] of entries) {
        const ref = collection.doc(`${nextGeneration}_${sha(file)}`), wire = { ...encode({ file, json }, ref.path), generation: nextGeneration }, size = Buffer.byteLength(JSON.stringify(wire));
        if (batch.length >= maxMutations || bytes + size > MAX_TRANSACTION_BYTES) await writeBatch();
        batch.push({ ref, wire }); bytes += size;
      }
      await writeBatch();
      if (verifyLegacy) await verifyLegacy();
      await db.runTransaction(async tx => {
        checkRevision(await tx.get(session));
        const stored = checkedRecords((await tx.get(collection.where('generation', '==', nextGeneration))).docs, nextGeneration);
        if (stored.size !== next.size || digest(stored) !== digest(next)) throw fault('INTEGRITY_FAILED', 'O snapshot da sessão WhatsApp não foi confirmado integralmente.');
        tx.set(session, manifestWire(next, nextGeneration, revision + 1));
      });
      records = next; generation = nextGeneration; revision++;
    }
    async function persist(next) {
      const changed = [...next].filter(([file, json]) => records.get(file) !== json), deleted = [...records.keys()].filter(file => !next.has(file));
      if (!changed.length && !deleted.length) return;
      if (!generation || changed.length + deleted.length + 1 > maxMutations) return replaceGeneration(next);
      const writes = changed.map(([file, json]) => { const ref = collection.doc(`${generation}_${sha(file)}`); return { ref, wire: { ...encode({ file, json }, ref.path), generation } }; });
      if (writes.reduce((size, entry) => size + Buffer.byteLength(JSON.stringify(entry.wire)), 0) > MAX_TRANSACTION_BYTES - 50000) return replaceGeneration(next);
      await db.runTransaction(async tx => {
        checkRevision(await tx.get(session));
        for (const { ref, wire } of writes) tx.set(ref, wire);
        for (const file of deleted) tx.delete(collection.doc(`${generation}_${sha(file)}`));
        tx.set(session, manifestWire(next, generation, revision + 1));
      });
      records = next; revision++;
    }
    async function readLegacy() {
      if (!legacyDir) return new Map();
      if (!path.isAbsolute(legacyDir) || path.resolve(legacyDir) === path.parse(legacyDir).root) throw fault('INVALID_LEGACY', 'Diretório legado inválido.');
      let entries;
      try { entries = await readdir(legacyDir, { withFileTypes: true }); } catch (error) { if (error.code === 'ENOENT') return new Map(); throw fault('INVALID_LEGACY', 'Não foi possível ler a sessão legada.'); }
      const result = new Map();
      for (const entry of entries.filter(entry => entry.name.endsWith('.json')).sort((a, b) => compare(a.name, b.name))) {
        if (!entry.isFile() || entry.isSymbolicLink() || path.basename(entry.name) !== entry.name) throw fault('INVALID_LEGACY', 'A sessão legada contém um registro inválido.');
        const file = path.join(legacyDir, entry.name), stat = await lstat(file);
        if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_DOCUMENT_BYTES) throw fault('INVALID_LEGACY', 'Registro legado inválido ou acima do limite seguro.');
        let value; try { value = JSON.parse(await readFile(file, 'utf8'), revive); } catch { throw fault('INVALID_LEGACY', 'Um arquivo da sessão legada não pôde ser validado. Os originais foram preservados.'); }
        result.set(entry.name, stringify(value));
      }
      if (result.size) { if (!result.has('creds.json')) throw fault('INVALID_LEGACY', 'As credenciais da sessão legada não foram encontradas.'); validCreds(parse(result.get('creds.json'))); }
      return result;
    }
    const loaded = await db.runTransaction(async tx => {
      const manifest = readManifest(await tx.get(session));
      if (!manifest) return null;
      const result = manifest.generation ? checkedRecords((await tx.get(collection.where('generation', '==', manifest.generation))).docs, manifest.generation) : new Map();
      if (result.size !== manifest.recordCount || digest(result) !== manifest.stateHash || result.size && !result.has('creds.json')) throw fault('INTEGRITY_FAILED', 'A sessão remota do WhatsApp está incompleta. Nenhum arquivo legado será aplicado.');
      return { manifest, records: result };
    });
    if (loaded) { records = loaded.records; revision = loaded.manifest.revision; generation = loaded.manifest.generation; }
    if (!loaded || !records.size) {
      const legacy = loaded ? new Map() : await readLegacy();
      if (requireLegacy && !loaded && !legacy.size) throw fault('INVALID_LEGACY', 'Nenhuma sessão legada válida foi encontrada para importar.');
      const next = legacy.size ? legacy : new Map([['creds.json', stringify(initAuthCreds())]]);
      validCreds(parse(next.get('creds.json')));
      await replaceGeneration(next, legacy.size ? async () => { if (digest(await readLegacy()) !== digest(legacy)) throw fault('LEGACY_CHANGED', 'A sessão legada mudou durante a importação. Pare o processo antigo e tente novamente.'); } : null);
      imported = legacy.size > 0;
    }
    const creds = parse(records.get('creds.json')); validCreds(creds);
    const flush = async () => { await tail; health(); };
    return {
      state: { creds, keys: {
        async get(type, ids) { await flush(); const result = {}; for (const id of ids) { const json = records.get(filename(type, id)); let value = json ? parse(json) : null; if (type === 'app-state-sync-key' && value) value = proto.Message.AppStateSyncKeyData.fromObject(value); result[id] = value; } return result; },
        set(data) { let changes; try { changes = []; for (const [type, values] of Object.entries(data || {})) for (const [id, value] of Object.entries(values || {})) changes.push([filename(type, id), value ? stringify(value) : null]); } catch (error) { return Promise.reject(latch(error)); } return queue(async () => { const next = new Map(records); for (const [file, json] of changes) if (json === null) next.delete(file); else next.set(file, json); await persist(next); }); },
      } },
      saveCreds() { let json; try { validCreds(creds); json = stringify(creds); } catch (error) { return Promise.reject(latch(error)); } return queue(() => persist(new Map(records).set('creds.json', json))); },
      flush,
      async clear() { return queue(async () => {
        await db.runTransaction(async tx => { checkRevision(await tx.get(session)); tx.set(session, manifestWire(new Map(), null, revision + 1)); });
        records = new Map(); generation = null; revision++;
        const docs = (await collection.get()).docs;
        for (let offset = 0; offset < docs.length; offset += maxMutations) await db.runTransaction(async tx => { checkRevision(await tx.get(session)); for (const doc of docs.slice(offset, offset + maxMutations)) tx.delete(doc.ref || collection.doc(doc.id)); });
        failure = null;
      }, true); },
      getStatus: () => ({ provider: 'firestore', namespace: session.path, imported, records: records.size, healthy: !failure && !closed, code: failure?.code || null }),
      async close() { if (closed) return; try { await flush(); } finally { closed = true; await resource?.release?.(); } },
    };
  } catch (error) { await resource?.release?.(); throw error?.code?.startsWith('AGENTE_WHATSAPP_AUTH_') ? error : fault('UNAVAILABLE', 'Não foi possível inicializar a sessão WhatsApp no Firestore.'); }
}

/** Call with the old WhatsApp process stopped. Returns diagnostics only, never credentials. */
export async function importLegacyWhatsAppSession(options = {}) {
  const auth = await createFirestoreWhatsAppAuth({ ...options, requireLegacy: true });
  try { await auth.flush(); return auth.getStatus(); } finally { await auth.close(); }
}

import fs from 'node:fs';
import path from 'node:path';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { defaultSettings } from './store.js';
import { migrateAgentData } from './properties.js';

export const FIRESTORE_PROJECT_ID = 'grupo-zanotto';
export const FIRESTORE_NAMESPACE = 'agenteZanotto/main';
const SCHEMA = 1;
const MAX_DOCUMENT_BYTES = 900_000;
const MAX_TRANSACTION_BYTES = 8_000_000;
const localWriters = new Set();
const fault = (code, message) => Object.assign(new Error(message), { code, status: 503 });
const hash = value => createHash('sha256').update(value).digest('hex');
const canonical = value => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
const clone = value => JSON.parse(JSON.stringify(value));
const docId = value => {
  if (typeof value !== 'string' || !value || Buffer.byteLength(value) > 400) throw fault('AGENTE_STORE_INVALID_ID', 'Identificador inválido no armazenamento do agente.');
  return Buffer.from(value).toString('base64url');
};

function keyBuffer(value) {
  const key = Buffer.isBuffer(value) ? value : typeof value === 'string' && /^[a-fA-F0-9]{64}$/.test(value) ? Buffer.from(value, 'hex')
    : typeof value === 'string' ? Buffer.from(value, 'base64') : null;
  if (key?.length !== 32) throw fault('AGENTE_STORE_ENCRYPTION_KEY_REQUIRED', 'AGENTE_STORE_ENCRYPTION_KEY deve conter uma chave de 32 bytes em base64 ou hexadecimal.');
  return key;
}

function codec(key) {
  return {
    encode(value, location) {
      const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
      cipher.setAAD(Buffer.from(`${FIRESTORE_NAMESPACE}:${SCHEMA}:${location}`));
      const ciphertext = Buffer.concat([cipher.update(canonical(value), 'utf8'), cipher.final()]);
      return { algorithm: 'aes-256-gcm', iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64') };
    },
    decode(value, location) {
      try {
        if (value?.algorithm !== 'aes-256-gcm') throw new Error('schema');
        const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(value.iv, 'base64'));
        decipher.setAAD(Buffer.from(`${FIRESTORE_NAMESPACE}:${SCHEMA}:${location}`));
        decipher.setAuthTag(Buffer.from(value.tag, 'base64'));
        return JSON.parse(Buffer.concat([decipher.update(Buffer.from(value.ciphertext, 'base64')), decipher.final()]).toString('utf8'));
      } catch { throw fault('AGENTE_STORE_DECRYPT_FAILED', 'Não foi possível autenticar os dados criptografados do agente. Preserve os arquivos e a chave original.'); }
    },
  };
}

function atomicFile(filename, value) {
  const temporary = `${filename}.${randomUUID()}.tmp`;
  let descriptor;
  try {
    descriptor = fs.openSync(temporary, 'wx', 0o600);
    fs.writeFileSync(descriptor, value);
    fs.fsyncSync(descriptor);
    fs.closeSync(descriptor); descriptor = undefined;
    fs.renameSync(temporary, filename);
    // Directory fsync is supported on Unix; Windows rejects opening a directory.
    try { const dir = fs.openSync(path.dirname(filename), 'r'); try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); } } catch (error) { if (!['EPERM', 'EACCES', 'EISDIR', 'EINVAL', 'ENOTSUP'].includes(error.code)) throw error; }
  } finally {
    if (descriptor !== undefined) fs.closeSync(descriptor);
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}

function normalize(value) {
  let data;
  try {
    data = clone(value);
    if (data?.version !== 1 || !Array.isArray(data.bookings) || !Array.isArray(data.conversations) || !data.settings || typeof data.settings !== 'object' || Array.isArray(data.settings)) throw new Error('schema');
    data.settings = { ...defaultSettings(), ...data.settings };
    migrateAgentData(data);
    for (const field of ['properties', 'leads', 'bookings', 'conversations']) {
      const ids = new Set();
      for (const entry of data[field]) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry) || ids.has(docId(entry.id))) throw new Error('duplicate');
        ids.add(docId(entry.id));
      }
    }
    for (const conversation of data.conversations) if (!Array.isArray(conversation.messages)) throw new Error('messages');
    return data;
  } catch (error) {
    if (error.code?.startsWith('AGENTE_STORE_')) throw error;
    throw fault('AGENTE_STORE_INVALID_STATE', 'Estado do agente inválido. Preserve o estado original para recuperação.');
  }
}

/** An encrypted, idempotent transfer envelope; no plaintext legacy state. */
export function prepareLegacyImport(source, { encryptionKey, sourceLabel = 'legacy-agent' } = {}) {
  normalize(source);
  const fingerprint = hash(canonical(source)), location = `imports/${fingerprint}`;
  return { id: fingerprint, wire: { schema: SCHEMA, kind: 'legacy-import', status: 'pending',
    fingerprint, sourceLabel, encrypted: codec(keyBuffer(encryptionKey)).encode({ data: source, fingerprint }, location) } };
}

function mergeLegacyImport(current, source) {
  const legacy = normalize(source), merged = clone(current);
  for (const kind of ['conversations', 'bookings', 'leads']) for (const entry of legacy[kind]) {
    const existing = merged[kind].find(item => item.id === entry.id);
    if (existing && canonical(existing) !== canonical(entry)) throw fault('AGENTE_STORE_IMPORT_CONFLICT', 'Há registros de migração com o mesmo identificador e conteúdos diferentes. Nenhum registro foi substituído.');
    if (!existing) merged[kind].push(entry);
  }
  // Current cloud knowledge/configuration wins; the complete original remains
  // encrypted in imports for historical recovery, including original settings.
  for (const property of legacy.properties) if (!merged.properties.some(item => item.id === property.id)) merged.properties.push(property);
  for (const [id, secret] of Object.entries(legacy.propertySecrets)) if (!Object.hasOwn(merged.propertySecrets, id)) merged.propertySecrets[id] = secret;
  merged.messageIds = [...new Set([...merged.messageIds, ...legacy.messageIds])];
  return normalize(merged);
}

function stableRanks(kind, entries, committed) {
  const ranks = entries.map(entry => {
    const previous = committed.get(`${kind}/${docId(entry.id)}`);
    if (previous?.kind !== kind) return null;
    const order = JSON.parse(previous.plaintext).order;
    if (!Number.isFinite(order)) throw fault('AGENTE_STORE_INVALID_STATE', 'Ordem persistida inválida.');
    return order;
  });
  const anchors = ranks.flatMap((rank, index) => rank === null ? [] : [{ index, rank }]);
  if (!anchors.length) return entries.map((_, index) => index);
  // An actual reorder of existing IDs is intentional. Inserts/deletes preserve
  // every existing rank, so unshift() never rewrites the entire collection.
  if (anchors.some((anchor, index) => index && anchor.rank <= anchors[index - 1].rank)) return entries.map((_, index) => index);
  const first = anchors[0], last = anchors.at(-1);
  for (let index = 0; index < first.index; index++) ranks[index] = first.rank - (first.index - index);
  for (let anchorIndex = 1; anchorIndex < anchors.length; anchorIndex++) {
    const left = anchors[anchorIndex - 1], right = anchors[anchorIndex], count = right.index - left.index - 1;
    for (let offset = 1; offset <= count; offset++) {
      const fraction = offset / (count + 1);
      ranks[left.index + offset] = left.rank * (1 - fraction) + right.rank * fraction;
    }
  }
  for (let index = last.index + 1; index < entries.length; index++) ranks[index] = last.rank + index - last.index;
  if (ranks.some((rank, index) => !Number.isFinite(rank) || index && rank <= ranks[index - 1])) throw fault('AGENTE_STORE_ORDER_EXHAUSTED', 'Não há precisão suficiente para inserir entre estes registros. A ordem anterior foi preservada.');
  return ranks;
}

function recordsFor(data, committed = new Map()) {
  const records = new Map();
  const put = (location, kind, value, order = 0) => {
    const plaintext = canonical({ order, value });
    if (records.has(location)) throw fault('AGENTE_STORE_INVALID_STATE', 'Identificadores repetidos no estado do agente.');
    records.set(location, { kind, plaintext });
  };
  const { settings, properties, leads, conversations, bookings, propertySecrets, ...rest } = data;
  const { deepseekApiKey = '', ...publicSettings } = settings;
  put('config/settings', 'settings', publicSettings);
  put('config/state', 'state', rest);
  put('private/ai', 'ai', { deepseekApiKey });
  for (const [id, secret] of Object.entries(propertySecrets)) put(`private/property-${docId(id)}`, 'property-secret', { id, secret });
  for (const [kind, entries] of Object.entries({ properties, leads, bookings, conversations })) {
    const ranks = stableRanks(kind, entries, committed);
    entries.forEach((entry, index) => {
      const order = ranks[index];
      const location = `${kind}/${docId(entry.id)}`;
      if (kind !== 'conversations') { put(location, kind, entry, order); return; }
      const { messages, ...conversation } = entry;
      put(location, kind, conversation, order);
      messages.forEach((message, index) => {
        if (!message || typeof message !== 'object' || Array.isArray(message)) throw fault('AGENTE_STORE_INVALID_STATE', 'Mensagem inválida no estado do agente.');
        const id = message.id || `legacy-${index}-${hash(canonical(message)).slice(0, 24)}`;
        put(`${location}/messages/${docId(id)}`, 'message', message, index);
      });
    });
  }
  return records;
}

async function adminDatabase({ projectId, env }) {
  let credentials;
  try {
    const raw = env.AGENTE_FIREBASE_SERVICE_ACCOUNT_JSON || env.FIREBASE_SERVICE_ACCOUNT_JSON;
    const encoded = env.AGENTE_FIREBASE_SERVICE_ACCOUNT_B64 || env.FIREBASE_SERVICE_ACCOUNT_B64;
    if (raw || encoded) credentials = JSON.parse(raw || Buffer.from(encoded, 'base64').toString('utf8'));
  } catch { throw fault('AGENTE_STORE_INVALID_CREDENTIALS', 'Credenciais Firebase Admin inválidas.'); }
  if (credentials && (credentials.project_id || credentials.projectId) !== FIRESTORE_PROJECT_ID) throw fault('AGENTE_STORE_PROJECT_MISMATCH', 'As credenciais Firebase devem pertencer ao projeto grupo-zanotto.');
  const { initializeApp, applicationDefault, cert, deleteApp } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  const app = initializeApp({ projectId, credential: credentials ? cert(credentials) : applicationDefault() }, `agente-zanotto-${randomUUID()}`);
  try { return { db: getFirestore(app), dispose: () => deleteApp(app) }; }
  catch (error) { await deleteApp(app); throw error; }
}

/**
 * Hydrates before resolving. save() validates/schedules cloud persistence; only
 * await flush() guarantees an atomic Firestore commit. The production runtime
 * creates no local database/journal. Financial
 * side effects must await flush() after persisting their intent/unique reference.
 * All writes are fenced by the same lease transaction, within this namespace only.
 */
export async function createFirestoreStore({
  db: suppliedDb, projectId, directory, legacyDirectory, adminToken: suppliedToken,
  encryptionKey, env = process.env, ownerId = randomUUID(), now = Date.now,
  localJournal = false,
  leaseMs = 60_000, heartbeatMs = 20_000, autoFlushMs = 100, maxMutations = 380,
  onLeaseLost = () => {},
} = {}) {
  projectId ||= env.AGENTE_FIREBASE_PROJECT_ID || env.GOOGLE_CLOUD_PROJECT || env.GCLOUD_PROJECT || FIRESTORE_PROJECT_ID;
  if (projectId !== FIRESTORE_PROJECT_ID || suppliedDb?.projectId && suppliedDb.projectId !== FIRESTORE_PROJECT_ID) throw fault('AGENTE_STORE_PROJECT_MISMATCH', 'O armazenamento do agente aceita somente o projeto grupo-zanotto.');
  if (!Number.isInteger(maxMutations) || maxMutations < 3 || maxMutations > 380 || leaseMs < 1000 || heartbeatMs && heartbeatMs >= leaseMs / 2) throw fault('AGENTE_STORE_INVALID_OPTIONS', 'Opções de persistência inválidas.');
  const crypt = codec(keyBuffer(encryptionKey || env.AGENTE_STORE_ENCRYPTION_KEY));
  directory = path.resolve(directory || legacyDirectory || env.AGENTE_DATA_DIR || env.RESERVAPIRI_DATA_DIR || '.data/agente');
  if (localWriters.has(directory)) throw fault('AGENTE_STORE_LOCAL_BUSY', 'O diretório local do agente já está em uso.');
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  localWriters.add(directory);
  const journalFile = path.join(directory, 'state.firestore-journal.json');
  const tokenFile = path.join(directory, 'admin-token.txt');
  const journalLocation = 'local-journal';
  let dispose = async () => {}, db, root, leaseRef, fence, leaseExpiresAt = 0;
  let manifest = null, committed = new Map(), data, revision = 0, durableRevision = 0, pendingImports = [];
  let flushTimer, heartbeatTimer, heartbeatRunning = false, flushPromise, closePromise;
  let closed = false, closing = false, leaseFailure = null, journalFailure = null, lastError = null, inFlight = null, lastAttempt = null;
  const reference = location => root.collection(location.split('/')[0]).doc(location.split('/').slice(1).join('/'));
  const healthy = ({ allowJournalRecovery = false } = {}) => {
    if (closed || closing) throw fault('AGENTE_STORE_CLOSED', 'Armazenamento encerrado.');
    if (leaseFailure) throw leaseFailure;
    if (leaseExpiresAt <= now()) throw fault('AGENTE_STORE_LEASE_LOST', 'A licença exclusiva de escrita expirou. Reinicie o serviço para reconciliar os dados.');
    if (journalFailure && !allowJournalRecovery) throw journalFailure;
  };
  const checkLease = snapshot => {
    const current = snapshot.exists && snapshot.data();
    if (!current || current.ownerId !== ownerId || current.fence !== fence || current.expiresAtMs <= now()) throw fault('AGENTE_STORE_LEASE_LOST', 'Outra instância assumiu o armazenamento do agente.');
  };
  const loseLease = error => {
    if (closed || closing || leaseFailure) return;
    leaseFailure = error.code === 'AGENTE_STORE_LEASE_LOST' ? error : fault('AGENTE_STORE_LEASE_LOST', 'Não foi possível renovar a licença exclusiva de escrita.');
    lastError = leaseFailure.code;
    if (flushTimer) clearTimeout(flushTimer);
    try { onLeaseLost(leaseFailure); } catch { /* A notification cannot change fencing. */ }
  };
  const writeJournal = snapshot => {
    // Cloud-only runtime: callers must await flush() before acknowledging or
    // issuing external effects. Never create a local database or JSON journal.
    if (!localJournal) return;
    try {
      const journal = { schema: SCHEMA, projectId, namespace: FIRESTORE_NAMESPACE, encrypted: crypt.encode({
        data: snapshot, stateHash: hash(canonical(snapshot)), baseVersion: manifest?.committedVersion || 0,
        baseStateHash: manifest?.stateHash || null, inFlight, migration: manifest?.migration || null,
      }, journalLocation) };
      atomicFile(journalFile, JSON.stringify(journal));
    } catch {
      journalFailure = fault('AGENTE_STORE_JOURNAL_FAILED', 'Não foi possível confirmar o journal local. As operações estão bloqueadas até uma gravação local válida ou reinício seguro.');
      lastError = journalFailure.code;
      throw journalFailure;
    }
  };
  const readJournal = () => {
    if (!fs.existsSync(journalFile)) return null;
    try {
      const value = JSON.parse(fs.readFileSync(journalFile, 'utf8'));
      if (value.schema !== SCHEMA || value.projectId !== projectId || value.namespace !== FIRESTORE_NAMESPACE) throw new Error('schema');
      const journal = crypt.decode(value.encrypted, journalLocation);
      // Authenticate the stored snapshot before migrations change its contents.
      // Keep its original hash for comparison with the committed remote ancestor.
      if (journal.stateHash !== hash(canonical(journal.data))) throw new Error('hash');
      const normalized = normalize(journal.data);
      return { ...journal, data: normalized };
    } catch (error) {
      if (error.code === 'AGENTE_STORE_DECRYPT_FAILED') throw error;
      throw fault('AGENTE_STORE_INVALID_JOURNAL', 'O journal local está inválido. Preserve-o para recuperação; nenhum dado foi descartado.');
    }
  };
  const releaseLease = async () => {
    if (!db || !leaseRef || !fence) return;
    await db.runTransaction(async transaction => {
      const snapshot = await transaction.get(leaseRef), current = snapshot.exists && snapshot.data();
      if (current?.ownerId === ownerId && current.fence === fence) transaction.delete(leaseRef);
    });
  };
  const persist = async snapshot => {
    if (leaseFailure) throw leaseFailure;
    if (journalFailure) throw journalFailure;
    // A lost commit acknowledgement must not destroy the journal's known ancestor.
    // Reconcile it before preparing another transaction or replacing inFlight.
    if (inFlight) {
      const remote = await root.get(), current = remote.exists ? remote.data() : null;
      if (current?.committedVersion === inFlight.committedVersion && current?.stateHash === inFlight.stateHash && lastAttempt) {
        manifest = lastAttempt.manifest; committed = lastAttempt.records;
      } else if ((current?.committedVersion || 0) !== (manifest?.committedVersion || 0) || (current?.stateHash || null) !== (manifest?.stateHash || null)) {
        throw fault('AGENTE_STORE_REVISION_CONFLICT', 'A revisão remota mudou. Preserve o journal e reconcilie antes de continuar.');
      }
      inFlight = null; lastAttempt = null;
    }
    const next = recordsFor(snapshot, committed), changes = [];
    for (const [location, record] of next) if (committed.get(location)?.plaintext !== record.plaintext || committed.get(location)?.kind !== record.kind) {
      const wire = { schema: SCHEMA, kind: record.kind, encrypted: crypt.encode(JSON.parse(record.plaintext), location) };
      if (Buffer.byteLength(JSON.stringify(wire)) > MAX_DOCUMENT_BYTES) throw fault('AGENTE_STORE_DOCUMENT_TOO_LARGE', 'Um registro excede o tamanho seguro do Firestore. O estado anterior foi preservado.');
      changes.push({ location, wire });
    }
    for (const location of committed.keys()) if (!next.has(location)) changes.push({ location, remove: true });
    if (changes.length + 2 + pendingImports.length > maxMutations || changes.reduce((size, entry) => size + Buffer.byteLength(JSON.stringify(entry)), 0) > MAX_TRANSACTION_BYTES) throw fault('AGENTE_STORE_TRANSACTION_TOO_LARGE', 'As alterações excedem um commit atômico seguro. Nenhuma alteração foi gravada no Firestore.');
    const stateHash = hash(canonical(snapshot));
    const baseVersion = manifest?.committedVersion || 0, baseHash = manifest?.stateHash || null;
    const nextManifest = { app: 'agente-zanotto', schema: SCHEMA, initialized: true, committedVersion: baseVersion + 1, stateHash,
      committedAt: new Date(now()).toISOString(), migration: manifest?.migration || { source: 'fresh' } };
    inFlight = { committedVersion: nextManifest.committedVersion, stateHash };
    lastAttempt = { manifest: nextManifest, records: next };
    // A later synchronous save keeps this in-flight ancestor in its own journal.
    writeJournal(normalize(data));
    let renewedUntil;
    await db.runTransaction(async transaction => {
      const [lease, currentRoot] = await Promise.all([transaction.get(leaseRef), transaction.get(root)]);
      checkLease(lease);
      const current = currentRoot.exists ? currentRoot.data() : null;
      if ((current?.committedVersion || 0) !== baseVersion || (current?.stateHash || null) !== baseHash) throw fault('AGENTE_STORE_REVISION_CONFLICT', 'A revisão remota mudou. Preserve o journal e reconcilie antes de continuar.');
      renewedUntil = now() + leaseMs;
      for (const change of changes) if (change.remove) transaction.delete(reference(change.location)); else transaction.set(reference(change.location), change.wire);
      for (const entry of pendingImports) transaction.set(root.collection('imports').doc(entry.id), { ...entry.wire, status: 'applied', appliedAt: new Date(now()).toISOString(), committedVersion: nextManifest.committedVersion });
      transaction.set(root, nextManifest);
      transaction.set(leaseRef, { ownerId, fence, expiresAtMs: renewedUntil, updatedAtMs: now() });
    });
    manifest = nextManifest; committed = next; leaseExpiresAt = renewedUntil; inFlight = null; lastAttempt = null; pendingImports = [];
    return stateHash;
  };
  const flush = () => {
    if (closed) return Promise.reject(fault('AGENTE_STORE_CLOSED', 'Armazenamento encerrado.'));
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    if (flushPromise) return flushPromise;
    // Defer execution until the shared promise has been assigned, including the
    // no-op case; otherwise a first no-op flush can permanently cache its promise.
    flushPromise = Promise.resolve().then(async () => {
      try {
        if (leaseFailure) throw leaseFailure;
        if (journalFailure) throw journalFailure;
        while (durableRevision < revision) {
          const capturedRevision = revision, snapshot = normalize(data);
          const stateHash = await persist(snapshot);
          durableRevision = capturedRevision;
          // A concurrent save can fail locally while this older transaction is
          // in flight. Its acknowledgement must not clear that failure latch.
          if (journalFailure) throw journalFailure;
          lastError = null;
          if (revision === capturedRevision && hash(canonical(normalize(data))) === stateHash) {
            if (fs.existsSync(journalFile)) fs.unlinkSync(journalFile);
          } else writeJournal(normalize(data));
        }
      } catch (error) {
        lastError = error.code?.startsWith('AGENTE_STORE_') ? error.code : 'AGENTE_STORE_UNAVAILABLE';
        if (lastError === 'AGENTE_STORE_LEASE_LOST' || lastError === 'AGENTE_STORE_REVISION_CONFLICT') loseLease(error);
        throw error.code?.startsWith('AGENTE_STORE_') ? error : fault('AGENTE_STORE_UNAVAILABLE', 'Não foi possível confirmar a persistência no Firestore. O journal local foi preservado.');
      } finally { flushPromise = null; }
    });
    return flushPromise;
  };
  const save = () => {
    healthy({ allowJournalRecovery: true });
    // Mark dirty before attempting I/O: a failed journal must never make mutated
    // memory appear clean or permit a successful no-op flush/HTTP response.
    revision++;
    try {
      const snapshot = normalize(data);
      recordsFor(snapshot, committed);
      writeJournal(snapshot);
    } catch (error) {
      journalFailure = error.code === 'AGENTE_STORE_JOURNAL_FAILED' ? error : fault('AGENTE_STORE_JOURNAL_FAILED', 'Não foi possível gerar um journal local válido. As operações estão bloqueadas até corrigir e salvar o estado.');
      lastError = journalFailure.code;
      throw journalFailure;
    }
    // An explicit, successful save regenerates the entire journal. A read or
    // flush alone never clears the failure; cloud confirmation is still pending.
    journalFailure = null;
    if (lastError === 'AGENTE_STORE_JOURNAL_FAILED') lastError = null;
    if (!flushTimer && !flushPromise && autoFlushMs >= 0) {
      flushTimer = setTimeout(() => { flushTimer = null; flush().catch(() => {}); }, autoFlushMs);
      flushTimer.unref?.();
    }
  };

  try {
    if (suppliedDb) db = suppliedDb;
    else { const admin = await adminDatabase({ projectId, env }); db = admin.db; dispose = admin.dispose; }
    root = db.collection('agenteZanotto').doc('main');
    leaseRef = root.collection('private').doc('writer-lease');
    await db.runTransaction(async transaction => {
      const snapshot = await transaction.get(leaseRef), current = snapshot.exists && snapshot.data();
      if (current && current.ownerId !== ownerId && current.expiresAtMs > now()) throw fault('AGENTE_STORE_LEASE_BUSY', 'Já existe uma instância ativa gravando os dados do agente.');
      fence = (Number.isSafeInteger(current?.fence) ? current.fence : 0) + 1;
      leaseExpiresAt = now() + leaseMs;
      transaction.set(leaseRef, { ownerId, fence, expiresAtMs: leaseExpiresAt, updatedAtMs: now() });
    });
    const rootSnapshot = await root.get();
    manifest = rootSnapshot.exists ? rootSnapshot.data() : null;
    if (manifest && (manifest.app !== 'agente-zanotto' || manifest.schema !== SCHEMA || manifest.initialized !== true || !Number.isSafeInteger(manifest.committedVersion) || !manifest.stateHash)) throw fault('AGENTE_STORE_NAMESPACE_OCCUPIED', 'O namespace do agente contém dados incompatíveis. Nenhum conteúdo existente será sobrescrito.');
    const loaded = { properties: [], leads: [], conversations: [], bookings: [], propertySecrets: {} };
    let persistedAi;
    let occupied = false;
    for (const kind of ['config', 'properties', 'leads', 'conversations', 'bookings', 'private']) {
      const snapshot = await root.collection(kind).get();
      for (const document of snapshot.docs) {
        if (kind === 'private' && document.id === 'writer-lease') continue;
        occupied = true;
        const location = `${kind}/${document.id}`, wire = document.data();
        if (wire.schema !== SCHEMA || !wire.encrypted) throw fault('AGENTE_STORE_NAMESPACE_OCCUPIED', 'Há documentos incompatíveis no namespace exclusivo do agente.');
        const decoded = crypt.decode(wire.encrypted, location);
        if (!Number.isFinite(decoded.order) || !Object.hasOwn(decoded, 'value')) throw fault('AGENTE_STORE_INVALID_STATE', 'Documento do agente inválido.');
        committed.set(location, { kind: wire.kind, plaintext: canonical(decoded) });
        if (kind === 'config' && document.id === 'settings' && wire.kind === 'settings') loaded.settings = decoded.value;
        else if (kind === 'config' && document.id === 'state' && wire.kind === 'state') Object.assign(loaded, decoded.value);
        else if (kind === 'private' && document.id === 'ai' && wire.kind === 'ai') persistedAi = decoded.value;
        else if (kind === 'private' && document.id.startsWith('property-') && wire.kind === 'property-secret') {
          if (document.id !== `property-${docId(decoded.value.id)}`) throw fault('AGENTE_STORE_INVALID_STATE', 'Configuração privada inválida.');
          loaded.propertySecrets[decoded.value.id] = decoded.value.secret;
        } else if (['properties', 'leads', 'bookings', 'conversations'].includes(kind) && wire.kind === kind && document.id === docId(decoded.value.id)) loaded[kind].push({ order: decoded.order, value: decoded.value, storageId: document.id });
        else throw fault('AGENTE_STORE_NAMESPACE_OCCUPIED', 'Documento desconhecido no namespace exclusivo do agente.');
      }
    }
    if (!manifest && occupied) throw fault('AGENTE_STORE_NAMESPACE_OCCUPIED', 'O namespace contém dados sem manifesto. Nenhum dado será sobrescrito.');
    if (manifest) {
      for (const kind of ['properties', 'leads', 'bookings', 'conversations']) {
        loaded[kind].sort((a, b) => a.order - b.order);
        if (kind === 'conversations') for (const entry of loaded[kind]) {
          const messages = await root.collection('conversations').doc(entry.storageId).collection('messages').get();
          const values = [];
          for (const message of messages.docs) {
            const location = `conversations/${entry.storageId}/messages/${message.id}`, wire = message.data();
            if (wire.schema !== SCHEMA || wire.kind !== 'message') throw fault('AGENTE_STORE_INVALID_STATE', 'Mensagem persistida inválida.');
            const decoded = crypt.decode(wire.encrypted, location);
            if (!Number.isSafeInteger(decoded.order) || decoded.order < 0 || !decoded.value || typeof decoded.value !== 'object') throw fault('AGENTE_STORE_INVALID_STATE', 'Mensagem persistida inválida.');
            values.push(decoded); committed.set(location, { kind: wire.kind, plaintext: canonical(decoded) });
          }
          entry.value.messages = values.sort((a, b) => a.order - b.order).map(item => item.value);
        }
        loaded[kind] = loaded[kind].map(entry => entry.value);
      }
      loaded.settings = { ...loaded.settings, deepseekApiKey: persistedAi?.deepseekApiKey || '' };
      if (hash(canonical(loaded)) !== manifest.stateHash) throw fault('AGENTE_STORE_INTEGRITY_FAILED', 'O estado remoto não corresponde ao manifesto. Preserve os dados e investigue antes de continuar.');
      data = normalize(loaded);
      if (canonical(data) !== canonical(loaded)) revision++;
    }
    const journal = readJournal();
    if (journal) {
      const remoteVersion = manifest?.committedVersion || 0, remoteHash = manifest?.stateHash || null;
      if (remoteHash === journal.stateHash) {
        if (fs.existsSync(journalFile)) fs.unlinkSync(journalFile);
      } else if (remoteVersion === journal.baseVersion && remoteHash === journal.baseStateHash || journal.inFlight?.committedVersion === remoteVersion && journal.inFlight?.stateHash === remoteHash) {
        data = journal.data;
        if (!manifest && journal.migration) manifest = { committedVersion: 0, stateHash: null, migration: journal.migration };
        revision++;
      } else throw fault('AGENTE_STORE_JOURNAL_CONFLICT', 'O journal local diverge da revisão remota. Ambos foram preservados; é necessária reconciliação manual.');
    }
    if (!data) {
      const legacyFile = path.join(path.resolve(legacyDirectory || directory), 'state.json');
      let migration = { source: 'fresh' };
      if (fs.existsSync(legacyFile)) {
        const original = fs.readFileSync(legacyFile), fingerprint = hash(original);
        try { data = normalize(JSON.parse(original.toString('utf8'))); }
        catch { throw fault('AGENTE_STORE_INVALID_LEGACY', 'Não foi possível importar state.json. O arquivo original foi preservado.'); }
        if (localJournal) {
          const backupFile = path.join(path.dirname(legacyFile), `state.firestore-backup-${fingerprint.slice(0, 20)}.json`);
          if (fs.existsSync(backupFile)) {
            if (hash(fs.readFileSync(backupFile)) !== fingerprint) throw fault('AGENTE_STORE_BACKUP_CONFLICT', 'O backup local existente diverge do estado original.');
          } else { fs.copyFileSync(legacyFile, backupFile, fs.constants.COPYFILE_EXCL); fs.chmodSync(backupFile, 0o600); }
        }
        const prepared = prepareLegacyImport(JSON.parse(original.toString('utf8')), { encryptionKey: encryptionKey || env.AGENTE_STORE_ENCRYPTION_KEY });
        pendingImports.push({ id: prepared.id, wire: prepared.wire });
        migration = { source: 'legacy-json', fingerprint, archive: `imports/${prepared.id}` };
      } else data = normalize({ version: 1, settings: defaultSettings(), conversations: [], bookings: [], messageIds: [] });
      manifest = { committedVersion: 0, stateHash: null, migration };
      revision++;
    }
    const imports = await root.collection('imports').get();
    for (const document of imports.docs) {
      const wire = document.data();
      if (wire.status !== 'pending') continue;
      if (wire.schema !== SCHEMA || wire.kind !== 'legacy-import' || wire.fingerprint !== document.id) throw fault('AGENTE_STORE_INVALID_IMPORT', 'Arquivo de migração incompatível.');
      const decoded = crypt.decode(wire.encrypted, `imports/${document.id}`);
      if (decoded.fingerprint !== document.id || hash(canonical(decoded.data)) !== document.id) throw fault('AGENTE_STORE_INVALID_IMPORT', 'Arquivo de migração não corresponde ao conteúdo autenticado.');
      data = mergeLegacyImport(data, decoded.data);
      pendingImports.push({ id: document.id, wire }); revision++;
    }
    if (revision) { writeJournal(data); await flush(); }
    const configuredToken = suppliedToken || env.AGENTE_ADMIN_TOKEN || env.RESERVAPIRI_ADMIN_TOKEN;
    const adminToken = configuredToken || (fs.existsSync(tokenFile) && fs.readFileSync(tokenFile, 'utf8').trim()) || randomBytes(32).toString('hex');
    if (typeof adminToken !== 'string' || adminToken.length < 24) throw fault('AGENTE_STORE_INVALID_ADMIN_TOKEN', 'AGENTE_ADMIN_TOKEN deve ter ao menos 24 caracteres.');
    if (!configuredToken && localJournal) atomicFile(tokenFile, adminToken);
    if (heartbeatMs > 0) {
      heartbeatTimer = setInterval(() => {
        if (closed || closing || leaseFailure || heartbeatRunning) return;
        heartbeatRunning = true;
        db.runTransaction(async transaction => {
          const snapshot = await transaction.get(leaseRef); checkLease(snapshot);
          const expiresAtMs = now() + leaseMs;
          transaction.set(leaseRef, { ownerId, fence, expiresAtMs, updatedAtMs: now() });
          return expiresAtMs;
        }).then(expiresAtMs => { leaseExpiresAt = Math.max(leaseExpiresAt, expiresAtMs); }).catch(loseLease).finally(() => { heartbeatRunning = false; });
      }, heartbeatMs);
      heartbeatTimer.unref?.();
    }
    return {
      data, adminToken, tokenFile, journalFile, save, flush, assertHealthy: healthy,
      getStatus: () => ({ provider: 'firestore', projectId, namespace: FIRESTORE_NAMESPACE, encrypted: true, durability: 'flush', localJournal,
        lease: closed ? 'closed' : leaseFailure || leaseExpiresAt <= now() ? 'lost' : 'owned', pending: Boolean(journalFailure) || durableRevision < revision,
        committedVersion: manifest.committedVersion, lastCheckedAt: new Date(leaseExpiresAt - leaseMs).toISOString(), lastError }),
      close() {
        if (closePromise) return closePromise;
        closing = true;
        if (flushTimer) clearTimeout(flushTimer);
        if (heartbeatTimer) clearInterval(heartbeatTimer);
        closePromise = (async () => {
          let error;
          try { await flush(); } catch (failure) { error = failure; }
          try { await releaseLease(); } catch (failure) { error ||= fault('AGENTE_STORE_UNAVAILABLE', 'Não foi possível liberar a licença remota; ela expirará automaticamente.'); }
          closed = true; localWriters.delete(directory);
          try { await dispose(); } catch { error ||= fault('AGENTE_STORE_UNAVAILABLE', 'Não foi possível encerrar a conexão Firebase Admin.'); }
          if (error) throw error;
        })();
        return closePromise;
      },
    };
  } catch (error) {
    if (flushTimer) clearTimeout(flushTimer);
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    try { await releaseLease(); } catch { /* Original startup failure wins. */ }
    localWriters.delete(directory);
    try { await dispose(); } catch { /* Original startup failure wins. */ }
    throw error.code?.startsWith('AGENTE_STORE_') ? error : fault('AGENTE_STORE_UNAVAILABLE', 'Não foi possível inicializar o armazenamento Firestore do agente.');
  }
}

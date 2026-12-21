import { createHash, randomUUID } from 'node:crypto';
import {WHATSAPP_SESSION_MAX_BYTES} from './vault.js';

const STATE_ID = 'platform-whatsapp-state';
const fault = (code, message, status = 503, requestMayHaveSucceeded = false) => Object.assign(new Error(message), { code: 'PLATFORM_WHATSAPP_' + code, status, requestMayHaveSucceeded });
const sha = value => createHash('sha256').update(value).digest('hex');
const persistenceCode=error=>Number.isInteger(error?.code)?'FIRESTORE_'+error.code:/^PLATFORM_WHATSAPP_[A-Z_]{1,60}$/.test(error?.code||'')?error.code:['ABORTED','UNAVAILABLE','DEADLINE_EXCEEDED','RESOURCE_EXHAUSTED','INVALID_RECORD','vault_integrity_failed','invalid_credentials'].includes(error?.code)?error.code:'UNKNOWN';
const messageTime = value => { const number=typeof value==='number'?value:typeof value?.toNumber==='function'?value.toNumber():Number(value);return Number.isFinite(number)&&number>0?(number>=1e12?number:number*1000):null; };
const directJid = jid => typeof jid==='string'&&/^[\d:]+@(?:s\.whatsapp\.net|lid|hosted|hosted\.lid)$/.test(jid);
const jidKind = jid => typeof jid!=='string'?'other':jid.endsWith('@hosted.lid')?'hosted_lid':jid.endsWith('@hosted')?'hosted_pn':jid.endsWith('@s.whatsapp.net')?'pn':jid.endsWith('@lid')?'lid':jid.endsWith('@g.us')?'group':jid.endsWith('@broadcast')?'broadcast':'other';
const context = id => ({ tenantId: 'platform', kind: 'payments', provider: 'platform-whatsapp', environment: 'production', version: id });
// QR pairing persists the signed account and me identity without necessarily
// setting `registered`. A preliminary pairing-code me value alone is not proof
// of pairing and must not restart an unfinished QR/session on deployment.
const pairedAuth = value => value?.registered === true || Boolean(
  /^[1-9]\d{7,19}(?::\d{1,5})?@(?:s\.whatsapp\.net|lid)$/.test(value?.me?.id || '')
  && value.account?.details && value.account?.accountSignatureKey && value.account?.accountSignature
  && value.account?.deviceSignature && Array.isArray(value.signalIdentities) && value.signalIdentities.length
);
const personalPhone = value => {
  if (typeof value !== 'string' || value.length > 32 || /[^\d+().\s-]/.test(value)) throw fault('INVALID_RECIPIENT', 'Informe um WhatsApp individual com DDD.', 422);
  let phone = value.replace(/\D/g, '');
  if (value.trim().startsWith('+') && !/^55\d{10,11}$/.test(phone)) throw fault('INVALID_RECIPIENT', 'Informe um WhatsApp brasileiro com DDD.', 422);
  if (/^\d{10,11}$/.test(phone)) phone = '55' + phone;
  if (!/^55[1-9]\d\d{8,9}$/.test(phone)) throw fault('INVALID_RECIPIENT', 'Informe um WhatsApp brasileiro com DDD.', 422);
  return phone;
};
const defaultSdk = async () => {
  const [baileys, pino, qrcode] = await Promise.all([import('@whiskeysockets/baileys'), import('pino'), import('qrcode')]);
  return { baileys, logger: pino.default({ level: 'silent' }), qrToDataURL: value => qrcode.default.toDataURL(value, { width: 320, margin: 2, errorCorrectionLevel: 'M' }) };
};
const inboundText = value => {
  for(let depth=0;value&&depth<4;depth++){
    if(value.protocolMessage||value.reactionMessage)return '';
    if(typeof value.conversation==='string')return value.conversation;
    if(typeof value.extendedTextMessage?.text==='string')return value.extendedTextMessage.text;
    value=(value.ephemeralMessage||value.viewOnceMessage||value.viewOnceMessageV2)?.message;
  }
  return '';
};
const inboundLocation = value => {
  for (let depth = 0; value && depth < 4; depth++) {
    if (value.protocolMessage || value.reactionMessage || value.liveLocationMessage) return null;
    const point = value.locationMessage;
    if (point) return Number.isFinite(point.degreesLatitude) && Number.isFinite(point.degreesLongitude)
      && Math.abs(point.degreesLatitude) <= 90 && Math.abs(point.degreesLongitude) <= 180
      ? { latitude: point.degreesLatitude, longitude: point.degreesLongitude } : null;
    value = (value.ephemeralMessage || value.viewOnceMessage || value.viewOnceMessageV2)?.message;
  }
  return null;
};
const inboundMedia = value => {
  for(let depth=0;value&&depth<4;depth++){
    if(value.viewOnceMessage||value.viewOnceMessageV2||value.viewOnceMessageV2Extension)return{kind:'unsupported'};
    if(value.imageMessage)return{kind:'image',image:value.imageMessage};
    if(value.documentMessage)return {kind:'document',document:value.documentMessage};
    if(value.videoMessage||value.stickerMessage)return{kind:'unsupported'};
    value=value.ephemeralMessage?.message||value.documentWithCaptionMessage?.message;
  }
  return null;
};
const senderPhone = async (key,current) => {
  const read=jid=>typeof jid==='string'?jid.match(/^([1-9]\d{7,14})(?::\d+)?@(?:s\.whatsapp\.net|hosted)$/)?.[1]:'';
  if(read(key?.remoteJid))return read(key.remoteJid);
  if(!['lid','hosted_lid'].includes(jidKind(key?.remoteJid)))return '';
  if(read(key.remoteJidAlt))return read(key.remoteJidAlt);
  try{return read(await current.signalRepository?.lidMapping?.getPNForLID?.(key.remoteJid))||'';}catch{return '';}
};

/** A dedicated PiriTur account. Construction/status never load the SDK or connect. */
export function createPlatformWhatsApp({ repository, vault, enabled = false, demo = false, loadSdk = defaultSdk, now = Date.now,
  timers = globalThis, leaseMs = 60000, heartbeatMs = 15000, qrTtlMs = 60000, onMessage, onConnection, receiveLocations = false, receiveImages = false, receiveDocuments = false, normalizeRecipient = personalPhone } = {}) {
  if (typeof enabled !== 'boolean' || typeof demo !== 'boolean' || !Number.isInteger(leaseMs) || leaseMs < 100 || !Number.isInteger(heartbeatMs) || heartbeatMs < 10 || heartbeatMs >= leaseMs || !Number.isInteger(qrTtlMs) || qrTtlMs < 10) throw Error('Configuração WhatsApp inválida.');
  const configured = enabled && !demo && Boolean(repository?.getPlatformCommunicationRecord && repository?.updatePlatformCommunicationRecord && vault?.seal && vault?.open);
  const owner = randomUUID();
  let state = { status: 'disconnected', qrDataUrl: null, phoneMasked: '', lastError: '', configured }, socket = null, sdk = null, pending = null, connectPending = null, readyAt=0;
  let lease = null, authGeneration = '', localGeneration = 0, desired = false, closing = false, closed = false, failure = null;
  let lastClosure=null;
  let heartbeat = null, retry = null, qrTimer = null, pairingTimer=null, qrRevision = 0, retries = 0, saveTail = Promise.resolve();
  const diagnostics={received:0,skippedBeforeReady:0,skippedOld:0,dispatched:0,handled:0,lastInboundAt:null,lastHandledAt:null,lastFailureCode:null,lastFailureStage:null,lastFailureAt:null,lastFailureBytes:null};
  Object.assign(diagnostics,{wireMessages:0,lastWireAt:null,lastWireKind:null,lastWireAgeMs:null,notifyMessages:0,appendMessages:0,ignoredSelf:0,ignoredUnsupported:0,unresolvedSender:0,inboundFailures:0,lastInboundFailureCode:null,lastSkippedReason:null,sdkWarnings:0,sdkErrors:0,lastSdkIssue:null,lastSdkIssueAt:null});
  let authJobs=0,authSince=0;
  const receiveLogger=base=>new Proxy(base||{}, {get(target,key){if(key==='child')return(...args)=>receiveLogger(target.child?.(...args)||target);if(key==='warn'||key==='error')return(...args)=>{const label=args.filter(v=>typeof v==='string').join(' ');diagnostics[key==='warn'?'sdkWarnings':'sdkErrors']++;diagnostics.lastSdkIssue=/decrypt|cipher|pre.?key|bad mac/i.test(label)?'decrypt':/app.?state|sync/i.test(label)?'sync':/socket|connection|stream/i.test(label)?'connection':'other';diagnostics.lastSdkIssueAt=timestamp();};const value=target[key];return typeof value==='function'?value.bind(target):value;}});
  const timestamp = at => new Date(at ?? now()).toISOString();
  const permitted = () => { if (!configured || closed) throw fault('NOT_CONFIGURED', 'Habilite o WhatsApp da plataforma e confira sua persistência.'); };
  const setState = (status, lastError = '') => { state = { status, qrDataUrl: null, phoneMasked: '', lastError, configured }; };
  const live = (generation, current) => !closed && !closing && desired && localGeneration === generation && socket === current;
  const cancelTimer = name => { const value = name === 'heartbeat' ? heartbeat : name === 'retry' ? retry : qrTimer; if (value) timers.clearTimeout(value); if (name === 'heartbeat') heartbeat = null; else if (name === 'retry') retry = null; else qrTimer = null; };
  const endSocket = (current, message) => { try { current?.end?.(new Error(message)); } catch { /* The durable lease remains the sending boundary. */ } };
  const stopSocket = () => { const previous = socket; socket = null; endSocket(previous, 'Conexão da plataforma encerrada.'); };
  const stateRecord = previous => {
    const value = previous || { id: STATE_ID, desiredConnection: false, authGeneration: randomUUID(), leaseEpoch: 0, lease: null, updatedAt: timestamp() };
    if (value.id !== STATE_ID || typeof value.desiredConnection !== 'boolean' || typeof value.authGeneration !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value.authGeneration) || !Number.isSafeInteger(value.leaseEpoch) || value.leaseEpoch < 0 || value.lease && (typeof value.lease.owner !== 'string' || !Number.isSafeInteger(value.lease.epoch) || !Number.isFinite(Date.parse(value.lease.expiresAt)))) throw fault('STATE_INVALID', 'A sessão persistida precisa de conferência.');
    return value;
  };
  const owns = saved => Boolean(lease && saved.lease?.owner === owner && saved.lease.epoch === lease.epoch && Date.parse(saved.lease.expiresAt) > now());
  const acquire = async () => {
    const saved = await repository.updatePlatformCommunicationRecord('settings', STATE_ID, previous => {
      const value = stateRecord(previous);
      if (value.lease && value.lease.owner !== owner && Date.parse(value.lease.expiresAt) > now()) throw fault('LEASE_HELD', 'Outra instância mantém a conexão WhatsApp. Aguarde a liberação.', 409);
      const epoch = value.leaseEpoch + 1;
      return { ...value, desiredConnection: true, leaseEpoch: epoch, lease: { owner, epoch, expiresAt: timestamp(now() + leaseMs) }, updatedAt: timestamp() };
    });
    lease = saved.lease; authGeneration = saved.authGeneration; desired = true;
  };
  const renew = async () => {
    const saved = await repository.updatePlatformCommunicationRecord('settings', STATE_ID, previous => {
      const value = stateRecord(previous);
      if (!owns(value) || !value.desiredConnection || value.authGeneration !== authGeneration) throw fault('LEASE_LOST', 'A reserva da conexão foi encerrada. Conecte novamente pelo painel.', 409);
      return { ...value, lease: { ...value.lease, expiresAt: timestamp(now() + leaseMs) }, updatedAt: timestamp() };
    });
    lease = saved.lease;
  };
  const release = async ({ logout = false, disable = false, closure } = {}) => {
    if (!lease) return;
    await repository.updatePlatformCommunicationRecord('settings', STATE_ID, previous => {
      const value = stateRecord(previous);
      if (value.lease?.owner !== owner || value.lease.epoch !== lease.epoch) return value;
      return { ...value, ...(logout || disable ? { desiredConnection: false } : {}), ...(logout ? { authGeneration: randomUUID() } : {}),...(closure?{lastClosure:closure}:{}), lease: null, updatedAt: timestamp() };
    });
    lease = null;
  };
  const guard = () => ({ lease: { id: STATE_ID, owner, epoch: lease?.epoch, at: timestamp() } });
  const seal = (id, value) => ({ id, sealed: vault.seal(value, context(id)), updatedAt: timestamp() });
  const readSealed = async id => { const stored = await repository.getPlatformCommunicationRecord('whatsapp-auth', id); if (!stored) return null; if (stored.id !== id || !stored.sealed) throw fault('AUTH_INVALID', 'A sessão privada não pôde ser validada.'); return vault.open(stored.sealed, context(id)); };
  const writeSealed = (id, value) => repository.updatePlatformCommunicationRecord('whatsapp-auth', id, () => seal(id, value), guard());
  const latch = (error,stage='session') => {
    if(!failure){diagnostics.lastFailureCode=persistenceCode(error);diagnostics.lastFailureStage=stage;diagnostics.lastFailureAt=timestamp();diagnostics.lastFailureBytes=Number.isSafeInteger(error?.sizeBytes)?error.sizeBytes:null;console.warn('PirIA WhatsApp persistence: '+diagnostics.lastFailureCode+' ('+stage+')');}
    if (!failure) failure = fault('PERSISTENCE_FAILED', 'A sessão não pôde ser confirmada. Envios foram bloqueados.');
    if (closed || closing) return failure;
    desired = false; localGeneration++; cancelTimer('heartbeat'); cancelTimer('retry'); cancelTimer('qr');stopPairingTimer(); stopSocket(); setState('error', failure.message);
    return failure;
  };
  const durable = async () => { await saveTail; if (failure) throw failure; await renew(); };
  const queueSave = work => {
    if(authJobs++===0)authSince=now();
    const running = saveTail.then(async () => { if (failure) throw failure; return work(); }).catch(error => { throw latch(error,'auth_write'); });
    const finished=()=>{authJobs--;if(!authJobs)authSince=0;};void running.then(finished,finished);
    saveTail = running.catch(() => {}); return running;
  };
  const scheduleHeartbeat = () => {
    cancelTimer('heartbeat');
    heartbeat = timers.setTimeout(() => { heartbeat = null;if(!desired||closed||closing)return;void renew().then(() => { if (desired && !closed && !closing) scheduleHeartbeat(); }).catch(error=>{if(desired&&!closed&&!closing)latch(error,'lease_heartbeat');}); }, heartbeatMs);
    heartbeat?.unref?.();
  };
  const clearQr = () => { qrRevision++; cancelTimer('qr'); state.qrDataUrl = null;state.qrExpiresAt=null; };
  const stopPairingTimer=()=>{if(pairingTimer)timers.clearTimeout(pairingTimer);pairingTimer=null;};
  const makeAuth = async baileys => {
    if (!baileys?.BufferJSON?.replacer || !baileys.BufferJSON.reviver || typeof baileys.initAuthCreds !== 'function') throw fault('SDK_INVALID', 'O módulo de conexão está indisponível.');
    const encode = value => {
      const json = JSON.stringify(value, baileys.BufferJSON.replacer);
        const sizeBytes=typeof json==='string'?Buffer.byteLength(JSON.stringify({json})):0;
        if (typeof json !== 'string' || sizeBytes > WHATSAPP_SESSION_MAX_BYTES) throw Object.assign(fault('AUTH_TOO_LARGE', 'Uma chave da sessão excedeu o limite seguro.'),{sizeBytes});
      return json;
    };
    const decode = value => JSON.parse(value, (name, item) => item?.type === 'Buffer' && Array.isArray(item.data) ? Buffer.from(item.data) : baileys.BufferJSON.reviver(name, item));
    const key = (type, id) => {
      if (typeof type !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(type) || typeof id !== 'string' || !id || id.length > 1000 || /[\x00-\x1f]/.test(id)) throw fault('AUTH_KEY_INVALID', 'Uma chave da sessão é inválida.');
      return sha(JSON.stringify(['auth', authGeneration, type, id]));
    };
    const credsId = key('creds', 'primary'), stored = await readSealed(credsId);
    const creds = stored ? decode(stored.json) : baileys.initAuthCreds();
    const saveCreds = () => { try { const json = encode(creds); return queueSave(() => writeSealed(credsId, { json })); } catch (error) { return Promise.reject(latch(error)); } };
    await saveCreds();
    return { state: { creds, keys: {
      async get(type, ids) {
        await saveTail; if (failure) throw failure;
        const values = {};
        for (const id of ids) { const wire = await readSealed(key(type, id)); let value = wire && wire.json !== null ? decode(wire.json) : null; if (type === 'app-state-sync-key' && value && baileys.proto?.Message?.AppStateSyncKeyData?.fromObject) value = baileys.proto.Message.AppStateSyncKeyData.fromObject(value); values[id] = value; }
        return values;
      },
      set(data) {
        let entries;
        try { entries = Object.entries(data || {}).flatMap(([type, values]) => Object.entries(values).map(([id, value]) => [key(type, id), value == null ? null : encode(value)])); }
        catch (error) { return Promise.reject(latch(error)); }
        return queueSave(async () => {
          // Keys in one SDK update have distinct IDs. Bounded parallel writes
          // retain the lease check on every transaction without serializing
          // hundreds of pre-keys before the socket can become ready.
          for(let offset=0;offset<entries.length;offset+=8){
            const results=await Promise.allSettled(entries.slice(offset,offset+8).map(([id,json])=>writeSealed(id,{json})));
            const failed=results.find(result=>result.status==='rejected');if(failed)throw failed.reason;
          }
        });
      },
    } }, saveCreds };
  };
  const start = async generation => {
    sdk ||= await loadSdk(); const baileys = sdk.baileys || sdk;
    const makeSocket = baileys.default || baileys.makeWASocket;
    if (typeof makeSocket !== 'function') throw fault('SDK_INVALID', 'O módulo de conexão está indisponível.');
    const persistence = await makeAuth(baileys);
    if (generation !== localGeneration || closed || closing || !desired) return;
    const getVersion = baileys.fetchLatestWaWebVersion || baileys.fetchLatestBaileysVersion;
    const version = getVersion ? (await getVersion({ signal: AbortSignal.timeout(12000) }))?.version : undefined;
    if (getVersion && (!Array.isArray(version) || version.length !== 3 || !version.every(Number.isSafeInteger))) throw fault('VERSION_UNAVAILABLE', 'Não foi possível conferir a versão do WhatsApp. Tente conectar novamente.');
    if (generation !== localGeneration || closed || closing || !desired) return;
    await durable();
    const current = makeSocket({ ...(version ? { version } : {}), logger: receiveLogger(sdk.logger), browser: baileys.Browsers?.ubuntu?.('Chrome') || ['PiriTur', 'Chrome', '1.0'], auth: persistence.state,
      // Bootstrap/recent sync supplies LID mappings and companion routing. It
      // must stay enabled even though old chat messages never enter onMessage.
      printQRInTerminal: false, markOnlineOnConnect: false, syncFullHistory: false, shouldSyncHistoryMessage: ({syncType}={}) => Number.isInteger(syncType)&&syncType!==(baileys.proto?.HistorySync?.HistorySyncType?.FULL??2), shouldIgnoreJid: jid => !directJid(jid), getMessage: async () => undefined, connectTimeoutMs: 20000, defaultQueryTimeoutMs: 20000, qrTimeout: qrTtlMs });
    socket = current; scheduleHeartbeat();
    current.ws?.on?.('CB:message',node=>{if(!live(generation,current))return;diagnostics.wireMessages++;diagnostics.lastWireAt=timestamp();diagnostics.lastWireKind=jidKind(node?.attrs?.from);const at=messageTime(node?.attrs?.t);diagnostics.lastWireAgeMs=at===null?null:Math.max(-31536000000,Math.min(31536000000,now()-at));});
    current.ev.on('creds.update', () => { if (live(generation, current)) void persistence.saveCreds().catch(latch); });
    current.ev.on('connection.update', update => { void handleConnection(update, generation, current, baileys).catch(latch); });
    if(typeof onMessage==='function')current.ev.on('messages.upsert',({type,messages})=>{
      if(!live(generation,current))return;
      if(type!=='notify'){if(type==='append')diagnostics.appendMessages+=(messages||[]).length;return;}
      diagnostics.notifyMessages+=(messages||[]).length;
      if(state.status!=='connected'){diagnostics.skippedBeforeReady+=(messages||[]).length;return;}
      for(const message of messages||[]){
        const receivedAt=now(),sentAt=messageTime(message?.messageTimestamp);
        // Offline catch-up is also delivered as notify. Never turn it into a
        // fresh reply, or hold it behind auth writes until reconnect completes.
        if(sentAt!==null&&(sentAt<readyAt-1000||receivedAt-sentAt>90000||sentAt>receivedAt+30000)){diagnostics.skippedOld++;diagnostics.lastSkippedReason=sentAt>receivedAt+30000?'future_timestamp':receivedAt-sentAt>90000?'expired':'before_connection';continue;}
        const incoming=receiveImages||receiveDocuments?inboundMedia(message?.message):null;
        const media=incoming?.kind==='document'&&receiveDocuments?incoming:receiveImages?incoming:null;
        const key=message?.key,content=(inboundText(message?.message)||String(media?.image?.caption||(receiveDocuments&&media?.document?.caption)||'')).trim(),location=receiveLocations?inboundLocation(message?.message):null;
        if(key?.fromMe){diagnostics.ignoredSelf++;continue;}
        if(!key?.id||typeof key.id!=='string'||key.id.length>200||key.participant||(!content&&!location&&!media)||content.length>2000||!directJid(key.remoteJid)){diagnostics.ignoredUnsupported++;continue;}
        diagnostics.received++;diagnostics.lastInboundAt=timestamp();
        void Promise.resolve().then(async()=>{
          await durable();if(!live(generation,current)||state.status!=='connected'||sentAt!==null&&now()-sentAt>90000)return;const phone=await senderPhone(key,current);if(!phone){diagnostics.unresolvedSender++;return;}if(!live(generation,current))return;
          let photo;
          if(media?.kind==='image'||media?.kind==='document'&&receiveDocuments){
            const file=media.image||media.document,limit=media.document?5242880:8388608;
            const mime=String(file.mimetype||'').split(';')[0].trim().toLowerCase();
            let downloading;
            photo={kind:media.kind,mime,load:()=>downloading??=(async()=>{
              const types=media.document?['application/pdf','text/plain','text/markdown','text/x-markdown']:['image/jpeg','image/png','image/webp'];
              if(!live(generation,current)||!types.includes(mime)||Number(file.fileLength||0)>limit)throw Error('Invalid media');
              if(file.url){const u=new URL(file.url);if(u.protocol!=='https:'||u.username||u.password||u.port&&u.port!=='443'||!/(?:^|\.)(?:whatsapp\.net|whatsapp\.com|fbcdn\.net)$/.test(u.hostname))throw Error('Invalid media host');}
              if(file.directPath&&(!file.directPath.startsWith('/')||file.directPath.startsWith('//')||file.directPath.length>4096||/[\r\n\\]/.test(file.directPath)))throw Error('Invalid media path');
              await durable();const controller=new AbortController();let stream;const timer=setTimeout(()=>{controller.abort();stream?.destroy?.(new Error('Media timeout'));},10000);
              try{stream=await baileys.downloadContentFromMessage(file,media.kind,{options:{signal:controller.signal,redirect:'error'}});const chunks=[];let size=0;for await(const b of stream){size+=b.length;if(size>limit)throw Error('Media too large');chunks.push(Buffer.from(b));}return Buffer.concat(chunks,size);}finally{clearTimeout(timer);controller.abort();stream?.destroy?.();}
            })()};
          }else if(media)photo={kind:'unsupported'};
          diagnostics.dispatched++;await onMessage({id:key.id,jid:key.remoteJid,phone,text:content,receivedAt,...(sentAt!==null?{sentAt}:{}),...(location?{location}:{}),...(photo?{media:photo}:{}),name:String(message.pushName||'').slice(0,160)},()=>live(generation,current)&&state.status==='connected'&&now()-(sentAt??receivedAt)<=90000);diagnostics.handled++;diagnostics.lastHandledAt=timestamp();
        }).catch(error=>{diagnostics.inboundFailures++;diagnostics.lastInboundFailureCode=/^[A-Z][A-Z0-9_]{1,80}$/.test(error?.code||'')?error.code:'INBOUND_FAILED';if(live(generation,current))state.lastError='Uma mensagem precisa de conferência no atendimento.';});
      }
    });
  };
  const runStart = generation => {
    const running = start(generation).catch(async error => {
      if (generation !== localGeneration || closed || closing) return;
      desired = false;stopPairingTimer(); cancelTimer('heartbeat'); stopSocket(); setState('error', error.code === 'PLATFORM_WHATSAPP_VERSION_UNAVAILABLE' ? error.message : 'Não foi possível iniciar o WhatsApp. Confira a conexão e tente novamente.');
      await release().catch(() => {});
    });
    pending = running; void running.finally(() => { if (pending === running) pending = null; }); return running;
  };
  async function handleConnection(update, generation, current, baileys) {
    if (!live(generation, current)) return;
    if (update.qr) {
      const revision = ++qrRevision;
      const qr = sdk.qrToDataURL ? await sdk.qrToDataURL(update.qr) : await (await import('qrcode')).default.toDataURL(update.qr, { width: 320, margin: 2 });
      if (!live(generation, current) || revision !== qrRevision) return;
      state = { status: 'qr', qrDataUrl: qr, qrExpiresAt:timestamp(now()+qrTtlMs),phoneMasked: '', lastError: '', configured };
      if(!pairingTimer){pairingTimer=timers.setTimeout(()=>{pairingTimer=null;if(!desired||closed||closing||state.status==='connected')return;desired=false;localGeneration++;clearQr();cancelTimer('heartbeat');cancelTimer('retry');stopSocket();setState('disconnected','A tentativa de conexão expirou. Solicite um novo QR Code quando estiver com o celular.');void release({disable:true}).catch(latch);},180000);pairingTimer?.unref?.();}
      cancelTimer('qr'); qrTimer = timers.setTimeout(() => { qrTimer = null; if (revision !== qrRevision || !live(generation, current)) return; clearQr(); state.status = 'connecting'; state.lastError = 'QR Code expirado. Aguarde o próximo ou conecte novamente.'; }, qrTtlMs); qrTimer?.unref?.();
    }
    if (update.connection === 'open') {
      await durable(); if (!live(generation, current)) return; clearQr();stopPairingTimer(); retries = 0;
      readyAt=now();
      const phone = String(current.user?.id || '').split('@')[0].split(':')[0];
      state = { status: 'connected', qrDataUrl: null, phoneMasked: /^\d{10,15}$/.test(phone) ? '+** *****-' + phone.slice(-4) : '', lastError: '', configured };
      onConnection?.('connected');
    }
    if (update.connection !== 'close') return;
    onConnection?.('closed');
    clearQr(); socket = null; cancelTimer('heartbeat');
    const code = Number(update.lastDisconnect?.error?.output?.statusCode || update.lastDisconnect?.error?.statusCode || 0);
    const terminal = [baileys.DisconnectReason?.loggedOut || 401, baileys.DisconnectReason?.connectionReplaced || 440, baileys.DisconnectReason?.badSession || 500,516].includes(code);
    if (terminal || retries >= 4) {
      desired = false;stopPairingTimer();setState('disconnected', code===516?'O WhatsApp recusou o pareamento deste dispositivo (516). A tentativa foi interrompida. Solicite um novo QR ou peça à equipe para verificar a compatibilidade da conta Business.':terminal ? 'Sessão encerrada. Conecte novamente pelo QR Code.' : 'Reconexão interrompida após quatro tentativas. Conecte pelo painel.');state.lastDisconnectCode=code;
      lastClosure={at:timestamp(),source:'whatsapp_sdk',code:Number.isInteger(code)&&code>=0&&code<1000?code:0,terminal,retries};
      await release({ logout: [401,500,516].includes(code), disable: true,closure:lastClosure });
      await repository.appendAudit?.({action:'platform_whatsapp.session_closed',...lastClosure}).catch(()=>{});return;
    }
    retries++; setState('connecting', 'Conexão interrompida. Tentando reconectar.');state.lastDisconnectCode=code;
    const delay = code === (baileys.DisconnectReason?.restartRequired || 515) ? 300 : Math.min(15000, 1000 * 2 ** (retries - 1));
    retry = timers.setTimeout(() => { retry = null; if (desired && localGeneration === generation && !closed && !closing) void runStart(generation); }, delay); retry?.unref?.();
  }
  const connect = async () => {
    permitted(); if (closing) throw fault('BUSY', 'Aguarde o encerramento da conexão antes de conectar novamente.', 409);
    if (connectPending) return connectPending;
    if (pending) { await pending; return { ...state }; }
    if (socket && desired || retry) return { ...state };
    failure = null; saveTail = Promise.resolve(); closing = false; retries = 0; setState('connecting');
    const generation = ++localGeneration;
    const work = (async () => {
      try {
        await acquire();
        if (closing || closed || generation !== localGeneration) { desired = false; await release(); return { ...state }; }
        await runStart(generation);
      } catch (error) { setState('error', error.code === 'PLATFORM_WHATSAPP_LEASE_HELD' ? error.message : 'Não foi possível reservar a sessão WhatsApp.'); throw error; }
      return { ...state };
    })();
    connectPending = work;
    try { return await work; } finally { if (connectPending === work) connectPending = null; }
  };
  // All message types share the same durable reservation and uncertain-send
  // boundary. Only bytes are accepted for images; the SDK never fetches URLs.
  async function sendPayload({ phone: rawPhone, idempotencyKey, payload, fingerprint }) {
    permitted(); const phone = normalizeRecipient(rawPhone);
    if (typeof phone !== 'string' || !/^\d{8,15}$/.test(phone)) throw fault('INVALID_RECIPIENT', 'Informe uma conversa individual válida.', 422);
    if (typeof idempotencyKey !== 'string' || !idempotencyKey || idempotencyKey.length > 200 || /[\x00-\x1f]/.test(idempotencyKey)) throw fault('INVALID_MESSAGE', 'Confira a referência da mensagem.', 422);
    const current = socket;
    if (!current || state.status !== 'connected' || !desired || closing || failure) throw fault('NOT_CONNECTED', 'Conecte o WhatsApp da plataforma antes de enviar.');
    await durable();
    const id = sha(JSON.stringify(['send', idempotencyKey])), digest = sha(JSON.stringify([phone, fingerprint])); let replay = null;
    await repository.updatePlatformCommunicationRecord('whatsapp-auth', id, previous => {
      if (previous) {
        const stored = vault.open(previous.sealed, context(id));
        // Preserve idempotency for text records written before media support.
        const legacy = typeof payload.text === 'string' ? sha(JSON.stringify([phone, payload.text])) : '';
        if (stored.digest !== digest && stored.digest !== legacy) throw fault('IDEMPOTENCY_CONFLICT', 'Esta referência já foi usada em outra mensagem.', 409);
        if (stored.status === 'accepted') { replay = { messageId: stored.messageId, accepted: true }; return previous; }
        throw fault('SEND_UNCERTAIN', 'Confira a conversa antes de repetir este envio.', 409, true);
      }
      return seal(id, { status: 'sending', digest, messageId: '', createdAt: timestamp() });
    }, guard());
    if (replay) return replay;
    if (current !== socket || !desired || state.status !== 'connected') throw fault('SEND_UNCERTAIN', 'Confira a conversa antes de repetir este envio.', 409, true);
    try {
      await durable(); const result = await current.sendMessage(phone + '@s.whatsapp.net', payload); await durable();
      const messageId = result?.key?.id;
      if (typeof messageId !== 'string' || !/^[A-Za-z0-9_-]{1,200}$/.test(messageId)) throw Error('unconfirmed');
      await writeSealed(id, { status: 'accepted', digest, messageId, createdAt: timestamp() });
      return { messageId, accepted: true };
    } catch { throw fault('SEND_UNCERTAIN', 'O envio precisa de conferência na conversa antes de repetir.', 503, true); }
  }
  const validText = (value, max, empty = false) => typeof value === 'string' && (empty || value.trim()) && value.length <= max && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value);
  return {
    status: () => ({ ...state,...(lastClosure?{lastClosure:{...lastClosure}}:{}),serverNow:timestamp(),diagnostics:{...diagnostics,connectedAt:readyAt?timestamp(readyAt):null,transportOpen:typeof socket?.ws?.isOpen==='boolean'?socket.ws.isOpen:null,eventBuffering:typeof socket?.ev?.isBuffering==='function'?socket.ev.isBuffering():null,authPendingWrites:authJobs,authPendingAgeMs:authJobs?Math.max(0,now()-authSince):0} }),
    async typing({phone,active}){
      if(typeof active!=='boolean')throw fault('INVALID_MESSAGE','Estado de digitação inválido.',422);
      permitted();const number=normalizeRecipient(phone),current=socket;
      if(!/^\d{8,15}$/.test(number)||!current||state.status!=='connected'||!desired||closing||failure)return;
      await durable();if(current!==socket||!desired)return;
      await current.sendPresenceUpdate?.(active?'composing':'paused',number+'@s.whatsapp.net');
    },
    connect,
    async resume() {
      if (!configured || closed) return { ...state };
      const saved = await repository.getPlatformCommunicationRecord('settings', STATE_ID);
      if(saved?.lastClosure&&typeof saved.lastClosure.at==='string'&&Number.isInteger(saved.lastClosure.code)&&['whatsapp_sdk','panel'].includes(saved.lastClosure.source))lastClosure={at:saved.lastClosure.at,source:saved.lastClosure.source,code:saved.lastClosure.code,terminal:saved.lastClosure.terminal===true,retries:Number(saved.lastClosure.retries)||0};
      if (!saved || !stateRecord(saved).desiredConnection) return { ...state };
      // A QR waiting for a person is not an established session. Deploying or
      // reopening a panel must not start a fresh unrequested pairing loop.
      authGeneration=saved.authGeneration;
      const creds=await readSealed(sha(JSON.stringify(['auth',authGeneration,'creds','primary'])));
      let registered=false;try{registered=pairedAuth(JSON.parse(creds?.json||'null'));}catch{}
      if(!registered)return{...state};
      return connect();
    },
    async disconnect() {
      permitted(); if (closing) throw fault('BUSY', 'Aguarde o encerramento da conexão.', 409);
      closing = true; desired = false; localGeneration++; clearQr();stopPairingTimer(); cancelTimer('heartbeat'); cancelTimer('retry');
      const current = socket; socket = null;
      try { await connectPending; await pending; await saveTail; if (!lease) await acquire(); lastClosure={at:timestamp(),source:'panel',code:0,terminal:false,retries:0};await release({ logout: true,closure:lastClosure }); await current?.logout?.(); }
      finally { endSocket(current, 'Desconectado pelo painel.'); desired = false; closing = false; setState('disconnected'); }
      return { ...state };
    },
    async sendText({ phone: rawPhone, text, idempotencyKey } = {}) {
      if (!validText(text, 12000)) throw fault('INVALID_MESSAGE', 'Confira o texto da mensagem.', 422);
      return sendPayload({ phone: rawPhone, idempotencyKey, payload: { text }, fingerprint: ['text', text] });
    },
    async sendImage({ phone, bytes, caption = '', idempotencyKey } = {}) {
      const png=Buffer.isBuffer(bytes)&&bytes.length>16&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
      if (!Buffer.isBuffer(bytes) || bytes.length < 4 || bytes.length > 5 * 1024 * 1024 || !validText(caption, 1800, true)
        || !png&&(bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9)) throw fault('INVALID_MESSAGE', 'Confira a foto JPEG e sua legenda.', 422);
      const image = Buffer.from(bytes);
      return sendPayload({ phone, idempotencyKey, payload: { image, caption, mimetype: png?'image/png':'image/jpeg' }, fingerprint: ['image', sha(image), caption] });
    },
    async sendLocation({ phone, latitude, longitude, name = '', address = '', idempotencyKey } = {}) {
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || !validText(name, 160, true) || !validText(address, 400, true)) throw fault('INVALID_MESSAGE', 'Confira a localização.', 422);
      const location = { degreesLatitude: latitude, degreesLongitude: longitude, name, address };
      return sendPayload({ phone, idempotencyKey, payload: { location }, fingerprint: ['location', location] });
    },
    async close() {
      if (closed) return; closing = true; desired = false; localGeneration++; clearQr();stopPairingTimer(); cancelTimer('heartbeat'); cancelTimer('retry');
      const current = socket; socket = null;
      try { await connectPending; await pending; await saveTail; await release(); } finally { endSocket(current, 'Encerrando a instância da plataforma.'); closed = true; setState('disconnected'); }
    },
  };
}

import {createHmac,hkdfSync,randomUUID,timingSafeEqual} from 'node:crypto';
import {assertId,failure,requireTenantRole,resolveActor} from './policy.js';
import {ownedTenantLogo,publicTenantLogo} from './tenant-branding-view.js';

const RECORD='agent-test-page',DAY=86400000;
export const DEFAULT_AGENT_TEST_PAGE_URL='https://piritur.com.br/testar/';
const plain=value=>value&&typeof value==='object'&&!Array.isArray(value);
const text=(value,max)=>typeof value==='string'?value.replace(/[\x00-\x1f\x7f]/g,'').trim().slice(0,max):'';
const unavailable=()=>failure('Este link de teste está indisponível ou expirou. Peça um novo link à equipe.','agent_test_unavailable',404);
const invalid=()=>failure('Confira os campos da página de teste.','agent_test_invalid',422);
const fields=(raw,allowed)=>{if(!plain(raw)||Object.keys(raw).some(key=>!allowed.includes(key)))throw invalid();return raw;};
const https=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port?u.href:'';}catch{return '';}};
const photosOf=tenant=>(tenant.businessProfile?.photos||[]).slice(0,12).map(photo=>({url:https(photo.url),caption:text(photo.caption,240)})).filter(photo=>photo.url);
function keyOf(value){const key=Buffer.isBuffer(value)?value:typeof value==='string'&&/^[a-f0-9]{64}$/i.test(value)?Buffer.from(value,'hex'):typeof value==='string'&&/^[A-Za-z0-9+/]+={0,2}$/.test(value)?Buffer.from(value,'base64'):null;return key?.length===32?Buffer.from(hkdfSync('sha256',key,Buffer.from('piria-shared-agent-tests-v1'),Buffer.from('page-capability'),32)):null;}
function pageBase(value){const u=new URL(value);if(u.username||u.password||u.search||u.hash||u.protocol!=='https:'&&!(['localhost','127.0.0.1'].includes(u.hostname)&&u.protocol==='http:'))throw Error('Página pública de teste inválida.');u.pathname=u.pathname.replace(/\/$/,'')+'/';return u;}

/** A revocable capability grants only the owning agent preview and read-only
 * quotes. It never creates a panel login or exposes a briefing/credential. */
export function createAgentTestPages({repository,workspace,ai,pms,signingKey,publicPageUrl=DEFAULT_AGENT_TEST_PAGE_URL,now=Date.now}={}){
 const key=keyOf(signingKey),base=pageBase(publicPageUrl),configured=Boolean(key&&workspace?.preview&&workspace?.bookingQuote&&ai?.status?.().configured);
 const requireReady=()=>{if(!configured)throw failure('As páginas de teste ainda não estão configuradas.','agent_test_not_configured',503);};
 const access=async(actor,tid)=>{
  const user=await resolveActor(repository,actor),tenant=await repository.getTenant(assertId(tid));requireTenantRole(user,tenant,['admin']);
  if(tenant.status!=='active'||tenant.modules?.ia!==true)throw failure('Ative a assistente deste cliente antes de compartilhar o teste.','agent_test_module_disabled',403);
  return{user,tenant};
 };
 const tokenFor=row=>{const payload=Buffer.from(JSON.stringify({t:row.tenantId,v:row.version})).toString('base64url');return payload+'.'+createHmac('sha256',key).update(payload).digest('base64url');};
 const active=row=>row?.status==='active'&&Number.isFinite(Date.parse(row.expiresAt))&&Date.parse(row.expiresAt)>now();
 const view=row=>{if(!row)return{version:'',status:'not_created',url:'',expiresAt:null};const status=active(row)?'active':row.status==='revoked'?'revoked':'expired';return{version:row.version,status,url:status==='active'?new URL('#'+tokenFor(row),base).href:'',createdAt:row.createdAt,expiresAt:row.expiresAt};};
 const resolve=async token=>{
  requireReady();if(typeof token!=='string'||token.length>512||!/^[A-Za-z0-9_-]{10,300}\.[A-Za-z0-9_-]{43}$/.test(token))throw unavailable();
  const [payload,signature]=token.split('.'),expected=createHmac('sha256',key).update(payload).digest(),decoded=Buffer.from(signature,'base64url');
  if(decoded.toString('base64url')!==signature||!timingSafeEqual(decoded,expected))throw unavailable();
  let claims;try{claims=JSON.parse(Buffer.from(payload,'base64url').toString('utf8'));}catch{throw unavailable();}
  if(!plain(claims)||Object.keys(claims).length!==2||!['t','v'].every(k=>typeof claims[k]==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(claims[k])))throw unavailable();
  const row=await repository.getTenantWorkspaceRecord(claims.t,'settings',RECORD);
  if(!row||row.tenantId!==claims.t||row.id!==RECORD||row.version!==claims.v||!active(row))throw unavailable();
  let identity;try{identity=await access(row.createdBy,claims.t);}catch{throw unavailable();}
  return{...identity,row};
 };
 const guardSame=async(token,before)=>{const after=await resolve(token);if(after.row.version!==before.row.version)throw unavailable();return after;};
 return{
  configured,
  async get(actor,tid){await access(actor,tid);return{configured,link:configured?view(await repository.getTenantWorkspaceRecord(tid,'settings',RECORD)):{version:'',status:'not_configured',url:'',expiresAt:null}};},
  async create(actor,tid,raw){
   requireReady();const {user}=await access(actor,tid);fields(raw,['expectedVersion','expiresInDays']);
   if(typeof raw.expectedVersion!=='string'||![1,7,15,30].includes(raw.expiresInDays))throw invalid();
   const timestamp=new Date(now()).toISOString(),version=randomUUID();
   const row=await repository.updateTenantWorkspaceRecord(tid,'settings',RECORD,previous=>{
    if((previous?.version||'')!==raw.expectedVersion)throw failure('O link mudou. Atualize a página antes de gerar outro.','agent_test_version_conflict',409);
    return{id:RECORD,tenantId:tid,version,status:'active',createdBy:user.uid,createdAt:timestamp,expiresAt:new Date(now()+raw.expiresInDays*DAY).toISOString()};
   },{actorUid:user.uid,module:'ia',roles:['admin']});
   await repository.appendAudit?.({actorUid:user.uid,tenantId:tid,action:'agent_test.created',at:timestamp,expiresAt:row.expiresAt});
   return{configured:true,link:view(row)};
  },
  async revoke(actor,tid,raw){
   const {user}=await access(actor,tid);fields(raw,['confirm','expectedVersion']);if(raw.confirm!==true||typeof raw.expectedVersion!=='string')throw invalid();
   const row=await repository.updateTenantWorkspaceRecord(tid,'settings',RECORD,previous=>{
    if(!previous||previous.version!==raw.expectedVersion)throw failure('O link mudou. Atualize a página.','agent_test_version_conflict',409);
    return{...previous,status:'revoked',revokedAt:new Date(now()).toISOString(),revokedBy:user.uid};
   },{actorUid:user.uid,module:'ia',roles:['admin']});return{configured,link:view(row)};
  },
  async describe(token){
   const {tenant,row}=await resolve(token),logo=ownedTenantLogo(tenant)?publicTenantLogo(tenant):null;
   const readiness=pms?.readiness?await pms.readiness(tenant.id):{available:false};await guardSame(token,{row});
   return{name:text(tenant.businessProfile?.businessName||tenant.name,160),mode:tenant.mode,logo:logo?{url:logo.url,displayTone:logo.displayTone}:null,photos:photosOf(tenant),bookingAvailable:tenant.modules?.reservas===true&&readiness.available===true,expiresAt:row.expiresAt};
  },
  async message(token,raw){
   const before=await resolve(token);fields(raw,['message','history','requestId']);
   const result=await workspace.preview(before.user.uid,before.tenant.id,raw),after=await guardSame(token,before),photos=photosOf(after.tenant);
   let selected=photos.filter(photo=>result.reply.includes(photo.url)).slice(0,4);
   if(!selected.length&&/\bfotos?\b|\bimagens?\b/i.test(raw.message))selected=photos.slice(0,3);
   return{reply:result.reply,requestId:result.requestId,...(result.booking?{booking:result.booking}:{}),...(selected.length?{photos:selected}:{})};
  },
  async quote(token,stay){const before=await resolve(token),result=await workspace.bookingQuote(before.user.uid,before.tenant.id,stay);await guardSame(token,before);return result;},
 };
}

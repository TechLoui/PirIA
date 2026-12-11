import {createHash} from 'node:crypto';
const fail=(code,status=400)=>Object.assign(Error(code),{code,status});
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
const defaults={responseDelayMs:600,typingEnabled:true,typingMinMs:900,typingMaxMs:3500,typingMsPerChar:18,useEmojis:true,responseLength:'concise',tone:'',knowledgeNotes:'',greeting:'Oi! Sou a Piria, assistente virtual da Serra do Juá.',whatsappDailyLimit:20};
export function checkedSerraBehavior(raw={}){
  if(!plain(raw)||Object.keys(raw).some(k=>!Object.hasOwn(defaults,k)))throw fail('PIRIA_CONTEXT_INVALID');
  const b={...defaults,...raw};
  for(const [k,max] of [['responseDelayMs',15000],['typingMinMs',10000],['typingMaxMs',15000],['typingMsPerChar',100]])if(!Number.isSafeInteger(b[k])||b[k]<0||b[k]>max)throw fail('PIRIA_CONTEXT_INVALID');
  if(b.typingMinMs>b.typingMaxMs||typeof b.typingEnabled!=='boolean'||typeof b.useEmojis!=='boolean'||!['concise','balanced','detailed'].includes(b.responseLength)||!Number.isSafeInteger(b.whatsappDailyLimit)||b.whatsappDailyLimit<1||b.whatsappDailyLimit>100)throw fail('PIRIA_CONTEXT_INVALID');
  for(const[k,max]of [['tone',1200],['knowledgeNotes',6000],['greeting',600]])if(typeof b[k]!=='string'||b[k].length>max)throw fail('PIRIA_CONTEXT_INVALID');
  return b;
}
export const serraTypingMs=(text,b)=>b?.typingEnabled?Math.min(b.typingMaxMs,Math.max(b.typingMinMs,[...text].length*b.typingMsPerChar)):0;
export function createSerraChannel({repository,whatsapp,env=process.env,now=Date.now}={}){
  const tid=env.PIRIA_SERRA_ASSISTANT_TENANT_ID,bid=env.PIRIA_SERRA_ASSISTANT_BUSINESS_ID;
  async function tenant(){
    if(!tid||!bid)throw fail('PIRIA_CHANNEL_NOT_CONFIGURED',503);
    const [t,b]=await Promise.all([repository.getTenant(tid),repository.getBusiness(bid)]);
    if(t?.status!=='active'||t.modules?.ia!==true||b?.tenantId!==tid||b.publicationStatus!=='published'||b.category!=='hospedagem'||!/serra do jua/.test(String(b.name||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()))throw fail('PIRIA_CHANNEL_FORBIDDEN',403);
    return t;
  }
  const envelope=value=>({provider:'piria',businessId:bid,exclusive:true,...value});
  async function status(){
    const t=await tenant(),s=await repository.getTenantWorkspaceRecord(tid,'settings','main');
    const connection=t.modules?.whatsapp===true&&whatsapp?await whatsapp.status(tid):{status:'not_configured',configured:false,qrDataUrl:null,phoneMasked:''};
    return envelope({connection,agent:{enabled:s?.ai?.enabled===true,dailyLimit:s?.ai?.dailyLimit||20},context:s?.serraBridge?{revision:s.serraBridge.revision,updatedAt:s.serraBridge.updatedAt,digest:s.serraBridge.digest}:null});
  }
  async function connect(disconnect=false){const t=await tenant();if(t.modules?.whatsapp!==true||!whatsapp)throw fail('PIRIA_CHANNEL_NOT_CONFIGURED',503);await whatsapp[disconnect?'disconnect':'connect'](tid);return status();}
  async function sync(raw){
    await tenant();
    if(!plain(raw)||Object.keys(raw).some(k=>!['knowledge','behavior','revisions','whatsappEnabled'].includes(k))||!plain(raw.knowledge)||Object.keys(raw.knowledge).some(k=>!['pousada','duvidas','categoriasApresentadas','parcelamento'].includes(k))||!plain(raw.knowledge.pousada)||!Array.isArray(raw.knowledge.duvidas)||!Array.isArray(raw.knowledge.categoriasApresentadas)||!plain(raw.knowledge.parcelamento)||JSON.stringify(raw.knowledge).length>60000||!plain(raw.revisions)||Object.values(raw.revisions).some(n=>!Number.isSafeInteger(n)||n<0)||Object.keys(raw.revisions).some(k=>!['settings','faq','rooms','billing','behavior'].includes(k))||Object.keys(raw.revisions).length!==5||('whatsappEnabled'in raw&&typeof raw.whatsappEnabled!=='boolean'))throw fail('PIRIA_CONTEXT_INVALID');
    const behavior=checkedSerraBehavior(raw.behavior),digest=createHash('sha256').update(JSON.stringify({knowledge:raw.knowledge,behavior,revisions:raw.revisions})).digest('hex');
    if(raw.whatsappEnabled===true&&(await status()).connection.status!=='connected')throw fail('PIRIA_WHATSAPP_NOT_CONNECTED',409);
    await repository.updateTenantWorkspaceRecord(tid,'settings','main',(previous,{tenant:t})=>{
      if(t.modules?.ia!==true)throw fail('PIRIA_CHANNEL_FORBIDDEN',403);
      if(Object.entries(raw.revisions).some(([k,n])=>n<(previous?.serraBridge?.revisions?.[k]||0)))throw fail('PIRIA_CONTEXT_STALE',409);
      const bridge=previous?.serraBridge,at=new Date(now()).toISOString();
      return{...previous,id:'main',tenantId:tid,ai:{enabled:false,languages:['pt-BR','en','es'],handoffText:'A equipe continuará o atendimento por aqui.',...previous?.ai,dailyLimit:behavior.whatsappDailyLimit,...('whatsappEnabled'in raw?{enabled:raw.whatsappEnabled}:{})},serraBridge:{knowledge:raw.knowledge,behavior,revisions:raw.revisions,digest,revision:bridge?.digest===digest?(bridge.revision||1):(bridge?.revision||0)+1,updatedAt:bridge?.digest===digest?bridge.updatedAt:at},updatedAt:at,updatedBy:'serra-site-bridge'};
    },{internal:true});
    return status();
  }
  async function notify(raw){await tenant();if(!plain(raw)||Object.keys(raw).some(k=>!['conversationId','noticeId','reply'].includes(k))||!whatsapp?.bookingNotice)throw fail('PIRIA_INPUT_INVALID');await whatsapp.bookingNotice(tid,raw);return envelope({received:true});}
  return{status,connect,sync,notify};
}

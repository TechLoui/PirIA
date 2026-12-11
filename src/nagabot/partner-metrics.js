import {createHash} from 'node:crypto';
import {failure} from './policy.js';
export const PARTNER_METRIC_TYPES=Object.freeze(['profile_view','website_click','instagram_click','whatsapp_click','map_click','checkout_click','recommendation','quote']);
export const partnerLocalDay=at=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(at));
export const moveDay=(day,n)=>new Date(Date.parse(day+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
export function partnerDays(from,to){
 if(![from,to].every(d=>typeof d==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d)||to<from||(Date.parse(to)-Date.parse(from))/86400000>89)throw failure('Escolha um período de até 90 dias.','PARTNER_METRICS_INVALID');
 const days=[];for(let d=from;d<=to;d=moveDay(d,1))days.push(d);return days;
}
const digest=s=>createHash('sha256').update(s).digest('hex');
const tenantOf=businessId=>{if(typeof businessId!=='string'||!/^tenant-[A-Za-z0-9_-]{1,110}$/.test(businessId))throw failure('Empresa inválida.','PARTNER_METRICS_INVALID');return businessId.slice(7);};
export function createPartnerMetricsService({repository,now=Date.now}){
 async function record(businessId,type,receipt){const tenantId=tenantOf(businessId),day=partnerLocalDay(now());return repository.recordPartnerMetric({tenantId,businessId,type,day,eventHash:digest([day,businessId,type,receipt].join('|'))});}
 return{
  async recordPublic(raw){
   if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!['businessId','type','visit'].includes(k))||!PARTNER_METRIC_TYPES.slice(0,6).includes(raw.type)||typeof raw.visit!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(raw.visit))throw failure('Interação inválida.','PARTNER_METRICS_INVALID');
   return record(raw.businessId,raw.type,'web:'+raw.visit);
  },
  async recordServer({businessId,type,requestId}){if(!['recommendation','quote'].includes(type)||typeof requestId!=='string'||!requestId||requestId.length>200)throw failure('Interação inválida.','PARTNER_METRICS_INVALID');return record(businessId,type,'server:'+requestId);},
  async summary(tenantId,{from,to}){const days=partnerDays(from,to),rows=await repository.readPartnerMetrics(tenantId,days),counts=Object.fromEntries(PARTNER_METRIC_TYPES.map(k=>[k,0]));for(const row of rows){if(row.tenantId!==tenantId||!days.includes(row.day))throw Error('PARTNER_METRICS_SCOPE');for(const key of PARTNER_METRIC_TYPES){const n=row.counts?.[key]||0;if(!Number.isSafeInteger(n)||n<0)throw Error('PARTNER_METRICS_INVALID');counts[key]+=n;}}return{from,to,counts,recordedDays:rows.length,measurement:'Interações registradas; um evento de cada tipo por sessão e dia no site. Cliques não comprovam vendas.'};},
 };
}

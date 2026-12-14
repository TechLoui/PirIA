import {partnerLocalDay} from './partner-metrics.js';
export function normalizeOpeningStatus(raw){
 if(raw===undefined)return undefined;
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!['day','status','details','confirmedAt'].includes(k))||!/^20\d{2}-\d{2}-\d{2}$/.test(raw.day)||!Number.isFinite(Date.parse(raw.day))||new Date(raw.day).toISOString().slice(0,10)!==raw.day||!['normal','closed','changed'].includes(raw.status)||typeof raw.details!=='string'||raw.details.length>300||/[\x00-\x1f\x7f]/.test(raw.details)||typeof raw.confirmedAt!=='string'||!Number.isFinite(Date.parse(raw.confirmedAt))||new Date(raw.confirmedAt).toISOString()!==raw.confirmedAt||partnerLocalDay(Date.parse(raw.confirmedAt))!==raw.day)throw Object.assign(Error('Confira a confirmação de funcionamento.'),{code:'OPENING_STATUS_INVALID',status:422});
 return{day:raw.day,status:raw.status,details:raw.details.trim(),confirmedAt:raw.confirmedAt};
}
export function visibleOpeningStatus(raw,timestamp=Date.now()){
 try{const value=normalizeOpeningStatus(raw);return value&&value.day===partnerLocalDay(timestamp)&&Date.parse(value.confirmedAt)<=timestamp?value:undefined;}catch{return undefined;}
}
export function normalizeOpeningCheck(raw={enabled:false,time:'09:00',days:[0,1,2,3,4,5,6]}){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!['enabled','time','days'].includes(k))||typeof raw.enabled!=='boolean'||typeof raw.time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(raw.time)||!Array.isArray(raw.days)||!raw.days.length||raw.days.length>7||raw.days.some(d=>!Number.isInteger(d)||d<0||d>6)||new Set(raw.days).size!==raw.days.length)throw Object.assign(Error('Confira os dias e o horário da confirmação de abertura.'),{code:'PARTNER_INPUT_INVALID',status:422});
 return{enabled:raw.enabled,time:raw.time,days:[...raw.days].sort()};
}

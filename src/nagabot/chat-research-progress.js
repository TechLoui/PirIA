import {failure} from './policy.js';
const valid=id=>typeof id==='string'&&/^web_[a-f0-9]{32}$/.test(id);
const phases=new Set(['searching','ready','not_found','unavailable','reused']);
/** Short-lived capability IDs expose only a phase, never the question,
 * conversation, company, identity or source excerpts. No database polling. */
export function createChatResearchProgress({now=Date.now}={}){
 const entries=new Map();
 const prune=()=>{for(const[id,value]of entries)if(now()-value.at>120000)entries.delete(id);while(entries.size>=500)entries.delete(entries.keys().next().value);};
 return {
  update(id,event){if(!valid(id)||!phases.has(event?.phase))return;prune();const previous=entries.get(id),at=now();entries.set(id,{phase:event.phase,startedAt:previous?.startedAt||new Date(at).toISOString(),elapsedMs:Number.isFinite(event.elapsedMs)?Math.max(0,Math.min(60000,Math.round(event.elapsedMs))):0,at});},
  read(id){if(!valid(id))throw failure('Identificador de consulta inválido.','CHAT_PROGRESS_INVALID',422);prune();const value=entries.get(id);return {research:value?{phase:value.phase,startedAt:value.startedAt,elapsedMs:value.elapsedMs}:{phase:'waiting'}};},
 };
}

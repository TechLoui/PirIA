import {setTimeout as wait} from 'node:timers/promises';

const defaults={typingEnabled:true,responseDelayMs:350,typingMinMs:700,typingMaxMs:3200,typingMsPerChar:16};
const bounded=(value,min,max,fallback)=>Number.isFinite(value)?Math.min(max,Math.max(min,value)):fallback;
const sample=random=>{try{return bounded(random(),0,1,.5);}catch{return .5;}};
export function whatsAppPace(raw={}){
 const b={...defaults,...raw};return{typingEnabled:b.typingEnabled!==false,responseDelayMs:bounded(b.responseDelayMs,0,15000,350),typingMinMs:bounded(b.typingMinMs,0,10000,700),typingMaxMs:bounded(b.typingMaxMs,0,15000,3200),typingMsPerChar:bounded(b.typingMsPerChar,0,100,16)};
}
export function typingDuration(text,behavior={},random=Math.random){
 const b=whatsAppPace(behavior);if(!b.typingEnabled)return 0;
 const min=Math.min(b.typingMinMs,b.typingMaxMs),max=Math.max(b.typingMinMs,b.typingMaxMs),length=[...String(text)].length;
 // Jitter inside the configured range, including short and long answers.
 const base=Math.min(max,Math.max(min,length*b.typingMsPerChar)),spread=Math.min((max-min)*.25,Math.max(120,base*.25));
 return Math.round(Math.min(max,Math.max(min,base-spread/2+sample(random)*spread)));
}

/** A turn owns its presence timer. Model/tool time counts toward typing time;
 * failed presence is cosmetic and never suppresses a real answer. */
export function createWhatsAppTyping({typing,allowed=async()=>true,behavior={},now=Date.now,random=Math.random,waitImpl=wait,timers=globalThis}={}){
 const b=whatsAppPace(behavior);let active=true,started=false,paused=false,startedAt=0,timer=null,tail=Promise.resolve(),stopPromise=null;
 const clear=()=>{if(timer)timers.clearTimeout(timer);timer=null;};
 const pause=async()=>{if(started&&!paused){paused=true;try{await typing({active:false});}catch{}}};
 const pulse=()=>{
  const work=tail.then(async()=>{if(!active)return;let permitted=false;try{permitted=await allowed();}catch{}if(!active)return;if(!permitted){active=false;clear();await pause();return;}if(!started){started=true;startedAt=now();}try{await typing({active:true});}catch{/* Presence is best-effort. */}});
  tail=work.catch(()=>{});return tail;
 };
 const schedule=()=>{if(!active)return;timer=timers.setTimeout(()=>{timer=null;void pulse().then(()=>{if(active)schedule();});},6500);timer?.unref?.();};
 return{
  async start(){if(typeof typing!=='function'||!active)return;const pause=Math.round(b.responseDelayMs*(.65+sample(random)*.7));if(pause)await waitImpl(pause);if(!active||!await allowed())return;if(b.typingEnabled){await pulse();if(active)schedule();}},
  async complete(text){if(!active||!started||!b.typingEnabled)return;const remaining=Math.max(0,typingDuration(text,b,random)-Math.max(0,now()-startedAt));if(remaining&&await allowed()&&active)await waitImpl(remaining);},
  stop(){if(stopPromise)return stopPromise;active=false;clear();return stopPromise=(async()=>{await tail;await pause();})();},
 };
}

(() => {
 'use strict';
 const allowed=new Set(['profile_view','website_click','instagram_click','whatsapp_click','map_click','checkout_click']);
 const seen=new Set();let visit;
 try {visit=sessionStorage.getItem('piritur-visit');if(!/^[a-f0-9-]{36}$/i.test(visit||'')){visit=crypto.randomUUID();sessionStorage.setItem('piritur-visit',visit);}} catch {visit=crypto.randomUUID();}
 window.PiriturMetrics={record(businessId,type){
  if(!/^tenant-[A-Za-z0-9_-]{1,110}$/.test(businessId||'')||!allowed.has(type))return;
  const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),key=[day,businessId,type].join('|');if(seen.has(key))return;seen.add(key);
  const body=JSON.stringify({businessId,type,visit});
  void fetch('/piria/api/events.php',{method:'POST',credentials:'same-origin',redirect:'error',keepalive:true,headers:{'Content-Type':'application/json'},body}).catch(()=>{});
 }};
})();

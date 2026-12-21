const fold=value=>String(value||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();
export function dayWorkRouteIntent(raw){
 const text=fold(raw);
 if(/^\/diarias(?:\s|$)/.test(text))return 'menu';
 if(/^(?:meu perfil|ver meu perfil)(?: de diarista)?$/.test(text))return 'profile';
 if(/\b(?:nao quero|nao preciso|cancelar|encerrar)\b/.test(text))return '';
 if(/\b(?:preciso (?:contratar|de)|procuro|busco|estou (?:contratando|procurando)|quero contratar)\s+(?:um[a]?\s+)?(?:garcom|copeir[oa]|cozinheir[oa]|jardineir[oa]|recepcionista|faxineir[oa]|camareir[oa]|diarista)s?\b/.test(text))return 'employer';
 if(/\b(?:vagas?|oportunidades?|trabalho|bico|diarias?)\s+(?:(?:de|como|pra|para|para uma?|pra uma?)\s+)?(?:garcom|garcons|faxina|faxineir[oa]|limpeza|copeir[oa]|cozinheir[oa]|cozinha|jardineir[oa]|jardinagem|manutencao|recepcao|recepcionista|camareir[oa]|diarista)s?\b/.test(text)&&!/\b(?:publicar|oferecer|anunciar|abrir|tenho uma vaga|contratar)\b/.test(text))return 'jobs';
 if(/\b(?:abrir|oferecer|publicar|anunciar|tenho)\s+(?:uma?\s+)?vaga\s+(?:de|pra|para)\s+(?:garcom|faxina|limpeza|copeir[oa]|cozinheir[oa]|cozinha|jardineir[oa]|recepcionista|camareir[oa]|diarista)\b/.test(text))return 'employer';
 if(/\b(?:contratar|encontrar|preciso de|busco|procuro)\s+(?:uma?\s+)?(?:diaristas?|camareiras?|garcon|garcons|ajudantes? de cozinha)\b|\b(?:abrir|publicar|oferecer)\s+(?:uma?\s+)?(?:vaga de\s+)?diarias?\b/.test(text))return 'employer';
 if(/\b(?:sou|trabalho como|quero (?:ser|trabalhar como)|me cadastrar como)\s+(?:uma?\s+)?(?:diarista|camareira|garcom|garcon|jardineiro)\b|\bquero (?:trabalhar|me cadastrar para (?:fazer|trabalhar com) diarias?)\b|\bcadastrar (?:meu )?perfil de diarista\b/.test(text))return 'worker';
 if(/\b(?:vagas?|oportunidades?)\s+(?:em aberto\s+)?(?:de |para )?(?:diarias?|trabalho)\b|\b(?:busco|procuro|quero)\s+(?:uma?\s+)?(?:trabalho|servico)\s+(?:como diarista|de diaria)\b/.test(text))return 'jobs';
 if(/\b(?:procuro|quero|busco|procurando|preciso de|em busca de|atras de|interesse em|tem)\s+(?:(?:um|uma|algum|alguma|conseguir|encontrar|arrumar|de)\s+){0,2}(?:emprego|trabalho|vaga fixa|bico|servico fixo|vagas? de emprego)\b|\b(?:desempregad[oa]|quero fazer diarias|perfil de trabalho|trabalhar de diarista)\b/.test(text))return 'worker';
 return '';
}
export const workPreferences=Object.freeze({daily:'Só diárias',permanent:'Só emprego fixo',both:'Diárias e emprego fixo'});
export function workPreference(raw) {
 const text=fold(raw).replace(/[.,!?]+/g,' ').trim();
 if(/^(?:3|1 e 2|1 2|tanto faz|qualquer um[ao]?)$|\b(?:os dois|as duas|ambos|ambas|qualquer um[ao]?)\b/.test(text))return 'both';
 const daily=/\b(?:diaristas?|diarias?|bicos?|freelas?|avuls[ao]s?)\b/.test(text);
 const fixed=/\b(?:fix[oa]s?|efetiv[oa]s?|permanente|registrad[ao]|clt|carteira assinada|emprego)\b/.test(text);
 if(/\b(?:nao|menos|exceto|sem)\b/.test(text))return '';
 if(daily&&fixed)return 'both';
 if(daily||text==='1')return 'daily';
 return fixed||text==='2'?'permanent':'';
}
export const dayWorkIntent=raw=>!!dayWorkRouteIntent(raw);
const rolePatterns={limpeza:/\b(?:limpeza|faxina|faxineir[oa]|diarista)\b/,camareira:/\b(?:camareir[oa]|arrumacao|arrumar quartos)\b/,cozinha:/\b(?:cozinha|cozinheir[oa]|copeir[oa])\b/,garcom:/\b(?:garcom|garcon|garcons|atendimento|servir mesas)\b/,recepcao:/\b(?:recepcao|recepcionista)\b/,jardinagem:/\b(?:jardinagem|jardineiro)\b/,manutencao:/\bmanutencao\b/,eventos:/\beventos?\b/,gerais:/\bservicos? gerais\b/};
export function workFilters(raw) {
 const roles=parseDayWorkAnswer(raw,'roles')||[], areas=parseDayWorkAnswer(raw,'areas')||[];
 return {...(roles.length===1?{role:roles[0]}:{}),...(areas.length===1?{area:areas[0]}:{})};
}
const dayPatterns=[/\bdom(?:ingo)?s?\b/,/\bseg(?:unda)?s?\b/,/\bter(?:ca)?s?\b/,/\bqua(?:rta)?s?\b/,/\bqui(?:nta)?s?\b/,/\bsex(?:ta)?s?\b/,/\bsab(?:ado)?s?\b/];
/** Only explicit vocabulary. Ambiguous or negative answers ask for clarification. */
export function parseDayWorkAnswer(raw,kind){
 const text=fold(raw).replace(/-feira\b/g,'');if(/\b(?:nao|exceto|menos)\b/.test(text))return null;
 let result=[];
 if(kind==='roles')result=Object.entries(rolePatterns).filter(([,regex])=>regex.test(text)).map(([key])=>key);
 if(kind==='weekdays'){
  if(/\b(?:todos os dias|qualquer dia|semana toda)\b|^todos$/.test(text))return [0,1,2,3,4,5,6];
  if(/\b(?:dias uteis|segunda (?:a|ate) sexta)\b/.test(text))return [1,2,3,4,5];
  if(/\b(?:fim de semana|finais de semana|fds)\b/.test(text))return [0,6];
  result=dayPatterns.map((regex,i)=>regex.test(text)?i:null).filter(i=>i!==null);
  const range=text.match(/(domingo|segunda|terca|quarta|quinta|sexta|sabado)\s+(?:a|ate)\s+(domingo|segunda|terca|quarta|quinta|sexta|sabado)/);
  if(range){const names=['domingo','segunda','terca','quarta','quinta','sexta','sabado'],start=names.indexOf(range[1]),end=names.indexOf(range[2]);result=[];for(let i=start;;i=(i+1)%7){result.push(i);if(i===end)break;}}
 }
 if(kind==='shifts'){
  if(/\b(?:todos|qualquer|tanto faz)\b/.test(text))return ['manha','tarde','noite','integral'];
  result=Object.entries({manha:/\bmanha\b/,tarde:/\btarde\b/,noite:/\b(?:noite|noturno)\b/,integral:/\b(?:integral|dia (?:todo|inteiro))\b/}).filter(([,regex])=>regex.test(text)).map(([key])=>key);
 }
 if(kind==='areas'){
  if(/\b(?:todas|qualquer regiao|qualquer lugar)\b/.test(text))return ['centro','urbana','rural'];
  if(/\b(?:toda a cidade|cidade toda)\b/.test(text))return ['centro','urbana'];
  result=Object.entries({centro:/\b(?:centro|centro historico)\b/,urbana:/\b(?:bairros?|urbana|cidade)\b/,rural:/\b(?:rural|fazendas?|chacaras?)\b/}).filter(([,regex])=>regex.test(text)).map(([key])=>key);
 }
 return result.length?result:null;
}

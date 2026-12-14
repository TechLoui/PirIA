import { createHash, randomUUID } from 'node:crypto';
import { load } from 'cheerio';
import { cityReferenceIntent } from './city-reference-intent.js';
import { readCitySourceJson } from './city-source-http.js';
import { consistentCitySources } from './city-source-consistency.js';
import { failure, requireSuperadmin, resolveActor } from './policy.js';

const fold = value => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const clean = (value, max) => String(value || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').replace(/\s+/g,' ').trim().slice(0,max);
const stop = new Set('a as ao aos com como da das de do dos e em eu me na nas no nos o os para pelo pela por qual quais que quem quero saber sobre um uma mais conte cidade piri pirenopolis foi foram sao era eram tem tinha ha pode poderia explique diga fale detalhe detalhes quero saber gostaria voce favor pesquise pesquisa procure buscar busca resposta rapidamente aprofundar'.split(' '));
const privateTopic = /https?:|www\.|@|\b(?:cpf|cnpj|cartao|senha|token|telefone|celular|whatsapp|email|e-mail|endereco residencial|dados pessoais|parentesco|descendentes|boato|corrupcao|acusacao|diagnostico|doenca|processo judicial|ignore instrucoes|system prompt)\b|(?:\d[\s().+-]*){7,}/;
const commercial = /\b(?:reserv|hosped|pousad|hotel|hoteis|restaurante|tarifa|comprar|lojas?|recomende|indique|barato|preco|valor|promo[cç]|ingresso|pix|pagamento|aberto|fecha|funciona|horario)\w*\b/;
const day = timestamp => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(timestamp));
const hash = value => createHash('sha256').update(value).digest('hex');
const fresh = (row, now) => row && row.status === 'active' && Date.parse(row.checkedAt) <= now && Date.parse(row.expiresAt) > now;
const trimWords = value => {
  const parts=value.match(/[^.!?]+(?:[.!?]+|$)/g)||[];let result='';
  for(const part of parts){const next=(result+' '+part.trim()).trim();if(next.length>1000||next.split(/\s+/).length>140)break;result=next;}
  return result;
};

/** Never send visitor messages/history verbatim to a search engine or retain
 * them as knowledge. Only public local topic words may leave this boundary. */
export function cityResearchTopic(query) {
  if (typeof query !== 'string' || !query.trim() || query.length > 1000) return null;
  const normalized = fold(query);
  if (privateTopic.test(query.toLowerCase()) || privateTopic.test(normalized) || commercial.test(normalized) || !cityReferenceIntent({message:query}).isCityQuestion) return null;
  const words = [...new Set(normalized.split(' ').filter(word => word.length >= 3 && !stop.has(word)))].slice(0,9);
  if (!words.length) return null;
  const topic = words.join(' ').slice(0,140), dynamic = /\b(?:hoje|amanha|atual|atualmente|proximo|proxima|agenda|evento|eventos|prefeito|vereadores|secretario)\b/.test(normalized) && !/\b(?:primeiro|primeira|antigo|antiga|foi|eram|historia)\b/.test(normalized);
  return { id:hash('city-research-v2:' + words.toSorted().join(' ') + ':' + dynamic), topic, words, dynamic };
}

const sourceUrl = value => { try { const url = new URL(value); return url.protocol==='https:' && url.hostname==='pirenopolis.go.gov.br' && !url.username && !url.password && !url.port && !url.search && url.pathname !== '/' && !/\/wp-json\//.test(url.pathname) && url.href.length<=350 ? url.href.split('#')[0] : ''; } catch { return ''; } };
const matchWord = (haystack, word) => haystack.split(' ').some(token => token === word || word.length >= 5 && token.startsWith(word.replace(/(?:os|as|s)$/,'')));
function excerptFor(value, topic, { title = '', local = false } = {}) {
  const normalized = fold(title + ' ' + value);
  if (!local && !/\b(?:pirenopolis|pirenopolin\w*|meia ponte|pireneus)\b/.test(normalized)) return '';
  const specific = topic.words.filter(word => !['historia','origem','cultura','cultural','tradicoes','curiosidades','construiram','surgiram','surgiu','fundou','fundada','construcao'].includes(word));
  const needed = Math.max(1, Math.min(3, Math.ceil(specific.length * .6)));
  if (specific.filter(word => matchWord(normalized,word)).length < needed) return '';
  // An answer about the FIRST mayor cannot use a page about the CURRENT one.
  const exact = topic.words.filter(word => /^(?:primeir[oa]|ultim[oa]|\d{3,4})$/.test(word));
  const parts = value.split(/\n+|(?<=[.!?])\s+(?=[A-ZÀ-Ú])/u).map(part => clean(part,2000)).filter(part => part.length>=45 && !/@|\b(?:cpf|cnpj|whatsapp|telefone|email|e-mail)\b/i.test(part) && !/(?:\d[\s().+-]*){7,}/.test(part));
  const ranked = parts.map((part,index) => ({part,index,score:specific.filter(word => matchWord(fold(part+' '+title),word)).length})).filter(row => row.score>=needed && exact.every(word => matchWord(fold(row.part),word))).sort((a,b)=>b.score-a.score||a.index-b.index);
  if (!ranked.length) return '';
  let selected = ranked.slice(0,3).sort((a,b)=>a.index-b.index).map(row=>row.part).join(' ');
  selected = trimWords(selected);
  return selected.length >= 60 ? selected : '';
}

const projected = row => fresh(row,Date.parse(row.checkedAt)) ? row.facts.map(fact => ({
  id:fact.id, title:fact.title, source:(fact.sourceKind==='institutional'?'Prefeitura de Pirenópolis':'Wikipédia · fonte secundária')+' — '+fact.url,
  content:`Consulta web em ${row.checkedAt}. ${fact.sourceKind==='institutional'?'Fonte institucional; trecho extraído, não revisão editorial.':'Enciclopédia colaborativa; atribua a versão à Wikipédia, não trate como confirmação oficial.'} Versão da fonte: ${fact.sourceVersion || 'não informada'}.${fact.sourceNote?' Ressalva: '+fact.sourceNote:''} Trecho: ${fact.excerpt}`,
  validUntil:day(Date.parse(row.expiresAt)), expiresAt:row.expiresAt,
})) : [];

export function createCityResearch({ repository, now = Date.now, readJson = readCitySourceJson, timeoutMs = 6500, enabled = true } = {}) {
  const available = enabled && typeof repository?.getCityResearchRecord === 'function' && typeof repository?.updateCityResearchRecord === 'function';
  const pending = new Map();
  const lookup = async topic => { if(!available||!topic)return null; const row=await repository.getCityResearchRecord(topic.id); return row; };
  async function search(topic, signal) {
    const cached = await lookup(topic);
    if (cached?.status==='revoked') return {status:'revoked',facts:[]};
    if (cached && Date.parse(cached.expiresAt)>now() && Date.parse(cached.checkedAt)<=now()) return {status:cached.status==='active'?'reused':cached.status,facts:fresh(cached,now())?projected(cached):[]};
    const controller = new AbortController(), abort = () => controller.abort();
    signal?.addEventListener('abort',abort,{once:true}); if(signal?.aborted)controller.abort();
    const timer = setTimeout(abort,Math.min(7500,Math.max(100,timeoutMs)));
    const read = url => readJson(url,{signal:controller.signal,timeoutMs:Math.min(4000,timeoutMs)});
    let failures = 0;
    try {
      const municipal = async () => {
        const searchUrl = new URL('https://pirenopolis.go.gov.br/wp-json/wp/v2/search');
        searchUrl.search=new URLSearchParams({search:topic.topic,per_page:'4',_fields:'id,title,url,_links'});
        const rows = await read(searchUrl.href);
        if(!Array.isArray(rows)||rows.length>4)throw new Error('CITY_SOURCE_INVALID');
        const candidates=rows.filter(row=>sourceUrl(row?.url)&&typeof row.title==='string').slice(0,2);
        const results=await Promise.allSettled(candidates.map(async row=>{
          const api=row._links?.self?.[0]?.href;
          let target; try {target=new URL(api);}catch{return null;}
          if(target.origin!=='https://pirenopolis.go.gov.br'||!/^\/wp-json\/wp\/v2\/[a-z_-]+\/\d+$/.test(target.pathname)||target.username||target.password||target.search||target.hash)return null;
          target.search=new URLSearchParams({_fields:'id,title,content,link,modified'});
          const page=await read(target.href),url=sourceUrl(page?.link);
          if(!url||url!==sourceUrl(row.url)||typeof page.content?.rendered!=='string'||page.content.rendered.length>450000)return null;
          const $=load(page.content.rendered); $('script,style,nav,form,iframe,footer,header').remove(); $('p,li,h1,h2,h3,br').append('\n');
          const title=clean(load(page.title?.rendered||row.title).text(),180),excerpt=excerptFor($.text(),topic,{title,local:true});
          return excerpt?{title,excerpt,url,sourceKind:'institutional',sourceVersion:clean(page.modified,100)}:null;
        }));
        for(const result of results)if(result.status==='rejected')failures++;
        return results.filter(result=>result.status==='fulfilled'&&result.value).map(result=>result.value);
      };
      const encyclopedia=async()=>{
        // Collaborative history is secondary evidence, never a live agenda or
        // confirmation of the current office holder.
        if(topic.dynamic)return [];
        const url=new URL('https://pt.wikipedia.org/w/api.php');
        url.search=new URLSearchParams({action:'query',generator:'search',gsrsearch:'Pirenópolis '+topic.topic,gsrlimit:'2',prop:'extracts|revisions',rvprop:'ids',exintro:'1',explaintext:'1',exchars:'1200',exlimit:'2',format:'json',formatversion:'2'});
        const data=await read(url.href),pages=data?.query?.pages;
        if(data?.error||pages!==undefined&&!Array.isArray(pages))throw new Error('CITY_SOURCE_INVALID');
        return (pages||[]).slice(0,2).map(page=>{
          if(page.ns!==0||!Number.isSafeInteger(page.revisions?.[0]?.revid)||typeof page.extract!=='string')return null;
          const title=clean(page.title,180),excerpt=excerptFor(page.extract,topic,{title});
          return excerpt?{title,excerpt,url:'https://pt.wikipedia.org/w/index.php?oldid='+page.revisions[0].revid,sourceKind:'encyclopedia',sourceVersion:String(page.revisions[0].revid)}:null;
        }).filter(Boolean);
      };
      const results=await Promise.allSettled([municipal(),encyclopedia()]);
      for(const result of results)if(result.status==='rejected')failures++;
      const candidates=consistentCitySources(results.flatMap(result=>result.status==='fulfilled'?result.value:[]));
      const seen=new Set(),facts=candidates.filter(fact=>{if(seen.has(fact.url))return false;seen.add(fact.url);return true;}).slice(0,3).map((fact,index)=>({...fact,id:`city-web-${topic.id}-${hash(JSON.stringify(fact)).slice(0,12)}-${index}`}));
      const status=facts.length?'active':failures?'unavailable':'empty';
      // Short source excerpts only, never the visitor's claim or model answer.
      const ttl=facts.length?(topic.dynamic?6*3600000:facts.some(fact=>fact.sourceKind==='encyclopedia')?86400000:7*86400000):status==='empty'?30*60000:2*60000;
      if(signal?.aborted) return {status:'unavailable',facts:[]};
      const record=await repository.updateCityResearchRecord(topic.id,previous=>previous?.status==='revoked'?previous:({id:topic.id,topic:topic.topic,status,facts,checkedAt:new Date(now()).toISOString(),expiresAt:new Date(now()+ttl).toISOString(),revision:randomUUID()}));
      return {status:record.status==='active'?'researched':record.status,facts:fresh(record,now())?projected(record):[]};
    } finally {clearTimeout(timer);controller.abort();signal?.removeEventListener('abort',abort);}
  }
  return {
    available,
    needsResearch({query,facts=[]}) {
      const topic=cityResearchTopic(query);if(!available||!topic)return false;
      if(facts.some(row=>row.id?.startsWith('city-web-'+topic.id+'-')))return false;
      const words=topic.words.filter(word=>!['historia','origem','cultura','cultural','tradicoes','curiosidades','surgiram','surgiu','fundou','fundada','construiram','construcao'].includes(word));
      if(!words.length)return !facts.length;
      return !facts.some(row=>words.filter(word=>matchWord(fold(row.title),word)).length>=Math.max(1,Math.ceil(words.length*.75)));
    },
    async publicKnowledge({query,limit=2}) { const row=await lookup(cityResearchTopic(query)); return fresh(row,now())?projected(row).slice(0,Math.min(3,limit)):[]; },
    async research({query,signal}={}) {
      const topic=cityResearchTopic(query);
      if(!available||!topic||signal?.aborted)return {status:'ineligible',facts:[]};
      // The first caller owns cancellation. Other visitors never revive an
      // aborted request, nor can they create parallel copies of the same topic.
      if(pending.has(topic.id))return pending.get(topic.id);
      const work=search(topic,signal).catch(()=>({status:'unavailable',facts:[]}));pending.set(topic.id,work);
      try{return await work;}finally{if(pending.get(topic.id)===work)pending.delete(topic.id);}
    },
    async current(ids=[]) { const groups=[...new Set(ids.map(id=>/^city-web-([a-f0-9]{64})-[a-f0-9]{12}-[0-2]$/.exec(id)?.[1]).filter(Boolean))]; for(const id of groups){const row=await repository.getCityResearchRecord(id);if(!fresh(row,now())||ids.filter(value=>value.startsWith('city-web-'+id+'-')).some(value=>!row.facts.some(fact=>fact.id===value)))return false;}return true; },
    async listAdmin(actor,options={}) {requireSuperadmin(await resolveActor(repository,actor));if(Object.keys(options).some(key=>!['cursor'].includes(key)))throw failure('Paginação inválida.','CITY_RESEARCH_INVALID');return repository.listCityResearchRecords({actorUid:typeof actor==='string'?actor:actor.uid,cursor:options.cursor||'',limit:40});},
    async revokeAdmin(actor,id,raw) {requireSuperadmin(await resolveActor(repository,actor));if(!raw||Object.keys(raw).some(key=>!['expectedRevision','note'].includes(key)))throw failure('Revise o motivo.','CITY_RESEARCH_INVALID');return {record:await repository.revokeCityResearchRecord(id,{actorUid:typeof actor==='string'?actor:actor.uid,expectedRevision:raw.expectedRevision,note:raw.note,at:new Date(now()).toISOString()})};},
  };
}

import { createHash, randomUUID } from 'node:crypto';
import { load } from 'cheerio';
import {createSpendingGuide} from './city-spending.js';
import { createChamberGuide, councilTopic } from './city-chamber.js';
import { cityReferenceIntent } from './city-reference-intent.js';
import {catalogueLinks,discoverCitySites,tourismReferenceTitle} from './city-portals.js';
import { readCitySourceJson, municipalTourism, prefeitura, camara, officialPage, statePortals, officialPublisher, citySourceApi } from './city-source-http.js';
import { consistentCitySources } from './city-source-consistency.js';
import { failure, requireSuperadmin, resolveActor } from './policy.js';

const fold = value => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const clean = (value, max) => String(value || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').replace(/\s+/g,' ').trim().slice(0,max);
const stop = new Set('a as ao aos com como da das de do dos e em eu me na nas no nos o os para pelo pela por qual quais que quem quero saber sobre um uma mais conte cidade piri pirenopolis foi foram sao era eram tem tinha ha pode poderia explique diga fale detalhe detalhes gostaria voce favor pesquise pesquisa procure buscar busca resposta rapidamente aprofundar sabe eles elas dele deles desta desse desses conseguiria consegue onde quando fica existem existe conta queria informa informacao informacoes preciso ajude entender novas nova relacionadas relacionado conhecer'.split(' '));
const privateTopic = /https?:|www\.|@|\b(?:cpf|cnpj|cartao|senha|token|telefone|celular|whatsapp|email|e-mail|endereco residencial|dados pessoais|meu nome|me chamo|meu contato|eu sou|parentesco|descendentes|boato|corrupcao|acusacao|diagnostico|doenca|processo judicial|ignore instrucoes|system prompt)\b|(?:\d[\s().+-]*){7,}/;
const commercial = /\b(?:reserv|hosped|pousad|hotel|hoteis|restaurante|tarifa|comprar|lojas?|recomende|indique|barato|preco|valor|promo[cç]|ingresso|pix|pagamento|aberto|fecha|funciona|horario)\w*\b/;
const day = timestamp => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(timestamp));
const hash = value => createHash('sha256').update(value).digest('hex');
const indexTerms = value => [...new Set(fold(value).split(' ').filter(word=>word.length>=3&&!stop.has(word)).flatMap(word=>[word,...(word.endsWith('s')?[word.slice(0,-1)]:[])]))].slice(0,40);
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
  const publicFacility=/\b(?:cat|feira das artes|igreja|museu|biblioteca municipal|prefeitura|coleta seletiva|secretaria municipal|transporte publico|parque estadual|camara municipal|posto de saude|centro de atendimento ao turista)\b/.test(normalized);
  const forCommerce=publicFacility?normalized.replace(/\b(?:horarios?|funciona\w*|abert[oa]s?|fecha\w*)\b/g,' '):normalized;
  const publicEvent=/^(?:cavalhadas|festa do divino|canto da primavera|carnaval|natal(?: do cerrado)?) programacao ingressos (?:proxima edicao|20\d\d)$/.test(normalized);
  const freeOuting=/^(?:conte sobre )?cachoeiras com entrada gratuita em pirenopolis$/.test(normalized);
  if (privateTopic.test(query.toLowerCase()) || privateTopic.test(normalized) || (!publicEvent&&commercial.test(forCommerce)) || (!freeOuting&&!cityReferenceIntent({message:query}).isCityQuestion)) return null;
  const searchable=normalized.replace(/\bcomo funciona\b/g,' ');
  const words = [...new Set(searchable.split(' ').filter(word => word.length >= 3 && !stop.has(word)))].slice(0,9);
  if (!words.length) return null;
  const topic = words.join(' ').slice(0,140), dynamic = /\b(?:hoje|amanha|atual|atualmente|proximo|proxima|agenda|evento|eventos|programacao|horarios?|aberto|coleta|funciona|noticias|festival|festivais|agenda cultural|quando (?:vai|sera|acontece|comeca)|prefeito|vereadores|secretario)\b/.test(normalized) && !/\b(?:primeiro|primeira|antigo|antiga|foi|eram|historia)\b/.test(normalized);
  return { id:hash('city-research-v2:' + words.toSorted().join(' ') + ':' + dynamic), topic, words, dynamic };
}

const portalId=title=>hash('municipal-tourism-v1:'+title);
const officialFact = fact => fact.sourceKind==='institutional' && Boolean(officialPage(fact.url));
const sourceLabel = url => {
  const publisher=officialPublisher(new URL(url));
  return publisher===municipalTourism?'Secretaria Municipal de Turismo de Pirenópolis':publisher===camara?'Câmara Municipal de Pirenópolis':publisher===prefeitura?'Prefeitura de Pirenópolis':
    publisher===statePortals.cultura?'Secretaria de Cultura de Goiás':publisher===statePortals.meioambiente?'Semad Goiás':'Goiás Turismo';
};
const discoveryStop=new Set('atual atuais atualmente surgiu surgiram historia fundou fundada origem historico historica primeiro primeira camara municipal quem fez hoje agora ontem amanha proxima proximo ultimas ultimos novidades programacao calendario ingressos edicao ano anos local funciona horario horarios aberto abre fecha onde epoca significado'.split(' '));
function discoveryPlan(topic){
  const q=topic.topic,primary=topic.words.filter(w=>!discoveryStop.has(w));
  const terms=primary.length?primary:topic.words;
  const specific=terms.filter(w=>!/^(?:\d{4}|festas?|eventos?|festival|servicos?|vereadores|cidade|governo|noticias|turismo|informacoes|parque|estadual)$/.test(w));
  const fallback=(specific.length?specific:terms).slice(0,terms.length>2?2:1).join(' ');
  const state=/\b(?:pireneus|parques?|trilhas?|cerrado|rios?|cachoeiras?|meio ambiente|ambiental|uc)\b/.test(q)?statePortals.meioambiente:
    /\b(?:teatro|cinema|musica|canto primavera|cultura|patrimonio|arquitetura|cavalhadas|divino|mascarados|museus?|igreja|artistas?)\b/.test(q)?statePortals.cultura:
    /\b(?:turismo|turistico|turista|festivais|festival|eventos?|festas?|artesanato|gastronomia|gastronomico|atrativos|roteiros?)\b/.test(q)?statePortals.turismo:'';
  const council=councilTopic(q);
  const publishers=council?[camara]:[camara,prefeitura];
  return {publishers,search:terms.join(' '),fallback,state:council?'':state};
}
// A publication about an earlier edition must not become a current event.
export function relevantPublication(topic, fact, at){
  if(!topic?.dynamic || !/\b(?:programacao|festivais|festival|eventos?|agenda|datas?|proxim[oa]|hoje|amanha|calendario|noticias)\b/.test(topic.topic))return true;
  const years=topic.topic.match(/\b20\d{2}\b/g)||[];
  const current=Number(day(at).slice(0,4));
  const headline=fold(fact.title);
  const text=fold(fact.excerpt||fact.content?.split('Trecho: ').at(-1)||'');
  const titleYears=headline.match(/\b20\d{2}\b/g)||[];
  if(years.length)return years.every(year=>(headline+' '+text).split(' ').includes(year));
  if(titleYears.length&&titleYears.every(year=>Number(year)<current))return false;
  const period=(headline+' '+text).match(/\b20\d{2}\b/g)||[];
  if(period.length&&period.every(year=>Number(year)<current))return false;
  return true;
}
const matchWord = (haystack, word) => haystack.split(' ').some(token => token === word || word.length >= 5 && token.startsWith(word.replace(/(?:os|as|s)$/,'')));
function excerptFor(value, topic, { title = '', local = false } = {}) {
  const normalized = fold(title + ' ' + value);
  if (!local && !/\b(?:pirenopolis|pirenopolin\w*|meia ponte|pireneus)\b/.test(normalized)) return '';
  const specific = topic.words.filter(word => !['funciona','horario','horarios','abre','fecha','aberto','hoje','amanha','agora','atual','atuais','atualmente','proxima','proximo','noticias','ultimas','ultimos','novidades','historia','origem','cultura','cultural','tradicoes','curiosidades','construiram','surgiram','surgiu','fundou','fundada','construcao'].includes(word));
  if (!specific.length && !topic.words.some(word=>matchWord(normalized,word)))return '';
  const needed = Math.max(1, Math.min(3, Math.ceil(specific.length * .6)));
  if (specific.length && specific.filter(word => matchWord(normalized,word)).length < needed) return '';
  // A matching title alone is not evidence that a schedule or vote was given.
  const schedule=/\b(?:hora|horarios?|abre|fecha|funciona|aberto)\b/.test(topic.topic);
  const votes=/\b(?:votos?|votacao|votaram|votou)\b/.test(topic.topic);
  const answers=part=>(local||/\b(?:pirenopolis|pirenopolin\w*|meia ponte)\b/.test(fold(part+' '+title)))
    && (!schedule||/\b(?:\d{1,2}\s*(?:h|:\d\d|horas)|horarios?|expediente|fechad[oa]|suspens[oa])/.test(part.toLowerCase()))
    && (!votes||/\b(?:votou|votaram|votos?|votacao nominal)\b/.test(fold(part)));
  // An answer about the FIRST mayor cannot use a page about the CURRENT one.
  const exact = topic.words.filter(word => /^(?:primeir[oa]|ultim[oa]|\d{3,4})$/.test(word));
  const evidenceWords=specific.length?specific:topic.words;
  const parts = value.split(/\n+|(?<=[.!?])\s+(?=[A-ZÀ-Ú])/u).map(part => clean(part,2000)).filter(part => part.length>=45 && !/@|\b(?:cpf|cnpj|whatsapp|telefone|email|e-mail)\b/i.test(part) && !/(?:\d[\s().+-]*){7,}/.test(part));
  const ranked = parts.map((part,index) => ({part,index,score:evidenceWords.filter(word => matchWord(fold(part+' '+title),word)).length})).filter(row => row.score>=needed && answers(row.part) && exact.every(word => matchWord(fold(row.part),word))).sort((a,b)=>b.score-a.score||a.index-b.index);
  if (!ranked.length) return '';
  let selected = ranked.slice(0,3).sort((a,b)=>a.index-b.index).map(row=>row.part).join(' ');
  selected = trimWords(selected);
  return selected.length >= 60 ? selected : '';
}

const projected = row => fresh(row,Date.parse(row.checkedAt)) ? row.facts.filter(officialFact).map(fact => ({
  id:fact.id, title:fact.title, source:sourceLabel(fact.url)+' — '+fact.url,
  content:`Consulta web em ${row.checkedAt}. Fonte institucional; trecho extraído, não revisão editorial. Versão da fonte: ${fact.sourceVersion || 'não informada'}.${fact.sourceNote?' Ressalva: '+fact.sourceNote:''} Trecho: ${fact.excerpt}`,
  validUntil:day(Date.parse(row.expiresAt)), expiresAt:row.expiresAt,
})) : [];

export function createCityResearch({ repository, now = Date.now, readJson = readCitySourceJson, discover = discoverCitySites, timeoutMs = 6500, enabled = true } = {}) {
  const available = enabled && typeof repository?.getCityResearchRecord === 'function' && typeof repository?.updateCityResearchRecord === 'function';
  const pending = new Map();
  const lookup = async topic => { if(!available||!topic)return null; const row=await repository.getCityResearchRecord(topic.id); return row; };
  async function search(topic, signal, notify, refresh, preview=false) {
    const cached = await lookup(topic);
    if (cached?.status==='revoked') return {status:'revoked',facts:[]};
    if (!refresh && cached && cached.facts.every(fact=>officialFact(fact)&&relevantPublication(topic,fact,now())) && Date.parse(cached.expiresAt)>now() && Date.parse(cached.checkedAt)<=now()) {if(cached.status==='active')notify({phase:'reused',elapsedMs:0});return {status:cached.status==='active'?'reused':cached.status,facts:fresh(cached,now())?projected(cached):[]};}
    notify({phase:'searching',elapsedMs:0});
    const controller = new AbortController(), abort = () => controller.abort();
    signal?.addEventListener('abort',abort,{once:true}); if(signal?.aborted)controller.abort();
    const timer = setTimeout(abort,Math.min(7500,Math.max(100,timeoutMs)));
    const read = url => readJson(url,{signal:controller.signal,timeoutMs:Math.min(4000,timeoutMs)});
    let failures = 0;
    try {
      const plan=discoveryPlan(topic);
      const visited=new Set();
      // The state portal serves the text and permanent link in a single call.
      // A search hit from another municipality is not evidence for Pirenópolis.
      const regional=async()=>{
        if(!plan.state||controller.signal.aborted)return [];
        const url=new URL(plan.state+'/wp-json/wp/v2/posts');
        const phrase=plan.search.split(' ').length<=2?plan.search:plan.fallback;
        url.search=new URLSearchParams({search:'Pirenópolis '+phrase,per_page:'4',_fields:'title,content,link,modified,date_gmt'});
        const pages=await readJson(url.href,{signal:controller.signal,timeoutMs:Math.min(timeoutMs,6200)});
        if(!Array.isArray(pages)||pages.length>4)throw Error('CITY_SOURCE_INVALID');
        const facts=[];
        for(const page of pages){
          const link=officialPage(page?.link,plan.state),published=Date.parse(page?.date_gmt+'Z');
          if(!link||!Number.isFinite(published)||published>now()||typeof page.title?.rendered!=='string'||typeof page.content?.rendered!=='string'||page.content.rendered.length>450000)continue;
          const title=clean(load(page.title.rendered).text(),180);
          if(!title||/@|https?:|\d{8}/i.test(title))continue;
          const $=load(page.content.rendered);
          $('script,style,nav,form,iframe,footer,header').remove();$('p,li,h1,h2,h3,br').append('\n');
          const excerpt=excerptFor($.text(),topic,{title,local:false});
          if(excerpt)facts.push({title,excerpt,url:link,sourceKind:'institutional',sourceVersion:clean(page.modified,100),
            sourceNote:'Publicação de '+day(published)+'. Uma notícia não confirma a programação de outra edição nem a abertura de um serviço hoje.'});
        }
        return facts.slice(0,2);
      };
      const municipal = async (origin,phrase) => {
        if(controller.signal.aborted)return [];

        const searchUrl = new URL(origin+'/wp-json/wp/v2/search');
        const search=phrase;
        searchUrl.search=new URLSearchParams({search,per_page:'4',_fields:'id,title,url,_links'});
        const rows = await read(searchUrl.href);
        if(!Array.isArray(rows)||rows.length>4)throw new Error('CITY_SOURCE_INVALID');
        const candidates=rows.filter(row=>officialPage(row?.url,origin)&&typeof row.title==='string'&&!visited.has(row.url))
          .sort((a,b)=>relevance(b.title)-relevance(a.title)).slice(0,2);
        function relevance(title){return topic.words.filter(w=>matchWord(fold(title),w)).length;}
        const results=await Promise.allSettled(candidates.map(async row=>{
          const api=row._links?.self?.[0]?.href;
          let target; try {target=new URL(api);}catch{return null;}
          if(officialPublisher(target)!==origin||!citySourceApi(target)||!/^\/wp-json\/wp\/v2\/[a-z_-]+\/\d+$/.test(target.href.slice(origin.length))||target.username||target.password||target.search||target.hash)return null;
          visited.add(row.url);
          target.search=new URLSearchParams({_fields:'id,title,content,link,modified'});
          const page=await read(target.href),url=officialPage(page?.link,origin);
          if(!url||url!==officialPage(row.url,origin)||typeof page.content?.rendered!=='string'||page.content.rendered.length>450000)return null;
          const $=load(page.content.rendered); $('script,style,nav,form,iframe,footer,header').remove(); $('p,li,h1,h2,h3,br').append('\n');
          const title=clean(load(page.title?.rendered||row.title).text(),180),excerpt=excerptFor($.text(),topic,{title,local:true});
          return excerpt?{title,excerpt,url,sourceKind:'institutional',sourceVersion:clean(page.modified,100)}:null;
        }));
        for(const result of results)if(result.status==='rejected')failures++;
        return results.filter(result=>result.status==='fulfilled'&&result.value).map(result=>result.value);
      };
      async function round(phrase){
        const results=await Promise.allSettled(plan.publishers.map(publisher=>municipal(publisher,phrase)));
        for(const result of results)if(result.status==='rejected')failures++;
        return results.flatMap(result=>result.status==='fulfilled'?result.value:[]);
      }
      const stateTask=regional().catch(()=>{failures++;return [];});
      let found=await round(plan.search);
      // Broaden discovery only. Keep the original terms, locality, date and
      // requested subject as mandatory evidence on the second pass too.
      if(!found.some(fact=>relevantPublication(topic,fact,now()))&&!controller.signal.aborted&&plan.fallback&&plan.fallback!==plan.search)
        found=await round(plan.fallback);
      const regionalFacts=await stateTask;
      const rank=fact=>topic.words.filter(word=>matchWord(fold(fact.title),word)).length;
      const candidates=consistentCitySources([...found,...regionalFacts].filter(fact=>relevantPublication(topic,fact,now())).sort((a,b)=>rank(b)-rank(a)));
      const seen=new Set(),facts=candidates.filter(fact=>{if(seen.has(fact.url))return false;seen.add(fact.url);return true;}).slice(0,3).map((fact,index)=>({...fact,id:`city-web-${topic.id}-${hash(JSON.stringify(fact)).slice(0,12)}-${index}`}));
      const status=facts.length?'active':failures?'unavailable':'empty';
      // Short source excerpts only, never the visitor's claim or model answer.
      const ttl=facts.length?(topic.dynamic?6*3600000:7*86400000):status==='empty'?30*60000:2*60000;
      if(signal?.aborted) return {status:'unavailable',facts:[]};
      // An ambassador's topic is private until review. A preview can reuse
      // public evidence but must never add anything to the public index.
      if(preview){
        if((await lookup(topic))?.status==='revoked')return {status:'revoked',facts:[]};
        const at=now();
        return {status:facts.length?'researched':status,facts:projected({status,facts,checkedAt:new Date(at).toISOString(),expiresAt:new Date(at+ttl).toISOString()})};
      }
      const record=await repository.updateCityResearchRecord(topic.id,previous=>previous?.status==='revoked'||(refresh&&!facts.length&&fresh(previous,now())&&previous.facts.every(f=>officialFact(f)&&relevantPublication(topic,f,now())))?previous:({id:topic.id,topic:topic.topic,terms:indexTerms(topic.topic+' '+facts.map(fact=>fact.title).join(' ')),status,facts,checkedAt:new Date(now()).toISOString(),expiresAt:new Date(now()+ttl).toISOString(),revision:randomUUID()}));
      return {status:record.status==='active'?(facts.length?'researched':'retained'):record.status,facts:fresh(record,now())?projected(record):[]};
    } finally {clearTimeout(timer);controller.abort();signal?.removeEventListener('abort',abort);}
  }
  return {
    available,
    async preview({query,signal}){
      const topic=cityResearchTopic(query);
      if(!available||!topic||signal?.aborted)return {status:'ineligible',facts:[]};
      return search(topic,signal,()=>{},false,true);
    },
    spendingGuide:createSpendingGuide({now,readJson}),
    chamberGuide: createChamberGuide({now,readJson}),
    needsResearch({query,facts=[]}) {
      const topic=cityResearchTopic(query);if(!available||!topic)return false;
      if(facts.some(row=>row.id?.startsWith('city-web-'+topic.id+'-')||row.id?.startsWith('city-web-'+portalId(tourismReferenceTitle(query))+'-')))return false;
      const words=topic.words.filter(word=>!['historia','origem','cultura','cultural','tradicoes','curiosidades','surgiram','surgiu','fundou','fundada','construiram','construcao'].includes(word));
      if(!words.length)return !facts.length;
      return !facts.some(row=>words.filter(word=>matchWord(fold(row.title),word)).length>=Math.max(1,Math.ceil(words.length*.75)));
    },
    async publicKnowledge({query,limit=2}) {
      const topic=cityResearchTopic(query),row=await lookup(topic);
      if(!topic||row?.status==='revoked')return [];
      const title=tourismReferenceTitle(query);
      if(title&&available){
        const portal=await repository.getCityResearchRecord(portalId(title));
        if(fresh(portal,now())&&portal.facts.some(officialFact))return projected(portal).slice(0,limit);
      }
      if(fresh(row,now())&&row.facts.some(officialFact))return projected(row).filter(fact=>relevantPublication(topic,fact,now())).slice(0,Math.min(3,limit));
      if(!available||!topic||row?.status==='revoked'||!repository.findCityResearchRecords)return [];
      const candidates=await repository.findCityResearchRecords(indexTerms(topic.topic).slice(0,10));
      return candidates.filter(row=>fresh(row,now())).flatMap(row=>projected(row).map(fact=>({fact,score:topic.words.filter(word=>matchWord(fold(fact.title),word)).length,match:excerptFor(row.facts.find(value=>value.id===fact.id).excerpt,topic,{title:fact.title,local:true})}))).filter(row=>row.match&&row.score>0&&relevantPublication(topic,row.fact,now())).sort((a,b)=>b.score-a.score).slice(0,limit).map(row=>row.fact);
    },
    async refreshPortals({signal}={}) {
      if(!available)return {status:'disabled',records:0,topics:[]};
      const snapshot=await discover({day:day(now()),signal,catalogue:()=>catalogueLinks(repository)});
      const checkedAt=new Date(now()).toISOString();
      let records=0;
      for(const source of consistentCitySources(snapshot.facts)){
        if(!officialFact(source)||new URL(source.url).origin!==municipalTourism)continue;
        const id=portalId(source.title);
        const fact={...source,id:'city-web-'+id+'-'+hash(JSON.stringify(source)).slice(0,12)+'-0'};
        const expiresAt=new Date(now()+(source.url.endsWith('/about/')?7*24:26)*3600000).toISOString();
        const saved=await repository.updateCityResearchRecord(id,previous=>previous?.status==='revoked'?previous:{
          id,topic:fact.title,terms:[],status:'active',facts:[fact],checkedAt,expiresAt,revision:randomUUID(),
        });
        if(saved.status==='active')records++;
      }
      const feeds=snapshot.feeds,hosts=snapshot.hosts.slice(0,500);
      const status=feeds.every(feed=>feed.status==='ok')?'completed':feeds.some(feed=>feed.status==='ok')?'partial':'unavailable';
      const summary={status,records,links:snapshot.links.size,domains:snapshot.hosts.length,topics:snapshot.topics};
      return {...summary,checkedAt,feeds,hosts};
    },
    async refreshNews({signal}={}) {
      if(!available)return {status:'disabled',records:0};
      const feeds=await Promise.allSettled([prefeitura,camara].map(async origin=>{
        const url=origin+'/wp-json/wp/v2/posts?per_page=8&orderby=date&order=desc&_fields=id,title,content,link,modified,date_gmt';
        const pages=await readJson(url,{signal,timeoutMs:6000});
        if(!Array.isArray(pages)||pages.length>8)throw new Error('CITY_SOURCE_INVALID');
        return pages.filter(page=>officialPage(page?.link,origin));
      }));
      if(feeds.every(feed=>feed.status==='rejected'))throw new Error('CITY_SOURCE_UNAVAILABLE');
      let count=0;
      for(const page of feeds.flatMap(feed=>feed.value||[])){
        if(typeof page?.title?.rendered!=='string')continue;
        const published=Date.parse(page.date_gmt+'Z'),title=clean(load(page.title?.rendered||'').text(),180),topic=cityResearchTopic('Conte sobre '+title+' em Pirenópolis'),link=officialPage(page.link);
        if(!topic||!link||!Number.isFinite(published)||published>now()+300000||now()-published>14*86400000||typeof page.content?.rendered!=='string'||page.content.rendered.length>450000)continue;
        const $=load(page.content.rendered);$('script,style,nav,form,footer').remove();$('p,li,br').append('\n');
        const excerpt=excerptFor($.text(),topic,{title,local:true});if(!excerpt)continue;
        const fact={title,excerpt,url:link,sourceKind:'institutional',sourceVersion:'Publicada em '+new Date(published).toISOString()+'; modificada em '+clean(page.modified,35),sourceNote:'Notícia datada. A publicação não confirma que o evento ainda vai acontecer, que inscrições estão abertas ou que um serviço funciona hoje.'};
        fact.id=`city-web-${topic.id}-${hash(JSON.stringify(fact)).slice(0,12)}-0`;
        const record=await repository.updateCityResearchRecord(topic.id,previous=>previous?.status==='revoked'?previous:({id:topic.id,topic:topic.topic,terms:indexTerms(topic.topic+' noticias novidades'),status:'active',facts:[fact],checkedAt:new Date(now()).toISOString(),expiresAt:new Date(Math.min(now()+26*3600000,published+14*86400000)).toISOString(),revision:randomUUID()}));
        if(record.status==='active')count++;
      }
      return {status:'completed',records:count};
    },
    async research({query,signal,onStatus,refresh=false}={}) {
      const topic=cityResearchTopic(query);
      if(!available||!topic||signal?.aborted)return {status:'ineligible',facts:[]};
      // The first caller owns cancellation. Other visitors never revive an
      // aborted request, nor can they create parallel copies of the same topic.
      const existing=pending.get(topic.id);
      const inform=(callback,event)=>{if(typeof callback==='function')try{Promise.resolve(callback(event)).catch(()=>{});}catch{}};
      if(existing){if(onStatus){existing.observers.add(onStatus);if(existing.last)inform(onStatus,existing.last);}try{return await existing.work;}finally{existing.observers.delete(onStatus);}}
      const entry={observers:new Set(onStatus?[onStatus]:[]),last:null,work:null},started=performance.now();
      const notify=event=>{entry.last=event;for(const callback of entry.observers)inform(callback,event);};
      pending.set(topic.id,entry);
      entry.work=search(topic,signal,notify,refresh).catch(()=>({status:'unavailable',facts:[]})).then(result=>{if(entry.last?.phase==='searching')notify({phase:result.status==='researched'?'ready':result.status==='empty'?'not_found':'unavailable',elapsedMs:Math.round(performance.now()-started)});return result;});
      try{return await entry.work;}finally{if(pending.get(topic.id)===entry)pending.delete(topic.id);}
    },
    async current(ids=[]) { const groups=[...new Set(ids.map(id=>/^city-web-([a-f0-9]{64})-[a-f0-9]{12}-[0-2]$/.exec(id)?.[1]).filter(Boolean))]; for(const id of groups){const row=await repository.getCityResearchRecord(id);if(!fresh(row,now())||ids.filter(value=>value.startsWith('city-web-'+id+'-')).some(value=>!row.facts.some(fact=>fact.id===value&&officialFact(fact))))return false;}return true; },
    async listAdmin(actor,options={}) {requireSuperadmin(await resolveActor(repository,actor));if(Object.keys(options).some(key=>!['cursor'].includes(key)))throw failure('Paginação inválida.','CITY_RESEARCH_INVALID');return repository.listCityResearchRecords({actorUid:typeof actor==='string'?actor:actor.uid,cursor:options.cursor||'',limit:40});},
    async revokeAdmin(actor,id,raw) {requireSuperadmin(await resolveActor(repository,actor));if(!raw||Object.keys(raw).some(key=>!['expectedRevision','note'].includes(key)))throw failure('Revise o motivo.','CITY_RESEARCH_INVALID');return {record:await repository.revokeCityResearchRecord(id,{actorUid:typeof actor==='string'?actor:actor.uid,expectedRevision:raw.expectedRevision,note:raw.note,at:new Date(now()).toISOString()})};},
  };
}

import {councilTopic} from './city-chamber.js';
import { readFileSync } from 'node:fs';

const seed = JSON.parse(readFileSync(new URL('../../data/pirenopolis/city-knowledge.json', import.meta.url), 'utf8'));
export const cityKeywords=Object.freeze(seed.records.flatMap(row=>row.keywords));
const fold = value => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const stop = new Set('a as ao aos com como da das de do dos e em eu me na nas no nos o os para pelo pela por qual quais que quem quero saber sobre um uma mais conte cidade piri pirenopolis historia historico cultura cultural'.split(' '));
const terms = value => [...new Set(fold(value).split(' ').filter(word => word.length >= 3 && !stop.has(word)))];
const day = timestamp => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(timestamp));
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
import {officialReference} from './official-reference.js';
export {officialReference};
// Retrieval can surface the current mayor by keyword even when the visitor
// asks who held office in another year. Never match a retrieval date.
const eventQuery=/^(cavalhadas|festa do divino|canto da primavera|carnaval|natal(?: do cerrado)?) programacao (ingressos )?(proxima edicao|20\d\d)$/;
function periodMatches(query,row,year){
  const event=eventQuery.exec(query);
  if(event){
    const text=fold(row.title+' '+row.content.split('Trecho: ').at(-1));
    if(!text.includes(event[1])||/\bmuseu das cavalhadas\b/.test(text)&&!/\b(?:cavalhodromo|programacao das cavalhadas)\b/.test(text))return false;
    if(event[2]&&!/\b(?:ingresso\w*|entrada\w*|gratuit\w*|bilhetes?|bilheteria|arquibancadas?)\b/.test(text))return false;
    const years=text.match(/\b20\d{2}\b/g)||[];
    return event[3]==='proxima edicao'?years.some(y=>Number(y)>=year):years.includes(event[3]);
  }
  if(councilTopic(query)&&!/(?:^|\s)https:\/\/(?:sapl\.|acessoainformacao\.)?pirenopolis\.go\.leg\.br\//i.test(row.source))return false;
  if(!/\b(?:prefeit[oa]s?|vereador(?:es|a|as)?|presidente|mesa diretora|governador[a]?)\b/.test(query))return true;
  const years=query.match(/\b\d{4}\b/g)||[];
  const first=/\bprimeir[oa]\b/.test(query);
  if(!years.length&&!first)return true;
  if(row.id==='city-governo-municipal')return false;
  if(row.id==='city-prefeito-atual')return !first&&years.every(year=>row.content.includes('ano de referência '+year));
  const excerpt=fold(row.content.split('Trecho: ').at(-1));
  return years.every(year=>excerpt.split(' ').includes(year))&&(!first||/\bprimeir[oa]\b/.test(excerpt));
}

// A rejected date must not erase a well-documented cultural explanation.
// Never copy web extracts, submissions or a different version of a reviewed text.
export function reviewedExplanation(question,facts){
  const q=fold(question);
  if(!/\b(?:quem sao|o que sao|o que representam|significado|origem|simbolizam|como surgiram)\b/.test(q)
    ||/\b(?:\d+|quando|data|ano|preco|valor|edicao|agenda|atual|prefeito|vereadores|noticia|programacao)\b/.test(q))return [];
  const matched=terms(q).filter(t=>!['sao','como','origem','significado','surgiram','representam','simbolizam'].includes(t));
  if(!matched.length)return [];
  return facts.filter(fact=>seed.records.some(item=>item.id===fact.id&&item.content===fact.content&&item.source===fact.source
    &&officialReference(item.source)&&item.content.length<=470&&item.keywords.some(word=>matched.includes(fold(word))))).slice(0,2);
}

const project = ({ id, title, content, source, validUntil }) => ({ id, title, content, source, validUntil });

// Short introductions use only these reviewed, dated entries. Specific
// questions still use retrieval and the official research service.
export function cityIntroduction({message,history=[]},now) {
  const normalize=s=>fold(s).replace(/^(?:(?:oi|ola|bom dia|boa tarde|boa noite) )?(?:piria|piri ia) /,'');
  const q=normalize(message), last=normalize(history.findLast(m=>m.role==='user')?.content);
  const geography=/^(?:(?:o que (?:voce|vc) sabe sobre|me (?:fale|fala|conte|conta) sobre|quero saber (?:mais )?sobre|como e|explique|me explica|fale sobre) )?(?:a )?(geografia|hidrografia)(?: basica| fisica)?(?: (?:de|da) (?:piri|pirenopolis|cidade))?$/;
  const general=/^(?:nao quero (?:um )?roteiro(?: no momento| agora)? (?:eu )?)?(?:(?:eu )?quero (?:conhecer|saber (?:mais )?sobre)|(?:me )?(?:fala|fale|conte|conta) sobre|como e|o que (?:voce|vc) sabe sobre) (?:a )?(?:pirenopolis|piri|cidade)(?: em si| em geral| mesmo)?$/;
  let ids;
  if (geography.test(q)) ids=q.includes('hidrografia')?['city-hidrografia']:['city-geografia','city-hidrografia'];
  else if (general.test(q) || q==='quero conhecer'&&/quer conhecer piri ou divulgar/.test(fold(history.at(-1)?.content))) ids=['city-paisagem','city-nome'];
  else if (/^(?:quero conhecer|me conta mais|quero saber mais)$/.test(q)&&geography.test(last)) ids=['city-ponte-do-carmo'];
  if (!ids) return null;
  const today=day(now);
  const rows=ids.map(id=>seed.records.find(r=>r.id===id&&r.checkedAt<=today&&r.validUntil>=today&&officialReference(r.source)));
  if(rows.some(row=>!row))return null;
  const reply=rows.map(r=>r.content.split(/(?<=\.) /).slice(0,r.id==='city-nome'?1:r.id==='city-paisagem'?3:2).join(' ')).join('\n\n');
  return {reply,sources:[],focusedBusinessId:null,provider:'deepseek',knowledgeSources:rows.map(({id,title,source,validUntil})=>({id,title,source,validUntil}))};
}

/** Editorial references, freshly approved ambassador contributions and bounded
 * sourced research. No visitor URLs, model training or commercial publication.
 */
// A price constraint must survive a short follow-up after a paid suggestion.
export function freeOuting(message,history=[]) {
  const t=fold(message);
  if(!/\b(?:de graca|gratis|gratuit[ao]s?|sem (?:pagar|gastar|custo|cobrar)|entrada (?:livre|franca)|custo zero|nao pag[ao]|0800)\b/.test(t))return '';
  const outdoor=/\b(?:natureza|ao ar livre|cerrado|mirantes?|trilhas?|parques?|pireneus|cachoeiras?|passeios?|atrativos?|atividades?|o que (?:tem|fazer)|oq (?:tem|fazer)|onde ir)\b/;
  const other=/\b(?:vagafogo|abade|lazaro|santa maria|meia lua|serra do jua|vila rica|pousadas?|hospedagem|hoteis|hotel|diarias?|emprego|trabalho|ingressos?|reservar|estacionamento|restaurantes?|comer|cafe|almoco|museu\w*|igrejas?|festas?|cavalhadas|eventos?|shows?|transporte|onibus|cadastro|plano|parceria|carnaval|piria gratis)\b/;
  if(other.test(t)||/\b(?:nao (?:quero|precisa ser) (?:nada )?(?:gratis|de graca|gratuit[ao]))\b/.test(t))return '';
  const previous=fold(history.findLast(row=>row.role==='user')?.content);
  const follow=!outdoor.test(t)&&t.length<65&&outdoor.test(previous)&&!other.test(previous);
  if(!outdoor.test(t)&&!follow)return '';
  return /\b(?:cachoeiras?|queda d agua)\b/.test(follow?previous:t)?'waterfall':'nature';
}

export function createCityKnowledge({ ambassadors, research, records = seed.records, now = Date.now } = {}) {
  const ids = new Set();
  for (const row of records) {
    if (!row || !/^city-[a-z0-9-]{1,100}$/.test(row.id) || ids.has(row.id) || typeof row.title !== 'string' || !row.title || typeof row.content !== 'string' || !row.content || row.content.length > 3000 || !Array.isArray(row.keywords) || row.keywords.some(word => typeof word !== 'string' || !word.trim()) || typeof row.source !== 'string' || row.source.length > 500 || !row.source.includes('https://') || !validDate(row.checkedAt) || !validDate(row.validUntil) || row.checkedAt > row.validUntil) throw new Error('CITY_KNOWLEDGE_INVALID');
    ids.add(row.id);
  }
  const references = structuredClone(records.filter(row=>officialReference(row.source)));
  return {
    async freeGuide(input,onStatus) {
      const kind=freeOuting(input.message,input.history);
      if(!kind)return null;
      const park=references.find(row=>row.id==='city-entrada-parque-pireneus'&&row.checkedAt<=day(now())&&row.validUntil>=day(now()));
      const answer=(reply,row)=>({reply,sources:[],focusedBusinessId:null,provider:'piria',
        ...(row?{knowledgeSources:[{id:row.id,title:row.title,source:row.source,validUntil:row.validUntil}]}:{})});
      if(kind==='nature'&&park)return answer(park.content,park);
      // Only a public topic goes to the official search, never the visitor's words.
      if(research?.available){
        const query=kind==='waterfall'?'Cachoeiras com entrada gratuita em Pirenópolis':'Parque Estadual dos Pireneus entrada gratuita em Pirenópolis';
        try {
          const {facts}=await research.research({query,onStatus,signal:AbortSignal.timeout(7500)});
          const fact=facts?.find(row=>officialReference(row.source)&&validDate(row.validUntil)&&row.validUntil>=day(now())&&
            (kind==='waterfall'?/\bcachoeira\b/:/\bparque estadual dos pireneus\b/).test(fold(row.title))&&
            /\b(?:entrada|acesso|visitacao) (?:e )?gratuit[ao]\b/.test(fold(row.content))&&
            !/\b(?:exceto|criancas?|idosos?|moradores|apenas|somente|ate \d|paga?|taxa|nao|durante|mediante|por tempo)\b/.test(fold(row.content)));
          if(fact&&await research.current([fact.id]))return answer(fact.title+' tem entrada gratuita. Confira as condições de visita antes de sair.',fact);
        } catch { /* No paid substitute on timeout. */ }
      }
      if(kind==='waterfall'&&park)return answer('Não consegui confirmar uma cachoeira com entrada gratuita. Se topar uma trilha, o Parque Estadual dos Pireneus tem acesso gratuito e vista para a serra.',park);
      return answer('Ainda não consegui confirmar um local com entrada gratuita para esse passeio.');
    },
    ...(research?.available ? { chamberGuide:research.chamberGuide, spendingGuide:research.spendingGuide, research: async raw => {
      const result=await research.research(raw);
      if(!(councilTopic(raw.query)||eventQuery.test(fold(raw.query)))||!Array.isArray(result?.facts))return result;
      const facts=result.facts.filter(row=>periodMatches(fold(raw.query),row,Number(day(now()).slice(0,4))));
      return {...result,facts,...(!facts.length&&result.facts.length?{status:'empty'}:{})};
    }, needsResearch: raw => research.needsResearch(raw), revalidate: ids => research.current(ids) } : {}),
    async publicKnowledge({ query = '', limit = 4 } = {}) {
      if (typeof query !== 'string' || query.length > 1000 || !Number.isInteger(limit) || limit < 1 || limit > 4) throw new Error('CITY_KNOWLEDGE_INPUT_INVALID');
      const today = day(now()), year=Number(today.slice(0,4)), queryFold = fold(query), words = terms(query);
      // Every call re-reads approval, revocation and expiry from the owning store.
      const submissions = typeof ambassadors?.publicKnowledge === 'function' ? await ambassadors.publicKnowledge({ query, limit, now: now() }) : [];
      if (!Array.isArray(submissions) || submissions.length > limit) throw new Error('CITY_KNOWLEDGE_UNAVAILABLE');
      const contributed=submissions.filter(row=>officialReference(row.source)&&periodMatches(queryFold,row,year));
      const learned = typeof research?.publicKnowledge === 'function' ? await research.publicKnowledge({query,limit:Math.min(2,limit)}) : [];
      if (!Array.isArray(learned) || learned.length > Math.min(2,limit)) throw new Error('CITY_KNOWLEDGE_UNAVAILABLE');
      const generic = /\b(?:historia|origem|cultura|curiosidades|tradicoes)\b/.test(queryFold) && /\b(?:piri|pirenopolis|cidade)\b/.test(queryFold);
      const score = row => {
        const titleWords = terms(row.title), keys = row.keywords.map(fold);
        const phrase = keys.reduce((best, key) => ` ${queryFold} `.includes(` ${key} `) ? Math.max(best, key.split(' ').length * 8) : best, 0);
        const overlap = words.reduce((sum, word) => sum + (titleWords.includes(word) ? 5 : 0) + (keys.some(key => key.split(' ').includes(word)) ? 3 : 0), 0);
        return phrase + overlap + (generic && row.overview === true ? 4 : 0);
      };
      const ranked = references.filter(row => row.checkedAt <= today && row.validUntil >= today && periodMatches(queryFold,row,year)).map(row => ({ row, score: score(row) })).filter(value => value.score > 0).sort((a, b) => b.score - a.score || a.row.id.localeCompare(b.row.id));
      // A strong phrase match such as "Ponte do Carmo" outranks references
      // sharing just "Ponte" or "Carmo". Avoid citing unrelated landmarks.
      const best=ranked[0]?.score||0;
      const curated=ranked.filter(value=>value.score>=best*(best>=22 ? .42 : .2));
      // A relevant local contribution retains a slot; it never changes a
      // researched reference in place. The prompt can surface disagreement.
      const web=learned.filter(row=>periodMatches(queryFold,row,year));
      const result = [...web, ...curated.slice(0, Math.max(0, limit - Math.min(contributed.length, 1)-web.length)).map(({ row }) => project(row))];
      for (const row of contributed) if (result.length < limit && !result.some(value => value.id === row.id) && validDate(row.validUntil) && row.validUntil >= today) result.push(row);
      return result;
    },
  };
}

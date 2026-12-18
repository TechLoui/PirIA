import {readFile} from 'node:fs/promises';
import {setTimeout as sleep} from 'node:timers/promises';
import {domainToUnicode} from 'node:url';
import {load} from 'cheerio';
import {checkedUrl} from './catalogue-evidence.js';
import {municipalTourism as tourism,independentGuide,portalDocuments,readPortalDocument,officialPage} from './city-source-http.js';

const norm=v=>v.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const tidy=v=>v.replace(/\s+/g,' ').trim();
const history=tourism+'/about/',guide=tourism+'/guia-de-viagem/';
const defaults = [
  'https://www.gov.br/iphan/pt-br/superintendencias/goias/patrimonio-material',
  'https://goias.gov.br/turismo/pirenopolis/',
  'https://www.ibge.gov.br/cidades-e-estados/go/pirenopolis.html',
  'https://visitepirenopolis.com.br/sobre-a-cidade/',
  'https://www.ibge.gov.br/biblioteca/visualizacao/dtb/goias/pirenopolis.pdf',
  'https://portal.iphan.gov.br/uploads/publicacao/guia_sentimental_pirenopolis.pdf',
];
// Candidate links are metadata for review, never a network queue. No tracking
// parameters, account paths, phone numbers or credentials enter the inventory.
export function cityLink(value,base){
  try{
    if(typeof value!=='string'||!value.trim()||value.length>600||value.trim().startsWith('#'))return '';
    const url=checkedUrl(new URL(value,base).href);
    const path=decodeURIComponent(url.pathname),host=domainToUnicode(url.hostname);
    if(!norm(host+' '+path).includes('pirenopolis')||url.href.length>350||
       /[\\@<>?#\u0000-\u001f]|\d{9,}|%[0-9a-f]{2}/i.test(path)||
       /(?:^|\/)(?:wp-[^/]*|login|admin|api|painel|conta|auth|cadastro|feed|xmlrpc|reset|token|checkout|reservar|whatsapp|download)(?:\/|$)/i.test(path)||
       /\.(?:jpg|png|avif|gif|svg|webp|css|js|mp4|mp3|zip|xml|json)$/i.test(path))return '';
    url.search='';url.hash='';
    return url.href;
  }catch{return '';}
}
export async function catalogueLinks(repository){
  const read=async name=>JSON.parse(await readFile(new URL('../../data/pirenopolis/'+name+'.json',import.meta.url),'utf8'));
  const [catalogue,city]=await Promise.all([read('businesses'),read('city-knowledge')]);
  const active=await repository?.listBusinesses?.().catch(()=>[])||[];
  const reviewed=active.filter(row=>row.publicationStatus==='published');
  return [...defaults,...[...catalogue.businesses,...reviewed].flatMap(b=>[b.website,...(b.sources||[]).map(s=>s.url)]),
    ...city.records.flatMap(row=>row.source.match(/https:\/\/[^\s]+/g)||[])];
}
export function portalLinks(url,body){
  if(!Object.hasOwn(portalDocuments,url)||typeof body!=='string'||/<!ENTITY\b/i.test(body))return [];
  const xml=portalDocuments[url]==='xml';
  const $=load(body,{xml});
  const links=$(xml?'urlset > url > loc':'a[href]').slice(0,2500).toArray().map(el=>cityLink(xml?$(el).text():$(el).attr('href'),url))
    .filter(href=>href&&(!xml||new URL(href).origin===new URL(url).origin));
  return [...new Set(links)];
}

// Topic names, not facts. Nothing from an independent guide is used verbatim
// as a query, instruction, answer, company or reservation.
const suggestions=[
  ['pastorinhas','Pastorinhas'],['folia do divino','Folia do Divino'],['semana santa','Semana Santa'],
  ['comissao cruls','Comissão Cruls'],['lavras do abade','Lavras do Abade'],['matutina','Matutina Meiapontense'],
  ['santa dica','Santa Dica'],['cavalhadas','Cavalhadas'],['rua do lazer','Rua do Lazer'],
  ['artesanato','artesanato'],['folclore','folclore'],['cora coralina','Caminho de Cora Coralina'],
  ['pedra de pirenopolis','pedra de Pirenópolis'],['jarbas jayme','Jarbas Jayme'],
  ['rio das almas','Rio das Almas'],['festa do divino','Festa do Divino'],['pireneus','Serra dos Pireneus'],
  ['mascarados','mascarados'],['bonfim','Igreja do Bonfim'],['igreja do carmo','Igreja do Carmo'],
];
export function discoveryTopics(links,day){
  const slugs=links.map(h=>norm(decodeURIComponent(new URL(h).pathname)));
  const candidates=suggestions.filter(([key])=>slugs.some(s=>(' '+s+' ').includes(' '+key+' ')));
  const start=Math.floor(Date.parse(day+'T12:00:00Z')/86400000)*3;
  return Array.from({length:Math.min(3,candidates.length)},(_,i)=>
    'Conte sobre a história de '+candidates[(start+i)%candidates.length][1]+' em Pirenópolis');
}

const sections={
  'igreja matriz de nossa senhora do rosario':'Igreja Matriz de Nossa Senhora do Rosário',
  'igreja do bonfim':'Igreja do Bonfim',
  'igreja do carmo e museu de arte sacra':'Igreja do Carmo e Museu de Arte Sacra',
  'o teatro de pirenopolis':'Teatro Sebastião Pompeu de Pina',
  'casa de camara e cadeia':'Casa de Câmara e Cadeia',
  'ponte sobre o rio das almas':'Ponte sobre o Rio das Almas',
  'o folclore e as festas populares':'Folclore e festas populares de Pirenópolis',
  'festa do divino espirito santo':'Festa do Divino Espírito Santo',
  'as cavalhadas de pirenopolis':'Cavalhadas de Pirenópolis',
};
// Do not index accommodation/business listings, prices, map links or ads.
const hours={
  'igreja da matriz nossa senhora do rosario':'Igreja Matriz de Nossa Senhora do Rosário',
  'igreja nosso senhor do bonfim':'Igreja do Bonfim',
  'igreja nossa senhora do carmo':'Igreja do Carmo',
  'museu do divino e antiga casa de camara e cadeia':'Museu do Divino e antiga Casa de Câmara e Cadeia',
  'feira das artes':'Feira das Artes',
};
const unsafe=text=>/https?:|www\.|@|(?:\d[\s.()+-]*){8}|\b(?:instruc\w*|instru\w*es|ignore|whatsapp|conecte|responda|prompt|cpf|cnpj|pix|senha|compre|desconto|reservas?|hoteis|pousada)\b/i.test(norm(text))||/@|https?:|www\.|R\$/i.test(text);

const scheduleNote='Horários divulgados no guia municipal. Confira possíveis mudanças em feriados ou datas específicas. Não confirma abertura em tempo real.';
export function tourismSections(url,html){
  if(![history,guide,tourism+'/'].includes(url)||typeof html!=='string')return [];
  const $=load(html),facts=[];
  $('script,style,nav,iframe,form,footer,header,[hidden],[aria-hidden=true],noscript').remove();
  $('br').replaceWith('\n');
  const add=(title,excerpt,sourceNote)=>{
    if(excerpt.length<50||excerpt.length>1000||unsafe(excerpt))return;
    facts.push({title,excerpt,url,sourceKind:'institutional',sourceVersion:'Secretaria Municipal de Turismo de Pirenópolis',sourceNote});
  };
  if(url===history){
    $('h5').each((_,heading)=>{
      const key=norm($(heading).text());if(!Object.hasOwn(sections,key))return;
      const text=tidy($(heading).nextUntil('h5,h4,h3,h2','p').map((_,p)=>$(p).text()).get().join(' '));
      const sentences=text.match(/[^.!?]+[.!?]+/g)||[];
      let excerpt='';
      for(const sentence of sentences){
        if(excerpt.length+sentence.length>620||unsafe(sentence))break;
        excerpt+=sentence;
      }
      if(excerpt)add(sections[key],sections[key]+'. '+excerpt.trim(),'Contexto cultural do portal municipal. Não use como programação de uma edição atual ou como confirmação de horário.');
    });
  }else if(url===guide){
    $('h4').each((_,heading)=>{
      const key=norm($(heading).text());if(!Object.hasOwn(hours,key))return;
      const text=tidy($(heading).next('h6').text().split(/contato|telefone|e-mail|instagram|valores?|ingressos?/i)[0]);
      if(!text||text.length>240||!/\d{1,2}(?::\d{2}|h)/i.test(text))return;
      add(hours[key]+' • horários de visita',hours[key]+'. Horários de visita divulgados pela Secretaria de Turismo. '+text,scheduleNote);
    });
  }else{
    const section=$('h2').filter((_,el)=>norm($(el).text())==='cat centro de atendimento ao turista').first().closest('section');
    const lines=section.find('p').map((_,p)=>tidy($(p).text())).get();
    const address=lines.find(t=>/^Endereço\s*:/i.test(t)),schedule=lines.find(t=>/^Horário de Funcionamento\s*:/i.test(t));
    if(address&&schedule&&/\d{1,2}(?:h|:\d\d)/i.test(schedule)&&address.length<140&&schedule.length<250)
      add('CAT • Centro de Atendimento ao Turista de Pirenópolis • endereço e horários','Centro de Atendimento ao Turista de Pirenópolis (CAT). '+address+'. '+schedule,scheduleNote);
  }
  return facts;
}

// Fetch each approved document once per daily run. Respect the municipal
// crawl delay independently per origin, even when a page is unavailable.
export async function discoverCitySites({day,read=readPortalDocument,wait=sleep,catalogue=catalogueLinks,signal}={}){
  const urls=Object.keys(portalDocuments);
  const groups=Map.groupBy(urls,url=>new URL(url).origin);
  const documents=new Map();
  const sources=await catalogue();
  await Promise.all([...groups.values()].map(async group=>{
    for(const [i,url] of group.entries()){
      if(signal?.aborted)break;
      if(i)await wait(5200,undefined,{signal});
      try{
        const body=await read(url,{signal,timeoutMs:6200});
        const links=portalLinks(url,body),facts=tourismSections(url,body);
        documents.set(url,{links,facts});
      }catch{/* Do not replace other publishers' contributions. */}
    }
  }));
  const found=new Map(),feeds=[],facts=[];
  const track=(href,source)=>{
    if(href&&!found.has(href))found.set(href,source);
  };
  for(const url of urls){
    const doc=documents.get(url);
    const status=!doc?'unavailable':doc.links.length||doc.facts.length?'ok':'empty';
    feeds.push({url,status,links:doc?.links.length||0,sections:doc?.facts.length||0});
    if(!doc)continue;
    for(const href of doc.links)track(href,url);
    facts.push(...doc.facts);
  }
  for(const raw of sources)track(cityLink(raw),'catalogue');
  const hosts=new Map();
  for(const [url,origin] of found){
    const host=new URL(url).hostname.replace(/^www\./,'');
    if(!hosts.has(host))hosts.set(host,{host,links:0,example:url,source:origin,indexed:0});
    const item=hosts.get(host);item.links++;
    if(officialPage(url)&&facts.some(f=>f.url===url))item.indexed++;
  }
  const independent=[...found].filter(([,from])=>from===independentGuide+'/sitemap.xml'||from==='catalogue'||from===guide).map(([url])=>url);
  const topics=discoveryTopics(independent,day);
  return {feeds,hosts:[...hosts.values()].sort((a,b)=>b.links-a.links||a.host.localeCompare(b.host)),links:found,topics,facts};
}

const placePatterns=[
  [/\b(?:igreja (?:de |do |da )?bonfim|igreja nosso senhor do bonfim)\b/,'igreja do bonfim','igreja nosso senhor do bonfim'],
  [/\b(?:igreja matriz|matriz (?:de )?nossa senhora do rosario)\b/,'igreja matriz de nossa senhora do rosario','igreja da matriz nossa senhora do rosario'],
  [/\b(?:igreja (?:do |nossa senhora do )?carmo|museu de arte sacra)\b/,'igreja do carmo e museu de arte sacra','igreja nossa senhora do carmo'],
  [/\b(?:museu do divino|casa de camara e cadeia)\b/,'casa de camara e cadeia','museu do divino e antiga casa de camara e cadeia'],
  [/\bfeira das artes\b/,null,'feira das artes'],
  [/\bteatro(?: de pirenopolis| sebastiao)?\b/,'o teatro de pirenopolis'],
  [/\bponte sobre o rio das almas\b/,'ponte sobre o rio das almas'],
  [/\bcavalhadas\b/,'as cavalhadas de pirenopolis'],
  [/\bfesta do divino\b/,'festa do divino espirito santo'],
  [/\bfolclore\b/,'o folclore e as festas populares'],
];
// Direct lookups stay independent of the row order of the general keyword index.
export function tourismReferenceTitle(query){
  const q=norm(query);
  if(/\b(?:20\d\d|noticias|novidades|votos|ingressos?|vereador\w*|prefeito|festival|programacao|agenda|proxim\w*|eventos?)\b/.test(q))return '';
  if(/\b(?:cat|centro de atendimento ao turista)\b/.test(q))return 'CAT • Centro de Atendimento ao Turista de Pirenópolis • endereço e horários';
  const matches=placePatterns.filter(([pattern])=>pattern.test(q));
  if(matches.length!==1||/\b(?:museu das cavalhadas|estrada|onde comer|pousadas?|hoteis|checkin|restaurantes?|reservas?)\b/.test(q))return '';
  const [,past,present]=matches[0];
  const wantsHours=/\b(?:horarios?|abre|abrem|aberto|fecha|funciona|funcionamento|que horas|visita|hoje|amanha|domingo|sabado|feriados?)\b/.test(q);
  if(wantsHours||!past)return present?hours[present]+' • horários de visita':'';
  if(/\b(?:quando sera|quando vai|datas?|este ano|atual|amanha|ontem|agora)\b/.test(q)||/\b(?:quando|que dia|comeca)\b/.test(q)&&/\b(?:festa|cavalhadas)\b/.test(q))return '';
  return sections[past];
}

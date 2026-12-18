import {load} from 'cheerio';
import {camara,prefeitura,officialPage,readCitySourceJson,readCouncilBoard,readCouncilHome} from './city-source-http.js';
import {fold} from './city-navigation.js';

// An executive office may mention the council, but cannot stand in for a
// legislative record. Mixed questions can still use both authorities.
export function councilTopic(value){
  const q=fold(value);
  return /\b(?:vereador(?:es|a|as)?|camara municipal|mesa diretora|legislativo municipal|presidente da camara)\b/.test(q)
    && !/\b(?:prefeit[oa]|prefeitura|executivo|camara e cadeia)\b/.test(q);
}
async function readRoster(readJson,readHome){
  try{
    const answer=roster(await readJson(camara+'/wp-json/wp/v2/vereador?per_page=50&_fields=title,link',{timeoutMs:4000}));
    if(answer)return answer;
  }catch{}
  if(!readHome)return null;
  const $=load(await readHome({timeoutMs:4000}));
  const cards=$('.wp-block-araguaia-vereadores a.card-vereador').toArray();
  return roster(cards.map(card=>({link:$(card).attr('href'),title:{rendered:$(card).find('.title-wrapper').text()}})));
}
const councilContext=(q,history)=>{
  if(!Array.isArray(history)||!history.length)return q;
  let contextual=false;
  for(const turn of history.filter(t=>t.role==='user').slice(-3).reverse()){
    const prev=fold(turn.content);
    if(/\b(?:\d{4}|antigos?|eleit\w*|anteriores?|foram|eram)\b/.test(prev))break;
    if(councilTopic(prev)){contextual=true;break;}
    if(!/^(?:e )?(?:quem preside|quem sao eles|quem e [oa] presidente|quais sao eles|o que eles fazem|quantos sao)$/.test(prev))break;
  }
  if(!contextual)return q;
  const follow=q.replace(/^e /,'');
  if(follow==='quem preside'||follow==='quem e o presidente'||follow==='quem e a presidente')return 'quem preside a camara';
  if(/^quantos(?: sao)?$/.test(follow))return 'quantos vereadores';
  if(/^(?:quem sao(?: eles)?|quais(?: sao)?(?: eles)?|os nomes|lista(?: completa)?|os atuais|quais os nomes|me diga os nomes)$/.test(follow))return 'quem sao os vereadores';
  if(/^(?:o que (?:eles )?fazem|qual (?:e )?a funcao deles|quais (?:sao )?as atribuicoes deles)$/.test(follow))return 'o que fazem os vereadores';
  if(/^(?:(?:quem (?:e |preside)|qual (?:e )?)?(?:o |a )?(?:(?:vice )?presidente|presidencia|vice|mesa diretora)|quem preside)$/.test(follow))return follow+' da camara';
  return q;
};
const transparency='https://acessoainformacao.pirenopolis.go.leg.br';
const services=[
  [/\bprojetos? de lei\b/,'Projetos de lei do Legislativo',transparency+'/cidadao/atos_adm/mp/id=6','Consulte os projetos do Legislativo. Um projeto em tramitação ainda não comprova que a regra está em vigor.'],
  [/\blei organica\b/,'Lei Orgânica',transparency+'/legislacao/lei/id=19','A Câmara publica a Lei Orgânica neste endereço. Confira a versão e as alterações no documento.'],
  [/\bregimento interno\b/,'Regimento Interno',transparency+'/cidadao/legislacao/resolucao/id=202','O Regimento Interno está no portal da Câmara.'],
  [/\batas?\b.*\b(?:sessoes|sessao|camara)\b/,'Atas das sessões',transparency+'/cidadao/atos_adm/mp/id=13','Consulte as atas das sessões da Câmara por data.'],
  [/\bpautas?\b.*\b(?:sessoes|sessao|camara)\b/,'Pautas das sessões',transparency+'/cidadao/atos_adm/mp/id=12','Consulte a pauta publicada para cada sessão. A pauta não confirma uma votação.'],
  [/\b(?:sessao|sessoes)\b.*\b(?:camara|ordinaria|legislativa|vereadores|plenari[ao])\b|\bcamara\b.*\b(?:sessao|sessoes)\b/,'Sessões da Câmara',camara+'/sessoes/','Confira as datas publicadas no calendário da Câmara.'],
  [/\b(?:legislacao municipal|leis? municipais?|lei de pirenopolis|lei (?:n[oº]? )?\d+)\b/,'Legislação municipal',camara+'/servico/consulta-de-legislacao-municipal-no-portal/','Consulte a legislação no portal da Câmara. Preciso do texto oficial atualizado para confirmar o conteúdo de uma lei.'],
  [/\b(?:simbolos municipais|simbolos (?:de pirenopolis|da cidade)|bandeira de pirenopolis|brasao de pirenopolis)\b/,'Símbolos municipais',camara+'/simbolos-municipais/','A Câmara mostra a bandeira e o brasão de Pirenópolis na página de símbolos municipais.'],
];

const clean=value=>value.replace(/\s+/g,' ').trim();
const name=value=>/^[\p{L}][\p{L}\p{M} ’'.-]{2,90}$/u.test(value);
const day=at=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(at));
function board(html){
  const $=load(html), rows=[];
  for(const el of $('.membro').toArray()){
    const role=clean($(el).find('.info p').first().text()), person=clean($(el).find('.info h6').first().text());
    if(!/^(?:(?:Vice[- ])?Presidente|[12][º°ª] Secretári[oa])$/i.test(role)||!name(person)||rows.some(row=>row.role===role))return null;
    rows.push({role,person});
  }
  if(!rows.some(row=>/^presidente$/i.test(row.role)) || rows.length>8)return null;
  return rows;
}
function roster(pages){
  if(!Array.isArray(pages)||!pages.length||pages.length>=50)return null;
  const people=new Map();
  for(const row of pages){
    if(!officialPage(row?.link,camara).startsWith(camara+'/vereador/')||typeof row?.title?.rendered!=='string')return null;
    const person=clean(load(row.title.rendered).text());
    if(!name(person)||people.has(person))return null;
    people.set(person,officialPage(row.link,camara));
  }
  return [...people].map(([person,link])=>({person,link})).sort((a,b)=>a.person.localeCompare(b.person,'pt-BR'));
}

// A short follow-up refers to the last institution the visitor asked about.
// Do not turn topics like "notícias do Natal" into a generic bulletin.
function newsOrigins(q,history){
  const local=q.replace(/ (?:de |em |na |da )?(?:pirenopolis|piri|cidade)(?: go)?$/,'');
  const direct=/\b(?:noticias|novidades|publicacoes|atualizacoes) (?:d[ao]s?|n[ao]s?|sobre (?:a|os)) (camara(?: municipal| de vereadores)?|prefeitura(?: municipal)?|vereadores)$/.exec(local);
  if(direct)return [direct[1].startsWith('prefeitura')?prefeitura:camara];
  if(!/^(?:e |mas )?(?:(?:quais (?:sao |foram )?|me (?:diga|mostra|mostre|conte|conta|manda) |tem |quero (?:saber |ver )?)?(?:as |alguma |algumas )?(?:ultimas? |novas? )?(?:noticias?|novidades?|publicacoes|atualizacoes)(?: recentes| mais recentes| de hoje)?|o que (?:tem |ha )?de novo)(?: por favor)?$/.test(local))return null;
  const both=[prefeitura,camara];
  if(local!==q)return both;
  for(const turn of history.filter(t=>t.role==='user').slice(-3).reverse()){
    const prev=fold(turn.content);
    if(councilTopic(prev)||/\b(?:camara|vereadores)\b/.test(prev)&&!/\b(?:cadeia|deputados|prefeito|prefeitura)\b/.test(prev))return [camara];
    if(/\b(?:prefeitura|prefeit[oa])\b/.test(prev)&&!/\b(?:camara|vereadores)\b/.test(prev))return [prefeitura];
    if(!/^(?:e )?(?:quem preside|quem sao eles|quem e [oa] presidente|quais sao eles|o que eles fazem|quantos sao|fontes|obrigad[oa])$/.test(prev))break;
  }
  return both;
}

const switchNews=/^(?:e )?(?:as )?(?:d[ao]|n[ao]) (prefeitura|camara|vereadores)(?: municipal)?$/;
function newsIndex(q){
  const match=q.match(/^(?:e |mas )?(?:(?:me )?(?:conta|conte|diga|fala|fale|explica|explique|detalhe|detalha|mostra|mostre|abra|abre|quero saber|quero ver|saiba)(?: mais)? |mais (?:detalhes )?)?(?:(?:sobre |d|n)?a |sobre |o |do |numero )?(primeir[ao]|segund[ao]|terceir[ao]|[123])(?: noticia| publicacao| aviso| item)?(?: por favor)?$/);
  if(!match)return -1;
  return /^\d$/.test(match[1])?Number(match[1])-1:match[1].startsWith('primeir')?0:match[1].startsWith('segund')?1:2;
}
function newsRequest(q,history){
  const direct=newsOrigins(q,history);
  if(direct)return {origins:direct};
  const index=newsIndex(q),change=q.match(switchNews);
  if(index<0&&!change)return null;
  // Keep the order the visitor saw, even if the live feed has changed since.
  // Use prior text for selection only. All URLs and details come from the feed.
  for(let i=history.length-1;i>=0;i--){
    const turn=history[i];
    if(turn.role!=='user')continue;
    const previous=fold(turn.content);
    if(newsIndex(previous)>=0)continue;
    const switched=previous.match(switchNews);
    const origins=switched?[switched[1]==='prefeitura'?prefeitura:camara]:newsOrigins(previous,history.slice(0,i));
    if(!origins)return null;
    const text=history[i+1]?.role==='assistant'?history[i+1].content:'';
    const lines=text.split(/\n+/).map(v=>v.trim()).filter(v=>/^\d\d\/\d\d\/20\d\d — /.test(v));
    if(!lines.length)return null;
    if(change)return {origins:[change[1]==='prefeitura'?prefeitura:camara]};
    return {origins,index,line:lines[index]};
  }
  return null;
}
function postDescription(page,url){
  // Manually read the image-only recesso notice. Never reuse it after an edit.
  if(page.id===15946&&page.featured_media===15947&&page.modified_gmt==='2026-12-17T19:01:42'&&url===camara+'/informativo-recesso-parlamentar/')
    return 'A Câmara informou que de 21 a 31 de dezembro de 2026 não haverá sessões ordinárias. O atendimento administrativo segue no horário habitual. A última sessão ordinária do ano estava prevista para 16 de dezembro.';
  const html=page.content?.rendered;
  if(typeof html!=='string'||html.length>60000||page.content.protected)return '';
  const $=load(html);
  $('script,style,noscript,iframe,form,button,svg,nav,video,audio,[hidden]').remove();
  $('p,li,br,div,h1,h2,h3').append(' ');
  const text=clean($.text());
  if(text.length<25)return '';
  const excerpt=[];
  for(const {segment} of new Intl.Segmenter('pt-BR',{granularity:'sentence'}).segment(text)){
    if(/https?:|www\.|@|\d{8}|[<>{}]/i.test(segment)||segment.length+excerpt.join('').length>450||excerpt.length>=2)break;
    excerpt.push(segment);
  }
  return excerpt.length?'“'+excerpt.join('').trim()+'”':'';
}

async function headlines(origin,readJson,now){
  const owner=origin===camara?'Câmara Municipal':'Prefeitura';
  const list=await readJson(origin+'/wp-json/wp/v2/posts?per_page=3&orderby=date&order=desc&_fields=id,title,link,date_gmt,modified_gmt,featured_media,content',{timeoutMs:5000});
  if(!Array.isArray(list)||list.length>3)return null;
  const posts=[];
  for(const page of list){
    const url=officialPage(page?.link,origin),time=Date.parse(page?.date_gmt+'Z');
    if(!url||!Number.isFinite(time)||time>now()||typeof page.title?.rendered!=='string')continue;
    const title=clean(load(page.title.rendered).text());
    if(!title||title.length>180||/https?:|@|\d{8}/i.test(title))continue;
    if(posts.some(p=>p.url===url))continue;
    posts.push({title,url,time,description:postDescription(page,url),date:day(time).split('-').reverse().join('/')});
  }
  if(!posts.length)return null;
  return posts.map(post=>({...post,owner}));
}

function bulletin(posts,now){
  const owners=new Set(posts.map(p=>p.owner));
  const subject=owners.size===1?'da '+posts[0].owner+' de Pirenópolis':'de Pirenópolis';
  const line=p=>p.date+' — '+(owners.size===1?'':p.owner+' · ')+p.title;
  return {
    reply:'Estas são as publicações mais recentes '+subject+'.\n\n'+posts.map(line).join('\n\n'),
    provider:'deepseek',sources:[],
    knowledgeSources:posts.map(({title,url,owner},i)=>({id:'city-noticia-'+i,title,source:owner+' de Pirenópolis — '+url,validUntil:day(now())}))
  };
}

// Fixed public documents only. No query, visitor identity or chat history goes
// to the council, and an incomplete response cannot turn into a membership list.
export function createChamberGuide({now=Date.now,readJson=readCitySourceJson,readBoard=readCouncilBoard,readHome=readJson===readCitySourceJson?readCouncilHome:null}={}){
  const cache=new Map();
  return async (message,history=[])=>{
    const q=councilContext(fold(message),history);
    if(/\b(?:federal|deputados|senado|estadual|outro municipio|camara e cadeia|camera|goiania|anapolis|brasilia)\b/.test(q))return null;
    const result=(title,url,reply)=>({reply,sources:[],provider:'deepseek',knowledgeSources:[{id:'city-camara',title,source:'Câmara Municipal de Pirenópolis — '+url,validUntil:day(now())}]});
    const request=newsRequest(q,history);
    if(request){
      const {origins,index,line}=request;
      const lists=await Promise.all(origins.map(async origin=>{
        let row=cache.get(origin);
        if(!row||row.expires<=now()||row.day!==day(now())){
          row={work:headlines(origin,readJson,now).catch(()=>null),expires:now()+5*60_000,day:day(now())};
          cache.set(origin,row);
        }
        const answer=await row.work;
        if(!answer)row.expires=Math.min(row.expires,now()+30000);
        return answer||[];
      }));
      const posts=lists.flat().sort((a,b)=>b.time-a.time).slice(0,3);
      if(index!==undefined){
        const post=posts.find(p=>line===p.date+' — '+p.title||line===p.date+' — '+p.owner+' · '+p.title);
        if(!post){
          const reply=line?'A lista mudou e não consegui confirmar essa publicação. Quer ver as novidades atuais?':'A lista não tinha essa opção. Qual título você quer conhecer melhor?';
          return {reply,provider:'deepseek',sources:[],knowledgeSources:[]};
        }
        const detail=bulletin([post],now);
        detail.reply=post.title+'\n'+post.owner+' · '+post.date+'\n\n'+(post.description||'A publicação não traz detalhes em texto. Você pode abrir o conteúdo original no link abaixo.');
        return detail;
      }
      if(posts.length){
        if(/\bde hoje\b/.test(q)){
          const current=posts.filter(p=>day(p.time)===day(now()));
          if(current.length)return bulletin(current,now);
          const recent=bulletin(posts.slice(0,1),now);
          recent.reply='Não encontrei uma publicação de hoje. A mais recente que consegui confirmar é de '+posts[0].date+' — '+posts[0].title+' ('+posts[0].owner+').';
          return recent;
        }
        return bulletin(posts,now);
      }
      return {reply:'Não consegui consultar as últimas publicações agora.',provider:'deepseek',sources:[],knowledgeSources:origins.map((origin,i)=>({id:'city-noticias-'+i,title:origin===camara?'Câmara Municipal':'Prefeitura',source:origin+'/',validUntil:day(now())}))};
    }
    const service=services.find(([pattern])=>pattern.test(q));
    if(service){
      const [,title,url,info]=service;
      return result(title,url,info);
    }
    if(/\b(?:pousadas?|hospeda\w*|reservar|restaurantes?|hoteis?|bar|lojas?|perto|proxim[oa]s?)\b/.test(q))return null;
    const council=councilTopic(q);
    if(council&&/\b(?:o que (?:fazem|faz|os vereadores fazem)|funcoes|funcao|atribuicoes|competencias|papel d[oa]s?)\b/.test(q)&&!/\b(?:\d{4}|salarios?|prefeito|mesa diretora|presidente|fizeram)\b/.test(q))
      return result('Funções dos vereadores','https://sapl.pirenopolis.go.leg.br/','Os vereadores representam a população de Pirenópolis, discutem e votam leis municipais e fiscalizam as ações da Prefeitura. Quer conhecer os nomes de quem está na Câmara?');
    if(/\b(?:\d{4}|antig[oa]s?|anteriores?|anterior|historia|primeir[oa]|foi|foram|eram?|eleit[oa]s?|candidat\w*|votos?|votaram|atribuicoes|competencias|funcao|faz|salarios?|ganham?|contatos?|telefones?|partidos?|enderecos?)\b/.test(q))return null;
    const roles=/\bmesa diretora\b|\b(?:preside|presidente|presidencia|vice presidente|vice)\b.*\b(?:camara|legislativo municipal)\b|\bcamara\b.*\b(?:presidente|presidencia|preside)\b/.test(q);
    const members=/\bvereadores\b/.test(q);
    const profile=/\bvereador(?:a)?\b/.test(q)&&!/\b(?:qualquer|salario|quem e o vereador que|trabalho|projetos?|vot\w*)\b/.test(q);
    const topicOnly=/\b(?:sobre|dos|das|conhecer|apresentar|apresente|sabe d[oe]s|fala d[oe]s|conte d[oe]s|quem sao|lista|quais|quantos|nomes?|mostr[ae]|temos|tem)\b/.test(q)
      || /^(?:(?:e |os |e os )?vereadores)(?: atuais)?(?: (?:de |em |da camara (?:de )?)?(?:piri|pirenopolis))?(?: hoje| atuais)?$/.test(q);
    const list=members&&topicOnly&&!/\b(?:aprova\w*|projetos?|vot\w*|gastos?|recebe\w*|comissoes|remuneracao|denunc\w*|mandatos?|assessores?|custa\w*|propostas?|trabalho|fizeram|fazem|noticias|decis\w*|faltas?|sessoes)\b/.test(q);
    if(!roles&&!list&&!profile)return null;
    const title=roles?'Mesa Diretora':'Vereadores',url=roles?camara+'/mesa-diretora/':camara+'/';
    let item=cache.get(url);
    if(!item||item.expires<=now()){
      const work=Promise.resolve().then(async()=>roles
        ? board(await readBoard({timeoutMs:5500}))
        : readRoster(readJson,readHome)
      ).catch(()=>null);
      item={work,expires:now()+15*60_000};
      cache.set(url,item);
    }
    const answer=await item.work;
    if(profile&&!roles){
      const match=answer?.filter(({person,link})=>{
        const alias=fold(new URL(link).pathname.split('/').filter(Boolean).at(-1));
        return [fold(person),alias].some(value=>value.length>=3&&(' '+q+' ').includes(' '+value+' '));
      });
      if(match?.length===1){
        const {person,link}=match[0];
        return result(person,link,person+' integra a Câmara de Pirenópolis. O perfil oficial está no link abaixo.');
      }
      return null;
    }
    if(!answer){
      item.expires=Math.min(item.expires,now()+30000);
      return result(title,url,'Não consegui confirmar a composição atual. Você pode conferir a lista no portal da Câmara de Pirenópolis.');
    }
    if(!roles){
      const count='A Câmara de Pirenópolis lista '+answer.length+' vereadores.';
      return result(title,url,/\bquantos\b/.test(q)?count:count+'\n\n'+answer.map(row=>'• '+row.person).join('\n')+'\n\nQuer saber quem preside a Câmara ou o que os vereadores fazem?');
    }
    if(!/\b(?:mesa diretora|secretario|vice)\b/.test(q)){
      return result(title,url,'Segundo a Câmara de Pirenópolis, quem ocupa a presidência é '+answer.find(row=>/^presidente$/i.test(row.role)).person+'.');
    }
    return result(title,url,'Segundo a Câmara de Pirenópolis, a Mesa Diretora tem a seguinte composição.\n\n'+answer.map(({role,person})=>role+' — '+person).join('\n'));
  };
}

import {load} from 'cheerio';
import {camara,prefeitura,officialPage,readCitySourceJson,readCouncilBoard} from './city-source-http.js';
import {fold} from './city-navigation.js';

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
  const people=new Set();
  for(const row of pages){
    if(!officialPage(row?.link,camara).startsWith(camara+'/vereador/')||typeof row?.title?.rendered!=='string')return null;
    const person=clean(load(row.title.rendered).text());
    if(!name(person)||people.has(person))return null;
    people.add(person);
  }
  return [...people].sort((a,b)=>a.localeCompare(b,'pt-BR'));
}

async function headlines(origin,readJson,now){
  const owner=origin===camara?'Câmara Municipal':'Prefeitura';
  const list=await readJson(origin+'/wp-json/wp/v2/posts?per_page=3&orderby=date&order=desc&_fields=id,title,link,date_gmt',{timeoutMs:5000});
  if(!Array.isArray(list)||list.length>3)return null;
  const posts=[];
  for(const page of list){
    const url=officialPage(page?.link,origin),time=Date.parse(page?.date_gmt+'Z');
    if(!url||!Number.isFinite(time)||time>now()||typeof page.title?.rendered!=='string')continue;
    const title=clean(load(page.title.rendered).text());
    if(!title||title.length>180||/https?:|@|\d{8}/i.test(title))continue;
    posts.push({title,url,date:day(time).split('-').reverse().join('/')});
  }
  if(!posts.length)return null;
  return {
    reply:'Últimas publicações da '+owner+' de Pirenópolis, por data de divulgação.\n\n'+posts.map(p=>p.date+' — '+p.title).join('\n\n'),
    provider:'deepseek',sources:[],
    knowledgeSources:posts.map(({title,url},i)=>({id:'city-noticia-'+i,title,source:owner+' de Pirenópolis — '+url,validUntil:day(now())}))
  };
}

// Fixed public documents only. No query, visitor identity or chat history goes
// to the council, and an incomplete response cannot turn into a membership list.
export function createChamberGuide({now=Date.now,readJson=readCitySourceJson,readBoard=readCouncilBoard}={}){
  const cache=new Map();
  return async message=>{
    const q=fold(message);
    if(/\b(?:federal|deputados|senado|estadual|outro municipio|camara e cadeia|camera|goiania|anapolis|brasilia)\b/.test(q))return null;
    const result=(title,url,reply)=>({reply,sources:[],provider:'deepseek',knowledgeSources:[{id:'city-camara',title,source:'Câmara Municipal de Pirenópolis — '+url,validUntil:day(now())}]});
    const news=/\b(?:noticias|novidades|ultimas publicacoes)\b (?:da |na |do |no )?(camara|prefeitura)(?: municipal)?(?: de (?:piri|pirenopolis))?$/.exec(q);
    if(news){
      const origin=news[1]==='camara'?camara:prefeitura;
      let row=cache.get(origin);
      if(!row||row.expires<=now()||row.day!==day(now())){
        row={work:headlines(origin,readJson,now).catch(()=>null),expires:now()+5*60_000,day:day(now())};
        cache.set(origin,row);
      }
      const answer=await row.work;
      if(answer)return answer;
      row.expires=Math.min(row.expires,now()+30000);
      return {reply:'Não consegui consultar as últimas publicações agora.',provider:'deepseek',sources:[],knowledgeSources:[{id:'city-noticias',title:'Portal oficial',source:origin+'/',validUntil:day(now())}]};
    }
    const service=services.find(([pattern])=>pattern.test(q));
    if(service){
      const [,title,url,info]=service;
      return result(title,url,info);
    }
    if(/\b(?:\d{4}|antig[oa]|anterior|historia|primeir[oa]|foi|foram|era|eleit[oa]s?|candidat\w*|votos?|votaram|atribuicoes|competencias|funcao|faz|salario|ganha|contato|telefone|partido|endereco)\b/.test(q))return null;
    const roles=/\bmesa diretora\b|\b(?:preside|presidente|presidencia|vice presidente)\b.*\b(?:camara|legislativo municipal)\b|\bcamara\b.*\b(?:presidente|presidencia|preside)\b/.test(q);
    const list=/\b(?:quem sao|quais|quantos|lista|nomes?|conhecer)\b.*\bvereadores\b|^vereadores(?: de (?:piri|pirenopolis))?$/.test(q);
    if(!roles&&!list)return null;
    const title=roles?'Mesa Diretora':'Vereadores',url=roles?camara+'/mesa-diretora/':camara+'/';
    let item=cache.get(url);
    if(!item||item.expires<=now()){
      const work=Promise.resolve().then(async()=>roles
        ? board(await readBoard({timeoutMs:5500}))
        : roster(await readJson(camara+'/wp-json/wp/v2/vereador?per_page=50&_fields=title,link',{timeoutMs:5500}))
      ).catch(()=>null);
      item={work,expires:now()+15*60_000};
      cache.set(url,item);
    }
    const answer=await item.work;
    if(!answer){
      item.expires=Math.min(item.expires,now()+30000);
      return result(title,url,'Não consegui confirmar a composição atual. Você pode conferir a lista no portal da Câmara de Pirenópolis.');
    }
    if(!roles){
      const count='A Câmara de Pirenópolis lista '+answer.length+' vereadores.';
      return result(title,url,/\bquantos\b/.test(q)?count:count+'\n\n'+answer.join('\n'));
    }
    if(!/\b(?:mesa diretora|secretario|vice)\b/.test(q)){
      return result(title,url,'Segundo a Câmara de Pirenópolis, quem ocupa a presidência é '+answer.find(row=>/^presidente$/i.test(row.role)).person+'.');
    }
    return result(title,url,'Segundo a Câmara de Pirenópolis, a Mesa Diretora tem a seguinte composição.\n\n'+answer.map(({role,person})=>role+' — '+person).join('\n'));
  };
}

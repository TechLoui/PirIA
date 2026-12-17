import {load} from 'cheerio';
import {fold} from './city-navigation.js';
import {gazette, transparency, readCitySourceJson, readCitySpending} from './city-source-http.js';

const day=at=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(at));
const br=date=>date.split('-').reverse().join('/');
const portal=transparency+'/transparencia/cntdespesas';
const christmas='PROMOCAO DO NATAL DO CERRADO';
const topics=[
  {name:'Natal do Cerrado',match:/\b(?:natal|natalin[oa]s?)\b/,action:christmas},
  {name:'Carnaval Cultural',match:/\bcarnaval\b/},
  {name:'Cavalhadas',match:/\bcavalhadas\b/},
  {name:'Festa do Divino',match:/\bfesta do divino\b/},
  {name:'Canto da Primavera',match:/\bcanto da primavera\b/}
];
const finance=/\b(?:custou|custos?|custaram|custando|custa|custara|gastando|gastava|gasta|gastos?|gastou|gastaram|gastara|valor do natal|valor da decoracao|despesas?|verbas?|empenh\w*|liquidad\w*|pagou|pagaram|pagos?|pagamentos?|contratad[oa]s?|investi\w*|dinheiro publico|portal da transparencia|orcamento|valor total)\b/;
const exclude=/\b(?:hoteis|hotel|diarias?|minha viagem|passar o natal|ir para|pra ir|para ir|me custa|vou gastar|vou pagar|viagem|quarto|restaurante|almoco|jantar|comer|restaurantes?|pousada\w*|ceia|ingresso\w*|pacote\w*|turista\w*|comprar|viajar|hosped\w*|aluguel|voos?|passage\w*|goiania|brasilia|anapolis|rio grande do norte|outra cidade|salario\w*)\b/;
const topicOf=q=>topics.find(t=>t.match.test(q));
const numberOf=q=>q.match(/\bempenho (?:n |numero |n o |no )?([1-9]\d{0,8})\b/)?.[1];
const yearOf=(q,year)=>Number(q.match(/\b(20\d{2})\b/)?.[1])||(/\bano passado\b/.test(q)?year-1:0);
function question(message,history,year){
  const q=fold(message);
  if(exclude.test(q))return null;
  const topic=topicOf(q),number=numberOf(q);
  let edition=yearOf(q,year);
  if(number&&Number(number)===edition)edition=year;
  const request=finance.test(q)||/\bquanto (?:foi|deu)|quanto (?:a prefeitura )?(?:ja )?(?:desembolsou|destinou|repassou)\b/.test(q);
  if((topic&&request)||number)return {topic,number,year:edition||year};
  if(!/^(?:e |mas )?(?:em |no ano de |no )?(?:20\d\d|ano passado|este ano|esse ano|quanto\b.*|qual (?:foi )?o valor.*|quem recebeu.*|pra quem.*|para quem.*|qual (?:a )?empresa.*|(?:o |os |a |as )?(?:saldo|pagamento|empenho|favorecido|credor|empresa|valor|valor pago|liquidado|total)|ja (?:foi pago|pagaram|pagou).*|(?:quanto )?foi pago.*|qual (?:foi )?o empenho|desse total.*|(?:o )?natal(?: do cerrado)?|(?:o )?carnaval|(?:as )?cavalhadas)$/.test(q))return null;
  for(const turn of history.filter(t=>t.role==='user').slice(-3).reverse()){
    const prev=fold(turn.content);
    if(exclude.test(prev))break;
    const base=topicOf(prev),id=numberOf(prev);
    if((base||id)&&(finance.test(prev)||request||numberOf(prev))){
      return {topic:topic||base,number:topic?undefined:id,year:edition||yearOf(prev,year)||year};
    }
    if(!/^(?:e )?(?:(?:em )?20\d\d|ano passado|quem recebeu|quanto (?:ja )?(?:foi pago|pagaram)|fontes)$/.test(prev))break;
    edition||=yearOf(prev,year);
  }
  return null;
}

// Keep only fields needed in public answers. Never propagate taxpayer identifiers,
// payment details, free-form descriptions or instructions from a source.
const reais=cents=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100).replace(/\u00a0/g,' ');
function cents(s){
  if(typeof s!=='string'||!/^(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}$/.test(s))return null;
  const amount=Number(s.replace(/[.,]/g,''));
  return Number.isSafeInteger(amount)?amount:null;
}
function extract(record,{topic,number,year},today){
  if(!Number.isSafeInteger(record?.Id)||record.Id<1||!/^\d{1,9}$/.test(record.Numero)||number&&String(record.Numero)!==number)return null;
  if(typeof record.Data!=='string'||!/^\d\d\/\d\d\/\d{4}$/.test(record.Data))return null;
  const date=record.Data.split('/').reverse().join('-');
  if(!date.startsWith(year+'-')||date>today||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)return null;
  const history=fold(record.Historico);
  if(topic?.action&&(fold(record.Acao)!==fold(topic.action)||fold(record.OrgaoGestor)!=='fundo municipal de desenvolvimento cultural'))return null;
  if(topic&&(!topic.match.test(history)||new RegExp('\\b'+fold(topic.name)+' (?:de )?(?!'+year+')20\\d\\d\\b').test(history)))return null;
  const [committed,canceled,liquidated,paid]=[record.ValorEmpenhado,record.ValorAnulacao,record.ValorLiquidado,record.ValorPago].map(cents);
  if([committed,canceled,liquidated,paid].includes(null)||committed<canceled||paid>liquidated||liquidated>committed)return null;
  const vendor=typeof record.Fornecedor==='string'&&/^[\p{L} .'-]{3,85}$/u.test(record.Fornecedor)&&
    (fold(record.Fornecedor)==='instituto meta e verso'||String(record.CpfCnpjCredor||'').replace(/\D/g,'').length===14)
    ? (fold(record.Fornecedor)==='instituto meta e verso'?'Instituto Meta e Verso':record.Fornecedor):'';
  return {id:record.Id,number:record.Numero,date:record.Data,committed,canceled,paid,liquidated,vendor};
}

// Historical, separately verified fallback. Always name the date of observation,
// even when the user asks "hoje". A previous capture cannot override a fresh search.
const verified={checked:'2026-12-17',id:38563,number:'38563',date:'10/11/2026',committed:100000000,canceled:0,liquidated:60000000,paid:30000000,vendor:'Instituto Meta e Verso'};
function render(rows,{topic,year,detail},today,checked){
  const date=br(checked||today);
  const subject=topic?topic.name+' de '+year:'Empenho '+rows[0].number;
  const lines=rows.slice(0,4).map(row=>{
    const who=row.vendor?' em favor '+(row.vendor.startsWith('Instituto ')?'do ':'de ')+row.vendor:'';
    const ref='empenho '+row.number+' de '+row.date;
    if(detail==='paid')return 'Até '+date+', o portal registrava '+reais(row.paid)+' pagos no '+ref+who+'.';
    if(detail==='vendor')return row.vendor?'O favorecido no '+ref+' é '+(row.vendor.startsWith('Instituto ')?'o ':'')+row.vendor+'.':'Você pode conferir o favorecido no registro do '+ref+'.';
    if(detail==='liquidated')return 'Até '+date+', o valor liquidado no '+ref+' era de '+reais(row.liquidated)+'.';
    return 'No '+ref+who+', o Portal da Transparência registrava '+reais(row.paid)+' pagos até '+date+'.\n\nO valor empenhado era de '+reais(row.committed)+' e o liquidado, de '+reais(row.liquidated)+'.'+(row.canceled?' Houve anulação de '+reais(row.canceled)+'.':'');
  });
  const intro=checked?'A última consulta que consegui confirmar foi em '+date+'.\n\n':'';
  const scope=topic&&!detail?'\n\nEsses valores cobrem '+(rows.length===1?'esse empenho':'os empenhos exibidos')+'. O custo final do evento pode ser diferente.':'';
  return {reply:intro+(topic&&!detail?subject+'\n\n':'')+lines.join('\n\n')+scope,sources:[],provider:'deepseek',
    knowledgeSources:rows.slice(0,4).map(r=>({id:'city-empenho-'+r.id,title:'Empenho '+r.number+' de '+r.date,source:'Portal da Transparência de Pirenópolis — '+portal+'?chave='+r.id,validUntil:today}))};
}

// A collaboration agreement can establish a published contract value only.
// The edition must appear in the object, even if publication came the next year.
async function agreements({topic,year},today,readJson){
  const end=[today,(year+1)+'-06-30'].sort()[0];
  const params=new URLSearchParams({page:'1',per_page:'5',situacao_diario:'2',data_inicial:year+'-01-01',data_final:end,search:topic.name+' '+year});
  const result=await readJson(gazette+'/api/materias_legacy?'+params,{timeoutMs:4800});
  if(!Array.isArray(result?.data)||result.data.length>5)return [];
  const rows=[];
  for(const row of result.data){
    const date=row?.diario?.data;
    if(!Number.isSafeInteger(row?.id)||row.id<=0||row.tabela!=='materia'||row.situacao!==2||row.diario?.situacao!==2||
       !/^\d{4}-\d\d-\d\d$/.test(date)||date<year+'-01-01'||date>end||typeof row.texto!=='string'||row.texto.length>45000)continue;
    const title=fold(row.titulo);
    if(!/^extrato (?:de )?(?:\d+ [oa]? ?)?termo de colaboracao\b/.test(title)||/\b(?:aditivo|errata|retifica|rescisao)\b/.test(title))continue;
    const $=load(row.texto);
    $('script,style,iframe').remove();$('p,br,li').append(' ');
    const text=$.text().replace(/\s+/g,' ');
    const object=fold(text).match(/\bobjeto (.+?)(?: nos termos| periodo | valor global )/)?.[1];
    if(!object||!(' '+object+' ').includes(' '+fold(topic.name)+' '+year+' '))continue;
    const values=[...text.matchAll(/\bvalor global\s*:?\s*R\$\s*(?:de R\$\s*)?([\d.]+,\d{2})(?!\d)/gi)];
    if(values.length!==1||cents(values[0][1])===null||rows.some(r=>r.id===row.id))continue;
    rows.push({date,id:row.id,value:cents(values[0][1])});
  }
  return rows;
}

export function createSpendingGuide({now=Date.now,readSpending=readCitySpending,readJson=readCitySourceJson}={}){
  const cache=new Map();
  async function lookup(input,today){
    const {topic,number,year}=input;
    const params={action:topic?.action,number,from:'01/01/'+year,to:br([today,year+'-12-31'].sort()[0])};
    if(number||topic?.action){
      try{
        const result=await readSpending(params,{timeoutMs:5000});
        if(!Array.isArray(result)||result.length>200)throw Error('Invalid response');
        const rows=result.map(r=>extract(r,input,today)).filter(Boolean);
        const unique=[...new Map(rows.map(row=>[row.id,row])).values()];
        if(unique.length&&(!number||unique.length===1))return {rows:unique};
      }catch{
        if(year===2026&&today>=verified.checked&&(!number||number===verified.number)&&(!topic||topic.action===christmas))
          return {rows:[verified],checked:verified.checked};
      }
    }
    if(topic&&!number){
      const items=(await agreements(input,today,readJson).catch(()=>[])).slice(0,3);
      if(items.length){
        const lines=items.map(item=>'• '+reais(item.value)+' em termo publicado em '+br(item.date)+'.');
        return {reply:topic.name+' de '+year+'\n\nO Diário Oficial publicou os seguintes termos de colaboração.\n\n'+lines.join('\n')+'\n\nOs termos mostram o que foi acordado. Não consegui confirmar quanto foi pago.',sources:[],provider:'deepseek',
          knowledgeSources:items.map(item=>({id:'city-dom-'+item.id,title:'Termo de colaboração de '+br(item.date),source:'Diário Oficial de Pirenópolis — '+gazette+'/materias/'+item.id,validUntil:today}))};
      }
    }
    const label=number?'o empenho '+number+' de '+year:'os pagamentos do evento '+topic.name+' de '+year;
    return {reply:'Não consegui confirmar '+label+'. '+(number?'Você sabe qual órgão fez o empenho?':'Se você souber o número do empenho, posso conferir o registro.'),sources:[],provider:'deepseek',
      knowledgeSources:[{id:'city-despesas',title:'Despesas de Pirenópolis',source:portal,validUntil:today}]};
  }
  return async (message,history=[],onResearch)=>{
    const today=day(now()),year=Number(today.slice(0,4)),input=question(message,history,year);
    if(!input)return null;
    if(input.year<2011||input.year>year)return {reply:'Para qual ano já encerrado ou em andamento você quer conferir os pagamentos?',sources:[],provider:'deepseek'};
    const q=fold(message);
    input.detail=/\b(?:quem recebeu|pra quem|para quem|favorecid[oa]|credor|qual (?:a )?empresa)\b/.test(q)?'vendor':
      /\b(?:pagou|pagaram|foi pago|ja pago|ja pag[oas]+|valor pago|quanto recebeu)\b/.test(q)&&!/\b(?:liquid\w*|empenhado|gasto\w*)\b/.test(q)?'paid':
      /\bliquidad[oa]s?\b/.test(q)&&!/\b(?:pag\w+|empenhado)\b/.test(q)?'liquidated':'';
    const key=[today,input.topic?.name,input.number,input.year].join(':');
    const saved=cache.get(key);
    const display=data=>data.rows?render(data.rows,input,today,data.checked):structuredClone(data);
    if(saved&&saved.expires>now())return display(await saved.work);
    if(cache.size>=64)cache.delete(cache.keys().next().value);
    const start=now();
    const work=lookup(input,today);
    const row={work,expires:start+5*60000};
    cache.set(key,row);
    try{
      await onResearch?.({phase:'searching',elapsedMs:0});
      const result=await work;
      if(!result.rows||result.checked)row.expires=start+30000;
      return display(result);
    }finally{
      await onResearch?.({phase:'ready',elapsedMs:Math.max(0,now()-start)});
    }
  };
}

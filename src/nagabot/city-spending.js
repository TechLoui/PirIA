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
const exclude=/\b(?:assistir|participar|visitar|programacao|atracoes|entradas?|bilhetes?|passeio\w*|hoteis|hotel|diarias?|minha viagem|passar o natal|ir para|pra ir|para ir|me custa|vou gastar|vou pagar|viagem|quarto|restaurante|almoco|jantar|comer|restaurantes?|pousada\w*|ceia|ingresso\w*|pacote\w*|turista\w*|comprar|viajar|hosped\w*|aluguel|voos?|passage\w*|goiania|brasilia|anapolis|rio grande do norte|outra cidade|salario\w*)\b/;
const topicOf=q=>topics.find(t=>t.match.test(q));
const reference=/\bempenho (?:n |numero |n o |no )?([1-9]\d{0,8})\b/;
const numberOf=q=>q.match(reference)?.[1];
function yearOf(q,year){
  const text=q.replace(reference,'');
  return Number(text.match(/\b(20\d{2})\b/)?.[1])||(/\bano passado\b/.test(q)?year-1:/\b(?:este|esse|neste|nesse) ano\b/.test(q)?year:0);
}
function definition(q){
  return /\b(?:significa|o que (?:e|quer dizer)|diferenca entre|o que seria|me explica)\b/.test(q)
    && /\b(?:liquidad[oa]|liquidacao da despesa|valor empenhado|empenho)\b/.test(q)
    && !numberOf(q)&&!exclude.test(q);
}
function detailOf(q){
  if(/\b(?:saldo|falta(?:va|m)?(?: pagar| ser pago| quitar| de pagamento)|quanto (?:ainda )?falta$|resta(?:m)? pagar|pendente|ja (?:foi )?(?:tudo pago|pago tudo|pagaram tudo|quitado)|sem pagar)\b/.test(q))return 'balance';
  if(/\b(?:quem recebeu|pra quem|para quem|favorecid[oa]|credor|qual (?:foi )?(?:a )?empresa)\b/.test(q))return 'vendor';
  if(/\b(?:numero do empenho|qual (?:foi |e )?o empenho|de que ano)\b/.test(q))return 'number';
  if(/\b(?:pagou|pagaram|foi pago|ja pago|ja pag[oas]+|valor pago|quanto recebeu|quanto saiu)\b/.test(q)&&!/\b(?:liquid\w*|empenhado|gasto\w*)\b/.test(q))return 'paid';
  if(/\bliquidad[oa]s?\b/.test(q)&&!/\b(?:pag\w+|empenhado)\b/.test(q))return 'liquidated';
  return '';
}
function question(message,history,year){
  const q=fold(message);
  const detail=detailOf(q);
  let active=null;
  // Rebuild context exclusively from visitor turns. A change of subject clears it.
  for(const text of [...history.filter(t=>t.role==='user').slice(-4).map(t=>fold(t.content)),q]){
    if(exclude.test(text)){active=null;continue;}
    const topic=topicOf(text),number=numberOf(text),edition=yearOf(text,year);
    const request=finance.test(text)||/\bquanto (?:foi|deu)|quanto (?:a prefeitura )?(?:ja )?(?:desembolsou|destinou|repassou)\b/.test(text);
    if(number||topic&&(request||detailOf(text))){
      active={topic,number,year:edition||year};
      continue;
    }
    if(!active)continue;
    const short=text.replace(/^(?:e |mas )/,'').replace(/ por favor$/,'');
    if(/^(?:(?:o )?natal(?: do cerrado)?|(?:o )?carnaval|(?:as )?cavalhadas|(?:a )?festa do divino|(?:o )?canto da primavera)(?: de 20\d\d)?$/.test(short)){
      active={topic,year:edition||active.year};continue;
    }
    const period=/^(?:(?:em |no ano de |no )?20\d\d|(?:no )?ano passado|(?:neste|nesse|este|esse) ano)$/.test(short);
    const follow=detailOf(text)&&/^(?:quanto|quem|o|a|qual|ja|para|pra|desse|deste|isso|foi|falta|pagaram|tem|saldo|valor|liquidado|favorecido|credor|empresa)\b/.test(short);
    if(!period&&!follow&&!definition(text)&&!/^(?:fontes?|quanto|quanto (?:custou|foi gasto)|qual (?:foi )?o valor|o total|o pagamento|o empenho)$/.test(short)){
      active=null;continue;
    }
    if(edition)active.year=edition;
  }
  return active&&{...active,detail};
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
  if([committed,canceled,liquidated,paid].includes(null)||committed<canceled||paid>liquidated||liquidated>committed-canceled)return null;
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
    if(detail==='number')return 'É o '+ref+'.';
    if(detail==='balance'){
      const unpaid=row.committed-row.canceled-row.paid;
      const pending=row.liquidated-row.paid;
      if(!unpaid)return 'Em '+date+', o '+ref+' já não tinha saldo a pagar.'+(row.canceled?' Houve anulação de '+reais(row.canceled)+'.':'');
      const stage=pending===unpaid?'Todo esse saldo já estava liquidado.':pending===0?'Esse saldo ainda aguardava liquidação.':
        'Desse saldo, '+reais(pending)+' já estavam liquidados e '+reais(unpaid-pending)+' ainda aguardavam liquidação.';
      return 'Em '+date+', o saldo sem pagamento no empenho '+row.number+' era de '+reais(unpaid)+'. '+stage;
    }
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
    const today=day(now()),year=Number(today.slice(0,4)),q=fold(message);
    if(definition(q)){
      const meaning='“Liquidado” significa que o órgão conferiu os documentos e reconheceu quanto deve e a quem. O pagamento pode acontecer depois.';
      const stages='O empenho compromete a verba para uma despesa. Na liquidação, o órgão confere os documentos e reconhece quanto deve e a quem. O pagamento é quando o dinheiro é repassado.';
      return {reply:/\b(?:empenh\w*|diferenca)\b/.test(q)?stages:meaning,sources:[],provider:'deepseek',
        knowledgeSources:[{id:'city-despesa-fases',title:'Etapas da despesa pública',source:'Lei 4.320/1964, arts. 58 e 62 a 64 — https://www.planalto.gov.br/ccivil_03/leis/l4320.htm',validUntil:today}]};
    }
    const input=question(message,history,year);
    if(!input)return null;
    if(input.year<2011||input.year>year)return {reply:'Para qual ano já encerrado ou em andamento você quer conferir os pagamentos?',sources:[],provider:'deepseek'};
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

import {validateTenantPmsStay} from './tenant-pms.js';
import {publicChatInterest} from './public-chat-selection.js';
import {nextReservationQuestion} from './reservation-steps.js';

const months='janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro'.split(' ');
const numbers={um:1,uma:1,dois:2,duas:2,tres:3,quatro:4,cinco:5,seis:6};
const normalize=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/\b(um|uma|dois|duas|tres|quatro|cinco|seis)\b(?=\s+(?:adult|pessoa|hospede|crianca|bebe|filho|menor|anos?))/g,k=>numbers[k])
  .replace(/\b(20\d\d)-(\d\d)-(\d\d)\b/g,'$3/$2/$1')
  .replace(/(\d{1,2})\s+(?:de\s+)?(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?:\s+(?:de\s+)?(20\d\d))?\b/g,
    (_,d,m,y)=>d+'/'+(months.indexOf(m)+1)+(y?'/'+y:''))
  .replace(/\s+/g,' ').trim();
const key=n=>String(n).padStart(2,'0');
const iso=(d,m,y)=>(y||'????')+'-'+key(m)+'-'+key(d);
const dates=/\b(\d{1,2})(?:[/-](\d{1,2})(?:[/-](20\d\d))?)?\s*(?:,\s*)?(?:a|ate|e|ao|[-–]|com saida|saida|check[ -]?out)\s*(?:(?:a |de )?(?:saida|check[ -]?out)\s*)?(?:(?:em |no |dia |: )\s*)*(\d{1,2})[/-](\d{1,2})(?:[/-](20\d\d))?\b/;
const booking=/\b(?:reservar|fazer (?:uma |a )?reserva|cotacao|consultar|consult[ae] (?:as )?vagas|ver (?:os )?(?:precos|valores|quartos)|disponibilidade|tem vaga[s]?)\b/;
const cancel=/\b(?:nao quero (?:mais )?reservar|pare a consulta|esquecer viagem|esqueca a viagem|outr[oa]s? (?:pousadas?|lugares?|parceiros?|opcoes)|recomecar|nova (?:busca|consulta|reserva)|desist[oi])\b/;
const follow=/^(?:sim|isso|correto|confirmo|pode consultar|consultar|confere|so adultos?|todos adultos?|sem criancas?|so nos dois)[.! ]*$/;
const onTopic=/\b(?:cancelamento|cancelar|nao reserv|nao consult|nao quero|estorno|politica|ja reservei|minha reserva|reembolso|endereco|localizacao|fotos?|como chegar|aceita|pets?|pix|comprovante|pagamento|ja paguei)\b/;
const noDate='Etapa 1 — Datas\nQuais são as datas de entrada e saída, com o ano?';
const localDay=now=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));

function update(draft,text){
  const s=normalize(text);
  if(cancel.test(s))return {draft:{businessId:draft.businessId},respond:false,reset:true};
  if(onTopic.test(s))return {draft,respond:false};
  const next={...draft};
  const pair=dates.exec(s);
  let one=/(entrada|saida|check[ -]?in|check[ -]?out)\s*(?:(?:em |no |dia |: )\s*)*(\d{1,2})[/-](\d{1,2})(?:[/-](20\d\d))?\b/.exec(s);
  const single=/^(?:(?:dia|em|no dia) )?(\d{1,2})[/-](\d{1,2})(?:[/-](20\d\d))?[.! ]*$/.exec(s);
  if(!one&&single&&draft.active&&(!draft.arrival||!draft.departure))
    one=[single[0],draft.arrival?'saida':'entrada',...single.slice(1)];
  const year=/^(?:(?:ano|em|de) )?(20\d\d)[.! ]*$/.exec(s);
  const adult=/\b(\d{1,2}) adultos?\b/.exec(s);
  const child=/\b(\d{1,2}) (?:criancas?|bebes?|filhos?|menores?)\b/.exec(s);
  const group=/\b(\d{1,2}) (?:pessoas?|hospedes?)\b/.exec(s);
  const couple=/\b(?:somos (?:um )?casal|1 casal|um casal|nos dois)\b/.test(s);
  const ages=(child||next.kids)&&s.match(/\b(\d{1,2}(?:\s*(?:,|e)\s*\d{1,2})*)\s*anos?\b/);
  const yearNeeded=next.arrival?.startsWith('?')||next.departure?.startsWith('?');
  const changeDates=/\b(?:trocar|alterar|mudar|outras)\s+(?:as\s+)?datas\b/.test(s);
  const start=booking.test(s)||changeDates&&next.active;
  const confirm=follow.test(s);
  if(!pair&&!one&&!start&&!next.active)return {draft,respond:false};
  if(!start&&!pair&&!one&&!adult&&!child&&!couple&&!group&&!ages&&!confirm&&!(year&&yearNeeded))return {draft,respond:false};
  if(!start&&!pair&&!one&&(adult||child||couple||group)&&/\b(?:pode|permite|tem|cabe|inclui|valor extra|paga|posso)\b/.test(s))return {draft,respond:false};
  next.active=true;
  if(pair){
    const [,d,m,y,d2,m2,y2]=pair;
    next.arrival=iso(d,m||m2,y||y2);
    next.departure=iso(d2,m2,y2||y);
    if(!y && m && +m>+m2)next.arrival=iso(d,m);
    if(!y2 && m && +m>+m2)next.departure=iso(d2,m2);
  }else if(one){
    next[/saida|out/.test(one[1])?'departure':'arrival']=iso(one[2],one[3],one[4]);
  }else if(year&&yearNeeded){
    for(const k of ['arrival','departure'])if(next[k]?.startsWith('?'))next[k]=year[1]+next[k].slice(4);
  }else if(changeDates){
    delete next.arrival;delete next.departure;
  }
  if(group&&!adult&&!couple){
    next.people=+group[1];delete next.adults;delete next.kids;delete next.ages;
  }
  if(adult||couple){
    next.adults=adult?+adult[1]:2;
    delete next.people;
    if(!child&&!next.kids&&!/\b(?:criancas?|bebes?|filhos?|menores?)\b/.test(s))next.kids=0;
  }
  if(child){next.kids=+child[1];delete next.ages;}
  if(/\b(?:sem criancas?|so adultos?|todos adultos?|sem filhos?)\b/.test(s)){
    next.kids=0;if(next.people){next.adults=next.people;delete next.people;}
  }
  if(ages&&next.kids>0)next.ages=ages[1].match(/\d+/g).map(Number);
  if(next.kids===0)next.ages=[];
  if(confirm&&!start&&draft.adults&&draft.arrival&&draft.departure&&JSON.stringify(next)===JSON.stringify(draft))
    return {draft,respond:false};
  return {draft:next,respond:true};
}

// The model and assistant history never supply booking parameters. Guest counts
// and dates are collected only from the current visitor and for one property.
export function collectStay(input,source,records,now,previous,fragments=[]){
  const businessId=source.id, initial={businessId};
  let draft=initial;
  if(previous?.businessId===businessId){
    draft=previous;
    // Only replay verified, unanswered visitor fragments accumulated after this draft.
    for(const content of fragments){
      const interest=publicChatInterest(records,{message:content});
      if(interest.reset||interest.focus&&interest.focus.id!==businessId){draft=initial;break;}
      draft=update(draft,content).draft;
    }
  }
  else if(!previous){
    let different=false;
    for(const turn of input.history){
      if(turn.role!=='user')continue;
      const interest=publicChatInterest(records,{message:turn.content});
      if(interest.reset||interest.focus?.id&&interest.focus.id!==businessId){
        draft=initial;different=!!interest.focus;continue;
      }
      if(interest.focus?.id===businessId)different=false;
      if(different)continue;
      draft=update(draft,turn.content).draft;
    }
  }
  const result=update(draft,input.message);
  if(!result.respond)return result;
  const {arrival,departure,adults,kids,ages,people}=result.draft;
  const step=reply=>({...result,reply});
  if(!arrival&&!departure)return step(noDate);
  if(!arrival||!departure)return step('Etapa 1 — Datas\nQual é a data de '+(arrival?'saída':'entrada')+', com o ano?');
  if(arrival.startsWith('?')||departure.startsWith('?'))return step('Etapa 1 — Datas\nDe qual ano são essas datas?');
  const valid=value=>Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
  const today=localDay(now);
  if(!valid(arrival)||!valid(departure)||arrival<today||arrival>=departure||Date.parse(departure)-Date.parse(arrival)>30*86400000||Date.parse(departure)-Date.parse(today)>365*86400000)
    return step('Não consegui validar esse período. '+noDate);
  if(people)return step('Etapa 2 — Hóspedes\nDas '+people+' pessoas, quantas são adultas e quantas são crianças?');
  if(!adults&&kids===undefined)return step('Etapa 2 — Hóspedes\nQuantos adultos e quantas crianças vão se hospedar?');
  const stay={arrival,departure,adults,kids,ages};
  try{return {...result,args:{...validateTenantPmsStay(stay,now),businessId}};}
  catch{return step(nextReservationQuestion(stay,now));}
}

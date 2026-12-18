import {fold} from './city-navigation.js';
import {partnerLocalDay} from './partner-metrics.js';

const fields=['requests','whatsapp','errors','quotes','unconfirmed','guarded','flash','reasoning','pro','fallback','latencyMs','tokens','partnerQuestions','referrals','jobs','research','noEvidence','handoffs','bookingSteps'];
const transaction=/\b(?:reserv\w*|vagas?|pag\w*|pix|check in|check out|diarias?|tarifas?|disponibilidade|hospedes?|cpf|cartao|cancel\w*)\b/;

export function reasoningTier({message,city,refs=[],focused,tools=[],model}){
  if(model!=='deepseek-flash'||focused||tools.some(t=>t.function.name!=='pesquisar_pirenopolis'))return 'flash';
  const q=fold(message);
  if(transaction.test(q))return 'flash';
  if(city&&refs.length&&/\b(?:compare|comparacao|diferencas?|diverg\w*|contrad\w*|cronologia|linha do tempo|aprofunde|analise|detalhad\w*|relacao entre|contexto historico)\b/.test(q)){
    const pages=new Set(refs.flatMap(r=>r.source.match(/https:\/\/[^\s]+/g)||[]));
    return pages.size>=2?'pro':'reasoning';
  }
  if(/\b(?:roteiro|itinerario|organize|planej\w*)\b/.test(q)&&/\b(?:dias|manha|tarde|noite|com criancas|sem carro|a pe|mobilidade|orcamento|horas)\b/.test(q))return 'reasoning';
  return 'flash';
}

export const unverifiedCityDate='Não consegui confirmar essa data nas referências oficiais disponíveis. Posso procurar pelo nome do lugar ou do acontecimento.';

// Only inspect final text. Internal model reasoning is never stored or returned.
export function checkReply({reply,city,facts,source,experienceQuote}){
  const t=fold(reply);
  if(/\b(?:sua reserva (?:ja )?(?:foi |esta )?confirmada|reserva confirmada|reservei (?:para|pra|a|o)|pagamento (?:foi )?(?:confirmado|aprovado|recebido)|confirmamos (?:sua|a) reserva)\b/.test(t)
    &&!/\b(?:nao (?:esta |foi )?confirmad|sem (?:a )?reserva confirmada|ainda nao|apos o pagamento|quando (?:a )?sua reserva)\b/.test(t))
    return 'A confirmação depende da conclusão no canal de reserva. Ainda não tenho um comprovante aqui.';
  if(source?.isPartner&&/\b(?:nao (?:consta|aparece|esta|encontrei|localizei|tenho|existe)|nao faz parte)\b.{0,75}\b(?:cadastro|base de dados|lista de parceiros|catalogo|parceiros cadastrados)\b/.test(t)){
    return source.name+' está no guia do PiriTur. '+(source.booking?.availabilityQueryAvailable?'Quer consultar uma estadia ou ver as fotos?':'Quer ver os detalhes ou a localização?');
  }
  if(source?.booking?.availabilityQueryAvailable&&!experienceQuote&&(
    /\b(?:temos|encontrei|ha|tem|garanti) (?:\d+ |uma |duas )?(?:vagas?|quartos? disponiveis|suites? disponiveis|disponibilidade)\b/.test(t)
    ||/R\$\s*\d/i.test(reply)&&/\b(?:diaria|total|noites?|hospedagem|estadia|tarifa|por casal)\b/.test(t)))
    return 'Para confirmar vagas e valores na '+source.name+', preciso consultar o período. Quais são as datas de entrada e saída?';
  if(city&&facts.length){
    const evidence=fold(facts.map(row=>row.content.split('Trecho: ').at(-1)).join(' '));
    const years=t.match(/\b(?:1[5-9]|20)\d{2}\b/g)||[];
    if(years.some(y=>!evidence.split(' ').includes(y)))return unverifiedCityDate;
    const money=value=>[...value.matchAll(/R\$\s*(\d[\d.]*(?:,\d{1,2})?)(?:\s+(milh(?:ão|ões)|mil|bilh(?:ão|ões)))?/giu)]
      .map(([,n,scale])=>Number(n.replaceAll('.','').replace(',','.'))*(scale?scale.toLowerCase()==='mil'?1e3:scale.startsWith('b')?1e9:1e6:1));
    const amounts=money(facts.map(r=>r.content).join(' '));
    if(money(reply).some(value=>!amounts.includes(value)))return 'Não consegui confirmar esse valor nas fontes oficiais consultadas. Posso procurar pelo nome do evento, contrato ou serviço.';

  }
  return '';
}

// Counters only: no text, phone, session ID, guest data or provider secrets.
export function createChatQuality({repository,now=Date.now,env=process.env}){
  const id=()=> 'piria-quality-'+partnerLocalDay(now());
  const cap=Number(env.PIRIA_PRO_DAILY_LIMIT??10);
  const limit=Number.isSafeInteger(cap)&&cap>=0&&cap<=1000?cap:0;
  const counts=row=>Object.fromEntries(fields.map(k=>[k,Number.isSafeInteger(row?.[k])?row[k]:0]));
  return {
    async claim(){
      if(!limit)return false;
      let allowed=false;
      const key=id();
      await repository.updatePlatformCommunicationRecord('settings',key,old=>{
        const used=old?.proClaims||0;
        allowed=Number.isSafeInteger(used)&&used>=0&&used<limit;
        return {...old,id:key,proClaims:allowed?used+1:used};
      });
      return allowed;
    },
    async summary(){
      const key=id(),row=await repository.getPlatformCommunicationRecord('settings',key);
      return {day:key.slice(-10),...counts(row),proClaims:row?.proClaims||0,proLimit:limit};
    },
    wrap(service){
      return {...service,async chat(input,options={}){
        const key=id(),delta=counts(),start=performance.now();
        delta.requests=1;
        delta.whatsapp=options.channel==='whatsapp'?1:0;
        const note=(event,tokens=0)=>{
          if(['flash','reasoning','pro','fallback','guarded'].includes(event))delta[event]++;
          if(Number.isSafeInteger(tokens)&&tokens>=0)delta.tokens+=tokens;
        };
        try{
          const result=await service.chat(input,{...options,note});
          if(result.projectTopic==='day-work')delta.jobs++;
          else if(result.projectTopic==='referral')delta.referrals++;
          else if(['business','lodging','shop','food','integration','trial','details','pricing','signup'].includes(result.projectTopic))delta.partnerQuestions++;
          if(result.research){
            delta.research++;
            if(!result.knowledgeSources?.length)delta.noEvidence++;
          }
          if(result.bookingHandoff)delta.handoffs++;
          if(/^Etapa \d/i.test(result.reply))delta.bookingSteps++;
          if(result.availability?.available||result.experienceQuote?.available)delta.quotes++;
          if(/não (?:consegui|posso|foi possível|confirm|tenho como)/i.test(result.reply))delta.unconfirmed++;
          return result;
        }catch(error){delta.errors++;throw error;}
        finally{
          delta.latencyMs=Math.round(performance.now()-start);
          void Promise.resolve().then(()=>repository.updatePlatformCommunicationRecord('settings',key,old=>{
            const row=counts(old);
            for(const k of fields)row[k]+=delta[k];
            return {id:key,...row,proClaims:old?.proClaims||0};
          })).catch(()=>{});
        }
      }};
    }
  };
}

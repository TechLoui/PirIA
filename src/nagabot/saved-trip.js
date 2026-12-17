import {createHmac} from 'node:crypto';
import {fold} from './city-navigation.js';

const week=7*86400000;
const day=now=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
const printable=date=>date.split('-').reverse().join('/');
const validDate=v=>typeof v==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;

// A saved trip is a single visitor-requested snapshot, never a transcript,
// location, live offer, child's age, credential, checkout link or payment.
export function tripSnapshot(stay,at){
  if(!/^[a-zA-Z0-9_-]{1,128}$/.test(stay?.businessId||''))return null;
  const snapshot={businessId:stay.businessId};
  if(validDate(stay.arrival)&&validDate(stay.departure)&&stay.arrival>=day(at)&&stay.arrival<stay.departure&&Date.parse(stay.departure)-Date.parse(stay.arrival)<=30*86400000){
    snapshot.arrival=stay.arrival;snapshot.departure=stay.departure;
  }
  if(Number.isInteger(stay.adults)&&stay.adults>0&&stay.adults<=30&&Number.isInteger(stay.kids)&&stay.kids>=0&&stay.kids<=10){
    snapshot.adults=stay.adults;snapshot.kids=stay.kids;
  }
  return snapshot;
}

export function createTripStore({db,key,vault,now=Date.now}){
  if(!db||!key||!vault)return null;
  const collection=db.collection('nagabot').doc('main').collection('piriaSavedTrips');
  const ref=phone=>{
    if(!/^\d{10,15}$/.test(phone))throw Error('TRIP_ID_INVALID');
    const id=createHmac('sha256',key).update('piria-trip-v1:'+phone).digest('hex');
    return {doc:collection.doc(id),context:{tenantId:'platform',provider:'visitor-trip',kind:'payments',environment:'production',version:id}};
  };
  return {
    async save(phone,draft){
      const {doc,context}=ref(phone),at=now(),data=tripSnapshot(draft,at);
      if(!data)throw Error('TRIP_INVALID');
      await doc.set({expiresAt:at+week,sealed:vault.seal({data,expiresAt:at+week},context)});
    },
    async read(phone){
      const {doc,context}=ref(phone),row=(await doc.get()).data();
      if(!row||!(row.expiresAt>now()))return null;
      const saved=vault.open(row.sealed,context);
      return saved.expiresAt===row.expiresAt?tripSnapshot(saved.data,now()):null;
    },
    async forget(phone){await ref(phone).doc.delete();},
    async purge(){
      const obsolete=await collection.where('expiresAt','<=',now()).limit(100).get();
      if(!obsolete.size)return;
      // Never delete a trip that was saved again between the scan and cleanup.
      await Promise.allSettled(obsolete.docs.map(doc=>doc.ref.delete({lastUpdateTime:doc.updateTime})));
    }
  };
}

const summary=(row,stay)=>[row.name,stay.arrival&&printable(stay.arrival)+' a '+printable(stay.departure),
  stay.adults&&(stay.adults+' adulto(s) e '+stay.kids+' criança(s)')].filter(Boolean).join(' · ');

export async function tripCommand({store,phone,message,state,getBusiness,now=Date.now}){
  const cmd=fold(message);
  if(!store||!['minha viagem','salvar viagem','salvar 7 dias','retomar viagem','esquecer viagem','apagar viagem'].includes(cmd))return null;
  if(cmd==='minha viagem')return {reply:'Use /salvar viagem para guardar uma estadia por 7 dias, /retomar viagem para voltar ou /esquecer viagem para apagar.'};
  if(cmd==='esquecer viagem'||cmd==='apagar viagem'){
    await store.forget(phone);
    return {clear:true,reply:'Apaguei a viagem salva e limpei o contexto desta conversa. Isso não cancela uma reserva.'};
  }
  if(cmd==='retomar viagem'){
    const saved=await store.read(phone);
    if(!saved)return {reply:'Não encontrei uma viagem salva nos últimos 7 dias. Em qual pousada você quer ficar?'};
    const source=await getBusiness(saved.businessId);
    if(!source||source.id!==saved.businessId||source.category!=='hospedagem'||!source.isPartner||source.commercialVisibleUntil&&Date.parse(source.commercialVisibleUntil)<=now())
      return {reply:'Não consegui confirmar essa pousada no catálogo atual. Quer procurar outra?'};
    return {state:{sources:[source],messages:[],focusedBusinessId:source.id,stay:{...saved,active:true,...(saved.kids===0?{ages:[]}:{})}},
      reply:summary(source,saved)+'\n\nPara conferir as vagas de agora, responda “consultar”. Para apagar, use /esquecer viagem.'};
  }
  const source=state.sources.find(x=>x.id===state.focusedBusinessId&&x.isPartner&&x.category==='hospedagem');
  if(!source)return {reply:'Escolha uma pousada parceira antes de salvar a viagem.'};
  const stay=tripSnapshot(state.stay?.businessId===source.id?state.stay:{businessId:source.id},now());
  const digest=JSON.stringify(stay);
  if(cmd==='salvar 7 dias'&&state.saveRequest?.digest===digest&&state.saveRequest.until>now()){
    await store.save(phone,stay);
    return {state:{...state,saveRequest:null},reply:'Viagem salva por 7 dias neste WhatsApp. Use /retomar viagem ou /esquecer viagem. Nenhuma reserva foi feita.'};
  }
  return {state:{...state,saveRequest:{digest,until:now()+300000}},reply:'Posso guardar estes dados neste WhatsApp por 7 dias?\n\n'+summary(source,stay)+'\n\nIsso substitui a viagem salva. Não guardo a conversa nem sua localização nessa lembrança. Para autorizar, responda “salvar 7 dias”.'};
}

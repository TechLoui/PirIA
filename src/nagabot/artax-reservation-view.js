import {officialArtaxOrigin} from './adapters/artax-content.js';

export function artaxSearchUrl(stay,officialUrl,roomId){
 let origin;try{origin=officialArtaxOrigin(officialUrl);}catch{return '';}
 const validDate=value=>typeof value==='string'&&/^20\d\d-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
 if(!stay||!validDate(stay.arrival)||!validDate(stay.departure)||stay.departure<=stay.arrival||Date.parse(stay.departure)-Date.parse(stay.arrival)>30*86400000||!Number.isInteger(stay.adults)||stay.adults<1||stay.adults>30||!Number.isInteger(stay.kids)||stay.kids<0||stay.kids>10||!Array.isArray(stay.ages)||stay.ages.length!==stay.kids||stay.ages.some(age=>!Number.isInteger(age)||age<0||age>17)||roomId!==undefined&&!/^[1-9]\d{0,17}$/.test(roomId))return '';
 const url=new URL('/search',origin);
 for(const[key,value]of Object.entries({start:stay.arrival,end:stay.departure,adults:stay.adults,kids:stay.kids,pets:0}))url.searchParams.set(key,String(value));
 for(const age of stay.ages)url.searchParams.append('ages[]',String(age));
 if(roomId)url.searchParams.set('room_type_id',roomId);return url.href;
}

// Public navigation only. The Artax search page accepts these fields; room_type_id
// filters the selected category. It does NOT populate the engine's session cart,
// submit guest data, create a booking, issue Pix or prove payment.
export function artaxReservationView(quote, profile = {}) {
  let origin;
  try { origin = officialArtaxOrigin(profile.reservationUrl || profile.website); } catch { return null; }
  if (!quote || quote.provider !== 'artax' || quote.readOnly !== true || quote.currency !== 'BRL' || !Array.isArray(quote.rates)) return null;
  const stay = Object.fromEntries(['arrival','departure','adults','kids','ages'].map(key => [key, quote[key]]));
  const link = roomId => artaxSearchUrl(stay,origin,roomId);
  if(!link())return null;
  const fold = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
  const rates = quote.rates.map(rate => {
    const photo = profile.photos?.find(photo => fold(photo.caption) === fold(rate.roomName));
    let photoUrl = '';
    try { const url = new URL(photo?.url); if (url.protocol === 'https:' && !url.username && !url.password && !url.port) photoUrl = url.href; } catch {}
    return {...rate,reservationUrl:link(rate.roomId),...(photoUrl ? {photo:{url:photoUrl,caption:rate.roomName}} : {})};
  });
  return {provider:'artax',readOnly:true,confirmationMode:'external_motor',currency:'BRL',...stay,nights:quote.nights,
    available:quote.available,rates,totalOffers:quote.totalOffers,checkedAt:quote.checkedAt,expiresAt:quote.expiresAt,
    reservationUrl:link(),handoff:{fields:['dates','guests','room_filter'],guestDataTransferred:false,cartTransferred:false,
      reservationCreated:false,paymentCreated:false,pixAvailable:false,paymentStatus:'not_verified'},
    notice:'Datas e hóspedes seguem preenchidos; a categoria escolhida fica filtrada. No Artax, selecione a quantidade, confira a tarifa, informe seus dados e conclua o pagamento. Esta consulta não cria nem bloqueia uma reserva.'};
}

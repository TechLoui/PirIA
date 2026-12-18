import {artaxReservationView} from './artax-reservation-view.js';

const fold=value=>String(value||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
/** Derive navigation from the verified property and stay, never a model URL. */
export function cityArtaxBooking(source,quote){
 if(!source?.id||source.id!==quote?.businessId||source.isPartner!==true||source.category!=='hospedagem'||source.booking?.confirmationMode!=='external_motor'||quote.provider!=='artax'||quote.readOnly!==true||!Array.isArray(quote.rates))return null;
 if(!/^20\d\d-\d{2}-\d{2}$/.test(quote.arrival)||!/^20\d\d-\d{2}-\d{2}$/.test(quote.departure)||quote.departure<=quote.arrival||!Number.isInteger(quote.adults)||quote.adults<1||!Number.isInteger(quote.kids)||quote.kids<0||!Array.isArray(quote.ages)||quote.ages.length!==quote.kids||quote.ages.some(age=>!Number.isInteger(age)||age<0||age>17))return null;
 return artaxReservationView(quote,{reservationUrl:source.booking.reservationUrl});
}
export function cityRoomChoice(message,rates){
 // Match the whole selection. A question, new dates or a second room need a reply instead.
 if(String(message).includes('?'))return null;
 const selection=fold(message)
   .replace(/ (?:por favor|pfv|prf)$/,'')
   .replace(/ (?:quero (?:reservar )?(?:essa|esta|essa mesmo|essa mesma|essa suite|essa opcao)|vou ficar com essa|pode ser essa)$/,'')
   .replace(/^(?:eu )?(?:quero(?: reservar)?|vou(?: ficar)?(?: com)?|pode ser|prefiro|escolho|reservar|fico com|gostei da|gostei do) /,'');
 if(selection==='quarto')return null;
 const value=selection.replace(/^(?:a |o |na |no )?(?:opcao |suite |acomodacao )?/,'').replace(/ (?:opcao|suite|acomodacao)$/,'');
 const ordinal={primeira:0,primeiro:0,segunda:1,segundo:1,terceira:2,terceiro:2,quarta:3,quarto:3};
 const index=ordinal[value]??(/^[1-4]$/.test(value)?Number(value)-1:undefined);
 if(index!==undefined)return rates[index]||null;
 const exact=rates.find(rate=>fold(rate.roomName)===value);if(exact)return exact;
 if(value.length<4||/^(?:vila|suite|master|premium|quarto|acomodacao)$/.test(value))return null;
 const matches=rates.filter(rate=>` ${fold(rate.roomName)} `.includes(` ${value} `));return matches.length===1?matches[0]:null;
}
export function cityRoomHandoff(source,quote,message){
 const view=cityArtaxBooking(source,quote);if(!view?.available)return null;
 const rate=cityRoomChoice(message,view.rates);if(!rate?.roomId||!rate.reservationUrl||!/^\d+$/.test(rate.roomId))return null;
 const date=value=>value.split('-').reverse().join('/');
 const guests=`${view.adults} ${view.adults===1?'adulto':'adultos'}`+(view.kids?` e ${view.kids} ${view.kids===1?'criança':'crianças'}`:'');
 return `${rate.roomName} · ${source.name}\n${date(view.arrival)} a ${date(view.departure)} · ${guests}\n\nConfira a acomodação e finalize sua reserva aqui.\n${rate.reservationUrl}`;
}

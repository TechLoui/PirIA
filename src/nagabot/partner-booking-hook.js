const fold=value=>String(value||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
/** A next-step invitation, never evidence of availability or a reservation. */
export function partnerBookingHook({input,source,reply,availability,experienceQuote}={}){
 if(!source?.isPartner||availability||experienceQuote)return reply;
 const message=fold(input?.message),answer=fold(reply);
 if(/\b(?:nao quero|nao vou|sem interesse|so (?:quero )?(?:saber|informacao)|apenas informacao|nao (?:preciso|quero) reservar|cancelar|cancelamento|reembolso|reclamacao|obrigad[oa]|tchau|ate logo)\b/.test(message))return reply;
 const recent=(input?.history||[]).slice(-2).some(turn=>turn.role==='assistant'&&/\b(?:qual|quais|para que|pra que|me (?:diga|informe))\b.*\b(?:data|entrada|saida|dia)\b|quer (?:consultar|ver|reservar)/.test(fold(turn.content)));
 if(recent||reply.includes('?')||/\b(?:indisponivel|ainda nao|nao consegui|nao consigo|aguarda|cadastro.*acomodacoes)\b|(?:me diga|me informe|informe).*(?:datas|entrada|saida|periodo)/.test(answer))return reply;
 const booking=source.booking,experience=source.experienceBooking;
 const stay=source.category==='hospedagem'&&(booking?.availabilityQueryAvailable===true||booking?.confirmationMode==='piria_inline'&&booking.bookingEnabled===true)&&(!booking.businessId||booking.businessId===source.id);
 const visit=source.category==='passeios'&&experience?.provider==='vagafogo'&&experience?.businessId===source.id;
 const hook=stay?'Para quais datas você quer consultar a estadia?':visit?'Para qual dia você quer consultar as experiências?':'';
 return hook?reply.trim()+'\n\n'+hook:reply;
}

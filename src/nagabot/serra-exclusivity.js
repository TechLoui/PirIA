const fold=value=>String(value||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
export const exclusiveReply='Neste canal, a Piria atende exclusivamente a Serra do Juá e os serviços da pousada. Posso ajudar com a sua estadia, consultar outras datas ou registrar atendimento com a equipe.';
export function asksForCompetitor(value){
  const s=fold(value);
  const service=/pousad|hote[il]|hotel|hospedag|chale|resort|hostel|airbnb|restauran|bistro|massag|spa\b|alimentacao|bem.estar|lazer|accommodation|lodging|restaurant/;
  const alternative=/outr[oa]s?\b|alternativ|concorrent|concorrenc|fora\b|similar|mesm[oa]s? servicos?|equivalent|other\b|elsewhere|another|compar|melhor que/;
  return service.test(s)&&alternative.test(s);
}
export function hasCompetingRecommendation(value){
  const rest=String(value||'').replace(/(?:pousada\s+)?Serra\s+do\s+Ju[áa]|Forno\s*(?:&|e)\s*Serra/gi,'');
  return /\b(?:[Pp]ousada|[Hh]otel|[Rr]esort|[Hh]ostel|[Cc]halé|[Cc]hale|[Rr]estaurante|[Bb]istrô|[Bb]istro|[Ss]pa)\s+(?:(?:d[aeo]s?|the)\s+)?\p{Lu}/u.test(rest)
    || /(?:recomendo|indico|sugiro|experimente|conheça|visite|reserve|procure).{0,70}\b(?:outr[oa]|concorrent|alternativ)/i.test(fold(rest));
}

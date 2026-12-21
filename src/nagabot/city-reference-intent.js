const fold = value => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const commercial = /\b(?:reservar|hospedar|hospedagem|pousadas?|hoteis?|hotel|tarifas?|diarias?|comprar|lojas?|restaurantes?|cancelamento|reembolso|checkin|checkout)\b|\b(?:onde|lugar (?:para|pra)) (?:ficar|comer|almocar|jantar)\b|\b(?:indique|recomende|procuro|busco)\b/;
const citySubject = /\b(?:cavalhadas?|mascarados?|cucurucus?|(?:carnaval|natal(?: do cerrado)?) programacao|programacao d[oa] (?:carnaval|natal)|festa do divino|pentecostes|matutina|meiapontense|meyapontense|meia ponte|jarbas (?:jayme|jaime)|veiga valle|santa dica|benedita cipriano|elder rocha|esboco historico|familias (?:pirenopolinas|tradicionais)|tombamento|prefeitos?|vereador(?:es|a|as)?|camara municipal|mesa diretora|presidente da camara|preside a camara|legislacao municipal|projetos? de lei|simbolos municipais|politica|gentilico|populacao|quantos habitantes|pedra de pirenopolis|quartzito|indicacao geografica|joias (?:de|em) prata|igreja matriz|igreja do (?:carmo|bonfim)|cine pireneus|teatro sebastiao|casa de camara|parque estadual dos pireneus|apa (?:dos )?pireneus|lagolandia)\b/;
const cityHistory = /\b(?:historia|origem|fundacao|fundou|fundada|surgiu|nome|cultura|tradicoes|patrimonio|livros?|bibliografia|curiosidades)\b.*\b(?:piri|pirenopolis|cidade)\b|\b(?:piri|pirenopolis)\b.*\b(?:historia|origem|cultura|fundada|nome|livros?|tradicoes|patrimonio)\b|\bquem fundou\b/;
const localQuestion = value => /\b(?:piri|pirenopolis)\b/.test(value);
const geography = /\b(?:geografia|hidrografia|relevo|vegetacao|bacias? hidrograficas?|nascentes?|serra dos pireneus|serra dos pirineus|rios da cidade|rio corumba|clima de (?:piri|pirenopolis))\b/;
const overview = /\b(?:sobre|mais d[ea]|conhecer|descreva|como e|me (?:fala|fale|conta|conte) d[ae]) (?:a )?(?:cidade|piri|pirenopolis)(?: em si| em geral| mesmo| um pouco mais| por favor)?$/;
export function localSubject(value) {
  return !commercial.test(value) && (geography.test(value) || overview.test(value) || citySubject.test(value) || cityHistory.test(value) || civic.test(value));
}
const discovery = /\b(?:cachoeiras?|trilhas?|passeios?|experiencias?|roteiros?|lugares|visitar|passear|fazer|comer|bares?|cafes?|servicos?|artesanato|estacionamento)\b/;
// Local public information, including visitors who omit the city name.
// Stay and commerce requests keep their existing catalogue and booking routes.
const civic=/\b(?:cat|feira das artes|museu do divino|teatro de pirenopolis|monumentos?|arquitetura colonial|camara de vereadores|legislativo municipal|plenari[oa] da camara|patrimonio municipal|iptu|issqn|itbi|plano diretor|transporte publico|coleta (?:de lixo|seletiva)|defesa civil|unidade basica de saude|prefeitura|secretaria municipal|biblioteca municipal|museu das cavalhadas|museu de arte sacra|centro de atendimento ao turista|calendario (?:cultural|de eventos)|programacao (?:cultural|d[ao]s? (?:festa|cavalhadas|festival))|festa (?:do divino|de nossa senhora)|canto da primavera|mostra de musica|festival (?:de cinema|gastronomico|de inverno)|rio das almas|ponte do carmo|ponte pensil|ponte (?:de madeira|vermelha)|ecopontos?|reciclagem|pico dos pireneus)\b/;
const publicQuestion=/\b(?:o que (?:voce |vc )?sabe|me (?:fale|conta|conte|fala)|como funciona|pesquis\w*|procur\w*|buscar|descubra|informacoes|novidades|horarios?|eventos?|noticias|quando|que dia|programacao|de onde veio|existe|significa)\b/;
const institutionQuestion=/\b(?:biblioteca|conselho municipal|museu|secretaria de|coleta de|lei municipal|camara de pirenopolis|patrimonio|monumento|feriado|transporte coletivo|prefeitura|plano diretor|rodoviaria|centro historico|festa tradicional|arquivo publico|praca|capela|igreja|casarao|parque municipal|fundacao de|tombamento|ponte|distrito|povoado|estrada|rio|serra dos pireneus)\b/;
const direct = value => !commercial.test(value) && (citySubject.test(value) || cityHistory.test(value) || civic.test(value) || institutionQuestion.test(value)&&publicQuestion.test(value)&&!discovery.test(value) || localQuestion(value) && !discovery.test(value) && (publicQuestion.test(value) || /\b(?:quem|quando|como|porque|por que|qual|quais|onde|o que|conte|explique|pesquise|rio|cerrado|museu|romaria|patrimonio)\b/.test(value)));

const festival=/\b(cavalhadas|festa do divino|canto da primavera|carnaval|natal(?: do cerrado)?)\b/;
const eventFollow=/^(?:e |mas )?(?:quanto (?:custa|e) (?:pra |para )?(?:assistir|a entrada|o ingresso|participar)|tem (?:ingresso|entrada gratuita)|e (?:gratis|gratuito)|quando (?:e|sera|vai ser) a proxima(?: edicao)?|(?:a )?(?:proxima edicao|programacao)|os ingressos)$/;
function festivalQuestion(current,history){
  if(!eventFollow.test(current)&&!festival.test(current))return null;
  let subject=festival.exec(current)?.[1];
  if(!subject){
    for(const turn of history.filter(t=>t.role==='user').slice(-3).reverse()){
      const previous=fold(turn.content);
      if(commercial.test(previous))break;
      subject=festival.exec(previous)?.[1];
      if(subject)break;
      if(!eventFollow.test(previous)&&!/\b(?:mascarados|cucurucus)\b/.test(previous))break;
    }
  }
  if(!subject)return null;
  if(/\b(?:quanto (?:custa|e) (?:pra |para )?(?:assistir|participar|a entrada)|ingressos?|entrada gratuita|e gratis|e gratuito)\b/.test(current))
    return subject+' programação ingressos '+(current.match(/\b20\d\d\b/)?.[0]||'próxima edição');
  if(/\bproxima(?: edicao)?$/.test(current))return subject+' programação próxima edição';
  if(eventFollow.test(current))return subject+' programação';
  return null;
}

// Only visitor turns supply context. Assistant prose cannot establish facts or
// turn an unrelated date/guest count into a history question.
export function cityReferenceIntent({ message = '', history = [] } = {}) {
  const current = fold(message);
  if (/\bserra do jua\b/.test(current) && /\b(?:site|links?|instagram|contato|telefone)\b/.test(current))return {isCityQuestion:false,query:message.slice(0,1000)};
  if (!commercial.test(current) && !/\b(?:rota|como chegar|estadia|onde dormir)\b/.test(current)) {
    if (geography.test(current) && !/\b(?:trilhas?|passeios?|roteiros?)\b/.test(current.replace(/nao quero (?:um )?roteiro/,'').trim()))
      return {isCityQuestion:true,query:message.slice(0,1000)};
    if (overview.test(current) && !/\b(?:negocio|projeto|piritur|pousada|restaurante|parceria|reservas?|o que fazer|fotos? de)\b/.test(current))
      return {isCityQuestion:true,query:'História e geografia de Pirenópolis'};
    if (/^(?:quero conhecer|quero saber mais|me conta mais|e a cidade|e os rios|e a serra)$/.test(current)) {
      const last=history.findLast(turn=>turn.role==='user');
      if(localSubject(fold(last?.content)))return {isCityQuestion:true,query:current==='e os rios'?'Hidrografia de Pirenópolis':current==='e a serra'?'Serra dos Pireneus':last.content.slice(0,1000)};
    }
  }
  const event=!commercial.test(current)&&festivalQuestion(current,history);
  if(event)return {isCityQuestion:true,query:event};
  if (direct(current)) return { isCityQuestion: true, query: message.slice(0, 1000) };
  if (commercial.test(current)||/\b(?:site|link|instagram|contato|telefone|serra do jua)\b/.test(current)) return { isCityQuestion: false, query: message.slice(0, 1000) };
  if(/^(?:e |mas )?(?:os?|as?|qual o|qual a|quais os|quais as|quais foram os|quais foram as)?\s*(?:votacoes|projetos|votos|salarios|partidos|atribuicoes|sessoes|propostas|comissoes|funcoes)(?: d(?:eles|elas))?(?: em \d{4})?$/.test(current)){
    const last=history.findLast(t=>t.role==='user');
    if(/\b(?:vereador(?:es|a|as)?|camara municipal|mesa diretora)\b/.test(fold(last?.content)))
      return {isCityQuestion:true,query:'Vereadores de Pirenópolis '+message.slice(0,900)};
  }
  const continuation = /^(?:e )?\d{3,4}$/.test(current) || /^(?:(?:e|mas) )?(?:por que|porque|quando|quem|como|onde|qual|quais|conte mais|me conte mais|mais detalhes|explique melhor|o que aconteceu|os horarios|a programacao|os eventos|as datas|e verdade|pesquise mais)\b/.test(current) || /\b(?:nessa epoca|nesse ano|essa festa|essa tradicao|esse livro|esse autor|essa familia|ele|ela)\b/.test(current);
  if (continuation) {
    const visitors=[...history].reverse().filter(turn=>turn?.role==='user'&&typeof turn.content==='string').slice(0,3);
    for(const previous of visitors){
      const value=fold(previous.content);
      if(commercial.test(value))break;
      if(direct(value))return { isCityQuestion: true, query: (previous.content.slice(0, 700) + '\n' + message).slice(0, 1000) };
      if(!/^(?:e )?\d{3,4}$/.test(value)&&!/^(?:e |mas )?(?:por que|porque|quando|quem|como|onde|qual|quais|conte mais|me conte mais|mais detalhes|explique melhor|o que aconteceu)\b/.test(value))break;
    }
  }
  return { isCityQuestion: false, query: message.slice(0, 1000) };
}

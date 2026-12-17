const fold = value => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const commercial = /\b(?:reservar|hospedar|hospedagem|pousadas?|hoteis?|hotel|tarifas?|diarias?|comprar|lojas?|restaurantes?|cancelamento|reembolso|checkin|checkout)\b|\bonde (?:ficar|comer|almocar|jantar)\b|\b(?:indique|recomende|procuro|busco)\b/;
const citySubject = /\b(?:cavalhadas?|mascarados?|cucurucus?|festa do divino|pentecostes|matutina|meiapontense|meyapontense|meia ponte|jarbas (?:jayme|jaime)|veiga valle|santa dica|benedita cipriano|elder rocha|esboco historico|familias (?:pirenopolinas|tradicionais)|tombamento|prefeitos?|vereadores?|camara municipal|mesa diretora|presidente da camara|preside a camara|legislacao municipal|projetos? de lei|simbolos municipais|politica|gentilico|populacao|quantos habitantes|pedra de pirenopolis|quartzito|indicacao geografica|joias (?:de|em) prata|igreja matriz|igreja do (?:carmo|bonfim)|cine pireneus|teatro sebastiao|casa de camara|parque estadual dos pireneus|apa (?:dos )?pireneus|lagolandia)\b/;
const cityHistory = /\b(?:historia|origem|fundacao|fundou|fundada|surgiu|nome|cultura|tradicoes|patrimonio|livros?|bibliografia|curiosidades)\b.*\b(?:piri|pirenopolis|cidade)\b|\b(?:piri|pirenopolis)\b.*\b(?:historia|origem|cultura|fundada|nome|livros?|tradicoes|patrimonio)\b|\bquem fundou\b/;
const localQuestion = value => /\b(?:piri|pirenopolis)\b/.test(value);
const discovery = /\b(?:cachoeiras?|trilhas?|passeios?|experiencias?|roteiros?|lugares|visitar|passear|fazer|comer|bares?|cafes?|servicos?|artesanato|estacionamento)\b/;
const direct = value => !commercial.test(value) && (citySubject.test(value) || cityHistory.test(value) || localQuestion(value) && !discovery.test(value) && /\b(?:quem|quando|como|porque|por que|qual|quais|onde|o que|conte|explique|pesquise|rio|cerrado|museu|romaria|patrimonio)\b/.test(value));

// Only visitor turns supply context. Assistant prose cannot establish facts or
// turn an unrelated date/guest count into a history question.
export function cityReferenceIntent({ message = '', history = [] } = {}) {
  const current = fold(message);
  if (direct(current)) return { isCityQuestion: true, query: message.slice(0, 1000) };
  if (commercial.test(current)) return { isCityQuestion: false, query: message.slice(0, 1000) };
  const continuation = /^(?:e )?\d{3,4}$/.test(current) || /^(?:(?:e|mas) )?(?:por que|porque|quando|quem|como|onde|qual|quais|conte mais|me conte mais|mais detalhes|explique melhor|o que aconteceu)\b/.test(current) || /\b(?:nessa epoca|nesse ano|essa festa|essa tradicao|esse livro|esse autor|essa familia|ele|ela)\b/.test(current);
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

import {localSubject} from './city-reference-intent.js';
const fold = value => typeof value === 'string' ? value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
  .replace(/\bpousa+da+s?\b/g, 'pousada').replace(/[^a-z0-9]+/g, ' ').trim() : '';
const canonical = word => ({ casais: 'casal', familias: 'familia', criancas: 'crianca', piscinas: 'piscina', pets: 'pet' })[word] || word;
const tokens = value => [...new Set(fold(value).split(' ').filter(word => word.length >= 3).map(canonical))];
const hints = [
  ['hospedagem', /\b(?:pousad\w*|hote\w*|hosped\w*|acomod\w*|aloj\w*|ficar|dormir|stay|sleep|accommod\w*)\b/],
  ['gastronomia', /\b(?:restaur\w*|comer|comida|cafe\w*|coffee|eat|food|jantar|almoc\w*|cenar|desayun\w*)\b/],
  ['passeios', /\b(?:cachoeir\w*|waterfall\w*|cascad\w*|trilh\w*|nature\w*|naturaleza|passeio\w*|paseo\w*|aventur\w*|experienc\w*)\b/],
  ['compras', /\b(?:artesan\w*|compr\w*|souvenir\w*|shop\w*|loja\w*|tienda\w*)\b/],
  ['servicos', /\b(?:servic\w*|guia\w*|guide\w*|farmac\w*|taxi\w*)\b/],
];
const stopWords = new Set(('para como onde uma uns que quero queria gostaria indique indica indicar recomende recomendar sugestao sugestoes opcoes opcao ' +
  'sobre saber informacoes mais boa bom boas bons melhor melhores piri pirenopolis com por dos das meu minha meus minhas estou vamos somos tenho ' +
  'the and with where what want los las una con puedo qualquer faixa orcamento preco valor tanto faz preferencia').split(' '));
const broadWords = new Set(('casal familia crianca adulto adultos pessoa pessoas dois duas tres bebe filho filhos romantica romantico ' +
  'viagem viajar fim semana feriado cidade manha tarde noite depois hoje amanha').split(' '));
// Dates, quantities and ordinary booking replies are data for the selected
// place. A word such as "dia" must never resolve to "Bradesco Dia&Noite".
const bookingDetailWords = new Set(('dia dias data datas entrada saida check in out checkin checkout chegada partida noite noites hora horas minuto minutos ' +
  'janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro segunda terca quarta quinta sexta sabado domingo feira ' +
  'january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday ' +
  'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre lunes martes miercoles jueves viernes sabado domingo ' +
  'hoje amanha ontem ano anos mes meses proximo proxima seguinte adulto adultos crianca criancas pessoa pessoas hospede hospedes casal casais bebe bebes filho filhos ' +
  'um uma dois duas tres quatro cinco seis sete oito nove dez onze doze treze quatorze catorze quinze dezesseis dezessete dezoito dezenove vinte trinta ' +
  'somos sao ser sera vamos ficar hospedar periodo sem nenhum nenhuma zero sim nao isso certo correto confirmo confirmado confirmar ' +
  'reservar reserva reservas fazer quero gostaria preciso pode podemos ate de do da dos das no na nos nas em e a ao as com para pelo pela ' +
  'pix cartao credito debito pagar pagamento parcelas parcela valor valores obrigado obrigada valeu ok').split(' '));
const bookingAcknowledgements = new Set('sim nao isso certo correto confirmo confirmado confirmar obrigado obrigada valeu ok pode podemos'.split(' '));
export function isBookingDetailMessage(value){
 const words=fold(value).replace(/([a-z])(?=\d)|(\d)(?=[a-z])/g,'$1$2 ').split(' ').filter(Boolean);
 return words.length>0&&words.every(word=>/^\d+$/.test(word)||bookingDetailWords.has(word))
  && words.some(word=>/^\d+$/.test(word)||bookingDetailWords.has(word)&&!bookingAcknowledgements.has(word)&&!shortNameStopWords.has(word)&&!stopWords.has(word));
}
// These describe a type of place, amenity or visitor, rather than a named business.
// A title like "Suíte para Casal" must not become an explicit-name request.
const genericNameWords = new Set(('suite suites quarto quartos casa casas chalé chale chales hostel domiciliar destino exclusivo exclusiva ' +
  'centro historico parque reserva natureza piscina pet estacionamento cafe almoco jantar cultura passeio passeios trilha trilhas cachoeira cachoeiras ' +
  'hospedagem pousada pousadas hotel hoteis restaurante restaurantes gastronomia compras servicos sem nao informacao publico dados informado confirmar').split(' '));
const requestedCategories = query => hints.filter(([, pattern]) => pattern.test(query)).map(([category]) => category);
const baseGenericNameWord = word => stopWords.has(word) || broadWords.has(word) || genericNameWords.has(word) || requestedCategories(word).length > 0;
const genericNameWord = word => /^\d+$/.test(word) || bookingDetailWords.has(word) || baseGenericNameWord(word);
const shortNameStopWords = new Set('as ao de do da di du em eu el en es ha ja la lo na no os ou se so te tu um vc an at be by if in is it of on or to we'.split(' '));

function fullNameWithShortBrand(value) {
  const name = fold(value), words = name.split(' ');
  // Short marks such as JK and O-ho need the complete name as evidence. Never
  // promote a short word on its own or generic room/category descriptions.
  return words.length > 1 && words.some(word => /^[a-z]{2}$/.test(word) && !shortNameStopWords.has(word) && !genericNameWord(word)) ? name : '';
}

function familyRequest(query) {
  const affirmative = query.replace(/\b(?:sem|nao (?:vamos |vou )?(?:levar|temos|tenho)) (?:criancas|filhos|bebe)\b/g, '');
  return /\b(?:familia\w*|crianca\w*|filho\w*|bebe\w*)\b/.test(affirmative);
}

function excludesChildren(query) {
  // Only public affirmative restrictions count. Private tenant policies and
  // missing information never establish whether a property receives children.
  const facts = query.replace(/\bnao (?:e |somos )?(?:exclusiv\w*|somente|apenas) (?:para |a )?(?:casais|casal|adultos)\b/g, '');
  return /\b(?:exclusiv\w*|somente|apenas) (?:para |a )?(?:casais|casal|adultos|maiores de (?:18|dezoito))\b/.test(facts)
    || /\b(?:casais|casal|adultos) (?:apenas|somente|exclusiv\w*)\b/.test(facts)
    || /\b(?:nao (?:aceita\w*|recebe\w*|permite\w*|acomoda\w*) (?:a presenca de )?criancas|sem criancas|adults only|18 mais)\b/.test(facts);
}

const alternativeRequest = message => /\b(?:outr[oa]s?|mais) (?:parceir\w*|pousadas?|hoteis|hospedagens|lugares?|opcoes|opcao|restaurantes?|passeios?)\b|\b(?:nova busca|buscar outros|ver parceiros|mostrar parceiros)\b/.test(fold(message));
const newSearch = message => /\b(?:onde|indique|recomende|procuro|procurando|busco|buscar)\b|\bquero (?:comer|jantar|almocar|conhecer|visitar)\b|\b(?:algum|outro|um) lugar (?:pra|para) (?:comer|almocar|jantar|dormir|ficar)\b/.test(message) && !/\b(?:ai|la|nesse|nessa|neste|nesta)\b/.test(message);

// Interest is a public-record selection, never authority to access private data.
// Only visitor messages establish a name; names in assistant recommendations do not.
export function publicChatInterest(records, input) {
  const places=(Array.isArray(records)?records:[]).filter(record=>record&&typeof record.id==='string'&&typeof record.name==='string');
  const signatures=places.map(record=>({record,signature:tokens(record.name).filter(word=>!genericNameWord(word)&&!shortNameStopWords.has(word)),short:fullNameWithShortBrand(record.name)}));
  const owners=new Map();for(const {signature} of signatures)for(const word of signature)owners.set(word,(owners.get(word)||0)+1);
  const matches=value=>{
    const query=fold(value),words=new Set(tokens(value));
    const found=signatures.filter(({record,signature,short})=>{
      const full=fold(record.name),parts=full.split(' '),literal=parts.length>1&&parts.some(word=>!baseGenericNameWord(word)&&!shortNameStopWords.has(word))&&` ${query} `.includes(` ${full} `);
      return literal||short&&` ${query} `.includes(` ${short} `)||signature.length>0&&(signature.every(word=>words.has(word))&&(signature.length>1||owners.get(signature[0])===1)||signature.some(word=>owners.get(word)===1&&words.has(word)));
    });
    if(found.length===1)return found.map(value=>value.record);
    const partners=found.filter(value=>value.record.isPartner===true);
    // Duplicate directory listings of the same name do not displace its partner.
    if(partners.length===1&&found.every(value=>fold(value.record.name).includes(fold(partners[0].record.name))||tokens(value.record.name).filter(word=>!genericNameWord(word)).join(' ')===partners[0].signature.join(' ')))return[partners[0].record];
    return found.map(value=>value.record);
  };
  const current=isBookingDetailMessage(input?.message)?[]:matches(input?.message),discovery=input?.discoverPartners===true||alternativeRequest(input?.message);
  let previous=places.find(record=>record.id===input?.focusBusinessId)||null;
  if(!previous)for(const turn of [...(Array.isArray(input?.history)?input.history:[])].reverse()){
    if(turn?.role!=='user'||typeof turn.content!=='string')continue;
    if(localSubject(fold(turn.content)))break;
    if(alternativeRequest(turn.content))return{focus:null,reset:true};
    if(isBookingDetailMessage(turn.content))continue;
    const named=matches(turn.content);if(named.length){previous=named.length===1?named[0]:null;break;}
    if(requestedCategories(fold(turn.content)).length&&newSearch(fold(turn.content)))break;
  }
  if(discovery){const origin=previous||(current.length===1?current[0]:null);return{focus:null,reset:true,excludeId:origin?.id||'',category:origin?.category||'',partnersOnly:input?.discoverPartners===true||/\bparceir/.test(fold(input?.message))};}
  if(requestedCategories(fold(input?.message)).length>1)return{focus:null,reset:true};
  if(current.length)return{focus:current.length===1?current[0]:null,reset:current.length>1};
  const categories=requestedCategories(fold(input?.message));
  if(previous&&categories.length&&!categories.includes(previous.category)&&newSearch(fold(input?.message)))return{focus:null,reset:true};
  return{focus:previous,reset:false};
}

/** Select at most six already-projected public records, without consulting tenant data. */
export function selectPublicChatCandidates(records, input) {
  const interest=publicChatInterest(records,input);
  if(interest.focus)return[interest.focus];
  if(interest.reset){input={...input,history:[]};records=records.filter(record=>record.id!==interest.excludeId&&(!interest.partnersOnly||record.isPartner===true));}
  const previousTurns = (input?.history||[]).filter(message => message?.role === 'user' && typeof message.content === 'string');
  const history = previousTurns.slice(previousTurns.findLastIndex(m=>localSubject(fold(m.content)))+1).slice(-2).map(m=>m.content);
  const message = fold(input?.message), currentCategories = requestedCategories(message);
  if(interest.category&&!currentCategories.length)currentCategories.push(interest.category);
  // A short answer inherits the visitor's interests. A new explicit category
  // starts a new request instead of carrying unrelated earlier preferences.
  const previous=history.map(fold),previousCategories=requestedCategories(previous.join(' '));
  if(isBookingDetailMessage(input?.message)&&!currentCategories.length&&!previousCategories.length)return[];
  const clarification=currentCategories.length&&tokens(message).every(genericNameWord)&&(!previousCategories.length||currentCategories.some(c=>previousCategories.includes(c)));
  const context = (currentCategories.length&&!clarification ? [message] : [...previous, message]);
  const query = context.join(' '), requested = currentCategories.length ? currentCategories : requestedCategories(query);
  const words = tokens(query).filter(word => !stopWords.has(word));
  const features = words.filter(word => !broadWords.has(word) && !genericNameWords.has(word) && !requestedCategories(word).length);
  // Amenities are meaningful filters even though they cannot identify a name.
  for (const word of words) if (['piscina', 'pet', 'estacionamento'].includes(word) && !features.includes(word)) features.push(word);
  const contextTokens = context.map(value => new Set(tokens(value)));
  const central = /\b(?:no|na|pelo|do|pelo bairro|perto do|ao redor do) centro\b|\bcentro historico\b/.test(message)
    && !/\b(?:fora|longe|saindo|partindo) d[oae] centro\b|\b(?:zona rural|da cidade ate|do centro ate|do centro para)\b/.test(message);
  const coffee = /\b(?:cafes?|cafeterias?)\b/.test(message) && !/\b(?:almoc\w*|jantar|restaurantes?|comer|comida)\b/.test(message);
  const seen = new Set(), places = [];
  for (const record of Array.isArray(records) ? records : []) {
    if (!record || typeof record.id !== 'string' || seen.has(record.id)) continue;
    // Direct questions about a named business have already resolved above.
    // Do not fill a gap with a rural partner when the person needs the Centro.
    if (central && /\b(?:zona rural|area rural|regiao rural)\b/.test(fold(record.address))) continue;
    if (coffee && record.category==='gastronomia' && !/\b(?:cafes?|cafeterias?|coffee|padarias?)\b/.test(fold([record.name,record.summary,record.visitorInfo,...(record.tags||[])].join(' ')))) continue;
    seen.add(record.id);
    const name = tokens(record.name), tags = tokens(Array.isArray(record.tags) ? record.tags.filter(value => typeof value === 'string').join(' ') : ''), summary = tokens(record.summary);
    places.push({ record, name: new Set(name), tags: new Set(tags), summary: new Set(summary), signature: name.filter(word => !genericNameWord(word)), fullShortName: fullNameWithShortBrand(record.name) });
  }
  const owners = new Map();
  for (const place of places) for (const word of place.signature) owners.set(word, (owners.get(word) || 0) + 1);
  const withChildren = familyRequest(query);
  const ranked = places.map(place => {
    const { record, name, tags, summary, signature, fullShortName } = place;
    // Distinctive tokens support natural abbreviated requests ("Templários",
    // "Vila Rica"); generic category/audience words never identify a place.
    let named = 0;
    contextTokens.forEach((set, index) => {
      const shortNameMatch = fullShortName && ` ${context[index]} `.includes(` ${fullShortName} `);
      const literalName=fold(record.name).split(' ').length>1&&signature.length>0&&` ${context[index]} `.includes(` ${fold(record.name)} `);
      const fullSignature=signature.length>0&&signature.every(word=>set.has(word))&&(signature.length>1||owners.get(signature[0])===1);
      if(shortNameMatch||literalName||fullSignature||signature.some(word=>owners.get(word)===1&&set.has(word)))named=index+1;
      else if(record.isPartner===true&&(!requested.length||requested.includes(record.category))&&signature.some(word=>set.has(word)))named=Math.max(named,index+0.5);
    });
    const score = (requested.includes(record.category) ? 12 : 0) + words.reduce((sum, word) => sum + (name.has(word) ? 6 : 0) + (tags.has(word) ? 4 : 0) + (summary.has(word) ? 2 : 0), 0);
    const featureMatches = features.filter(word => name.has(word) || tags.has(word) || summary.has(word)).length;
    const incompatible = withChildren && record.category === 'hospedagem' && excludesChildren(fold([record.summary, ...(Array.isArray(record.tags) ? record.tags : [])].join(' ')));
    return { record, named, score, featureMatches, incompatible };
  }).filter(item => (item.named || requested.length ? item.named || requested.includes(item.record.category) : item.score > 0) && (!item.incompatible || item.named))
    .sort((a, b) => b.named - a.named || b.featureMatches - a.featureMatches
      || (requested.length ? Number(b.record.isPartner === true) - Number(a.record.isPartner === true) || Number(b.record.booking?.availabilityQueryAvailable === true) - Number(a.record.booking?.availabilityQueryAvailable === true) || b.score - a.score : Number(b.record.isPartner === true) - Number(a.record.isPartner === true) || b.score - a.score)
      || String(a.record.name).localeCompare(String(b.record.name), 'pt-BR') || a.record.id.localeCompare(b.record.id));
  // A partial brand reference resolves among matching active partners. Keep
  // unrelated directory names out of the answer once that reference is clear.
  const first=ranked[0];
  if(first?.record.isPartner===true&&first.named>0&&!Number.isInteger(first.named)&&!first.incompatible&&requested.length<=1){
    return ranked.filter(item=>item.record.isPartner===true&&item.named===first.named&&!item.incompatible).slice(0,6).map(item=>item.record);
  }
  const selected = ranked.length ? [ranked[0].record] : [];
  // Cover each interest before filling remaining slots, so source cards as well
  // as model facts include both a nature outing and lunch, for example.
  for (const category of requested) {
    if (selected.some(record => record.category === category)) continue;
    const match = ranked.find(item => item.record.category === category)?.record;
    if (match && selected.length < 6) selected.push(match);
  }
  for (const { record } of ranked) {
    if (selected.length >= 6) break;
    if (!selected.some(item => item.id === record.id)) selected.push(record);
  }
  return selected;
}

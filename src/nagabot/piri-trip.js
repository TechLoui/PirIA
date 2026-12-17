import {businessCoordinates,coordinates,distanceLabel,fold,travelMode} from './city-navigation.js';
import {roadTrip} from './piri-roads.js';

// Coordinates of public landmarks and town reference points from the same
// OpenStreetMap extract as the graph. No address geocoding of visitors.
const city=(name,latitude,longitude,alias='')=>({name,latitude,longitude,city:true,alias});
const matrix={name:'Matriz de Pirenópolis',latitude:-15.852215,longitude:-48.959015,alias:'matriz|igreja matriz|centro historico|centro de piri|centro de pirenopolis'};
const towns=[
  city('Brasília',-15.793987,-47.8828,'bsb'),city('Goiânia',-16.680882,-49.253269,'gyn'),
  city('Anápolis',-16.333283,-48.952576),city('Aparecida de Goiânia',-16.822677,-49.245255),
  city('Corumbá de Goiás',-15.924418,-48.807629,'corumba'),city('Cocalzinho de Goiás',-15.776285,-48.773043,'cocalzinho'),
  city('Águas Lindas de Goiás',-15.739228,-48.279336,'aguas lindas'),city('Taguatinga',-15.833528,-48.056572),
  city('Jaraguá',-15.752887,-49.334403),city('Ceilândia',-15.817339,-48.104577),
  city('Brazlândia',-15.68089,-48.194262),city('Alexânia',-16.083405,-48.50778),
  city('Abadiânia',-16.194095,-48.706777),city('Trindade',-16.654992,-49.48762),
  city('Nerópolis',-16.406982,-49.219438),city('Goianira',-16.500197,-49.425479),
  city('São Francisco de Goiás',-15.933428,-49.260833),city('Petrolina de Goiás',-16.100578,-49.335907),
  city('Terezópolis de Goiás',-16.483787,-49.09493),city('Lagolândia',-15.621137,-49.025327),
  city('Planalmira',-16.056879,-48.854153)
];
const breaks=[
  {name:'Parque Ipiranga, Anápolis',alias:'parque ipiranga',latitude:-16.334347,longitude:-48.941172,tip:'para caminhar junto aos lagos'},
  {name:'Praça da Matriz, Corumbá de Goiás',alias:'praca da matriz de corumba',latitude:-15.92365,longitude:-48.808234,tip:'para conhecer o centro histórico'},
];
const places=[...towns,...breaks,matrix,
  {name:'Ponte do Carmo',latitude:-15.849728,longitude:-48.958824},
  {name:'Rodoviária de Pirenópolis',latitude:-15.851432,longitude:-48.963369,alias:'rodoviaria'},
  {name:'Museu das Cavalhadas',latitude:-15.852823,longitude:-48.961542},
  {name:'Museu Rodas do Tempo',latitude:-15.851774,longitude:-48.944004},
];
const stopRequest=q=>/\b(onde parar|para parar|uma parada|paradas? (?:no|pelo|na|durante)|pausa (?:no|na)|no caminho|no trajeto|pelo caminho|na estrada)\b/.test(q);
const request=q=>stopRequest(q)||/\b(?:de|entre) [a-z ]+ (?:para|ate|pra) (?:piri|pirenopolis)\b/.test(q)||/\b(rotas?|trajeto|caminho|distancia|quantos km|quantas horas|quanto tempo (?:leva|de viagem|de carro|de |ate )|como (?:ir|chegar|vou)|saindo|vou (?:de|pra|para)|estou indo|viajar de)\b/.test(q)||/\b(?:piri|pirenopolis|goiania|brasilia|anapolis) (?:a|ate|para|pra)\b/.test(q);
const formatTime=seconds=>{const minutes=Math.max(1,Math.round(seconds/60));return minutes>=60?Math.floor(minutes/60)+' h'+(minutes%60?' '+minutes%60+' min':''):minutes+' min';};
function matches(query,entries){
  const q=' '+query+' ',found=[];
  for(const place of entries)for(const s of [fold(place.name),...(place.alias||'').split('|')]){
    if(s.length<3)continue;
    const start=q.indexOf(' '+s+' ');
    if(start>=0)found.push({start,end:start+s.length,place});
  }
  const unique=[];
  for(const r of found.sort((a,b)=>(b.end-b.start)-(a.end-a.start))){
    if(!unique.some(v=>v.place===r.place||r.start<v.end&&r.end>v.start))unique.push(r);
  }
  return unique.sort((a,b)=>a.start-b.start);
}
function mapUrl(a,b,stop,mode){
  const pair=p=>p.latitude+','+p.longitude;
  const params=new URLSearchParams({api:'1',travelmode:mode,destination:pair(b)});
  if(a)params.set('origin',pair(a));
  if(stop)params.set('waypoints',pair(stop));
  return 'https://www.google.com/maps/dir/?'+params;
}
export function routeSummary(a,b,mode,stops=[],specific=false,requireEstimate=false){
  const result=a&&mode==='driving'?roadTrip(a,b,stops):null;
  const title=(a?.name?a.name+' → ':'')+b.name;
  if(!result&&requireEstimate)return '';
  if(!result)return title+'\nConfira o percurso e o tempo no Google Maps. '+mapUrl(a,b,null,mode);
  const stop=result.stops[0];
  const first=title+'\nCerca de '+distanceLabel(result.distanceMeters)+' de carro em '+formatTime(result.durationSeconds)+'.';
  const via=stop?'\nSugestão de parada após '+distanceLabel(stop.before)+': '+stop.place.name+(stop.place.tip?', '+stop.place.tip:'')+'. '+(stop.extra<60?'Acréscimo estimado inferior a 1 min.':'Desvio estimado de '+formatTime(stop.extra)+'.')+' Confira o acesso antes de sair.':specific?'\nAinda não tenho uma parada desse tipo confirmada perto do trajeto.':'';
  return first+via+'\n'+(stop?'Rota com a parada':'Abrir rota')+' no Maps: '+mapUrl(a,b,stop?.place,mode)+'\nEstimativa entre vias próximas, sem trânsito ao vivo ou tempo de parada. © OpenStreetMap '+result.asOf+' · https://www.openstreetmap.org/copyright';
}
// An address in the Centro is not evidence that the business is a sightseeing
// stop. Use the same public walk as the guide before matching catalogue text.
function historicWalk(q,records,missingCoffee=false){
  const centre=/\b(?:centro(?: historico)?|casario|ruas de pedra)\b/.test(q);
  const landmarks=/\bmatriz\b/.test(q)&&/\bponte do carmo\b/.test(q);
  const firstTime=/\bprimeira vez em (?:piri|pirenopolis)\b.*\bpor onde (?:comeco|comecar)\b/.test(q);
  if(!centre&&!landmarks&&!firstTime)return '';
  if(!firstTime&&!/\b(?:a pe|passear|caminh(?:ar|ada)|por onde (?:comeco|comecar)|roteiro|o que (?:visitar|conhecer|ver|fazer))\b/.test(q))return '';
  // Leave specific destinations, access needs, directions and commercial
  // requests with their own handlers, even when the visitor mentions walking.
  const routeQuery=missingCoffee?q.replace(/\b(?:cafes?|cafeterias?|historia)\b/g,' '):q;
  if(request(q)||commercialWalk.test(routeQuery)||/\b(?:nao|evitar|sem|acessivel|acessibilidade|cadeirante|mobilidade|carrinho|distancia|quanto|duracao|horario|fechad[oa]|abert[oa]|historia|origem|brasilia|goiania|anapolis|corumba)\b/.test(routeQuery))return '';
  if(records.some(row=>row.name && (' '+q+' ').includes(' '+fold(row.name)+' ')))return '';
  const reverse=/\bponte do carmo\b.*\bmatriz\b/.test(q);
  return reverse
    ? 'Comece na **Ponte do Carmo**, sobre o Rio das Almas. Depois, siga pelas ruas de pedra até a **Matriz do Rosário**.'
    : 'Eu começaria pela **Matriz do Rosário**. De lá, dá pra passear pelas ruas de pedra do Centro Histórico até a **Ponte do Carmo**, sobre o Rio das Almas.';
}
const commercialWalk=/\b(?:onde ficar|ficar|dormir|hosped\w*|pousadas?|hoteis|hotel|chales?|diarias?|su[ií]tes?|casas?|reserv\w*|valores?|precos?|tarifas?|lojas?|compr\w*|artesanato|guias?|empresas?|servicos?|bares|bar|cafes?|restaurantes?|comer|gastronomia|almoc\w*|jant\w*|lanche|sorvete|cachoeiras?|trilhas?|estacion\w*)\b/;

// Offer the verified walking portion even if there is no suitable café.
export function walkWithoutCafe(message,records){
  const q=fold(message);
  if(!/\b(?:centro|casario|ruas de pedra)\b/.test(q)||!/\b(?:cafes?|cafeterias?)\b/.test(q)||!/\b(?:passear|roteiro|historia|conhecer|por onde comeco)\b/.test(q)||/\b(?:historia (?:da|do|de)|quem|quando|origem)\b/.test(q))return '';
  const walk=historicWalk(q,records,true);
  return walk?walk+'\n\nAinda não consegui confirmar uma cafeteria nesse trecho.':'';
}

export function tripReply({message,history=[],focusBusinessId},records=[],origin){
  let q=fold(message);
  if(!focusBusinessId&&!origin){
    const walk=historicWalk(q,records);
    if(walk)return walk;
  }
  const last=history.findLast(row=>row.role==='user');
  if(stopRequest(q)&&last&&request(fold(last.content))&&!matches(q,towns).length)q=fold(last.content)+' '+q;
  const follow=last&&request(fold(last.content))&&towns.some(t=>[fold(t.name),t.alias].filter(Boolean).includes(q.replace(/^(?:(?:saindo |venho )?de |estou em )/,'')));
  if(follow&&!request(q)){
    const previous=matches(fold(last.content),places.filter(p=>!p.city));
    if(previous.length===1)q+=' ate '+fold(previous[0].place.name);
    if(stopRequest(fold(last.content)))q+=' onde parar no caminho';
  }
  if(coordinates(origin)&&matches(q,places).length===1&&places.some(p=>[fold(p.name),...(p.alias||'').split('|')].includes(q)))q='rota ate '+q;
  if(!request(q)&&!follow)return '';
  if(/\b(?:cancelar|parar de|nao quero|parar o|sair do)\b/.test(q))return '';
  const partners=records.filter(r=>r.isPartner&&r.openingStatus?.status!=='closed'&&businessCoordinates(r)).map(r=>({...businessCoordinates(r),name:r.name,partner:true,category:r.category}));
  const hits=matches(q,[...places,...partners]);
  const explicitPiri=/\b(?:piri|pirenopolis)\b/.test(q);
  const named=hits.map(h=>h.place);
  // Do not silently replace a missing named destination with the city centre.
  if(/\b(?:pousada|hotel|fazenda|restaurante|cachoeira|vagafogo|vila rica|serra do jua)\b/.test(q)&&!named.some(r=>r.partner)&&!stopRequest(q))return '';
  if(!named.length&&!explicitPiri&&!stopRequest(q))return '';
  if(named.length===1&&named[0].city&&!explicitPiri&&!follow&&/\b(?:para|ate|pra)\b/.test(q)&&!stopRequest(q)&&!coordinates(origin))return '';
  if(!named.length&&explicitPiri&&!stopRequest(q)&&/\b(?:piri|pirenopolis) (?:a|ate|para|pra) (?!pe\b|o centro\b)/.test(q))return 'Qual é o destino saindo de Piri? Ainda não identifiquei esse ponto na malha local.';
  if(!named.length&&explicitPiri&&/\b(?:de|saindo de|vindo de) (?!piri\b|pirenopolis\b|carro\b|viagem\b)[a-z]+.*\b(?:ate|para|pra) (?:piri|pirenopolis)\b/.test(q))
    return 'Ainda não tenho o percurso dessa origem na base local. Confira o caminho até a Matriz de Piri no Google Maps: '+mapUrl(null,matrix,null,travelMode(q));
  if(named.length>2)return 'Qual é a origem e qual é o destino? Posso sugerir uma parada entre os dois.';
  if(!named.length&&!explicitPiri&&!/\b(?:como chegar|rota|paradas?|parar)\b/.test(q))return '';
  let [a,b]=named;
  if(!b){
    if(a?.city&&(explicitPiri||follow||/\b(?:saindo|de |estou em|venho|partindo|caminho)\b/.test(q))){
      const p=q.search(/\b(?:piri|pirenopolis)\b/);
      const reverse=p>=0&&p<hits[0].start&& !/\b(?:saindo de|a partir de|vindo de|partindo de|como chegar .+ de)\b/.test(q);
      [a,b]=reverse?[matrix,a]:[a,matrix];
    }else{
      b=a||matrix;
      a=coordinates(origin);
      if(!a&&named[0]?.partner)return '';
      if(!a&&!explicitPiri&&!named.length&&!stopRequest(q))return '';
      if(!a)return 'De onde você vai sair? Pode dizer a cidade, como Goiânia ou Brasília, para calcular a rota até '+b.name+'.';
    }
  }
  const food=/\b(?:comer|almocar|almoco|lanche|cafe|restaurante|jantar)\b/.test(q);
  const fuel=/\b(?:gasolina|abastecer|posto|combustivel)\b/.test(q);
  const stops=/\b(?:sem parada|sem paradas|direto)\b/.test(q)?[]:fuel?partners.filter(r=>r.category==='servicos'&&/\bposto\b/.test(fold(r.name))):food?partners.filter(r=>r.category==='gastronomia'):[...breaks,...partners.filter(r=>['gastronomia','passeios'].includes(r.category))];
  return routeSummary(a,b,travelMode(q),stops,stopRequest(q)||food||fuel);
}

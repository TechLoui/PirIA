import {fold} from './city-navigation.js';

const groups = {
  breakfast: /\b(cafe da manha|desjejum|cafe colonial|brunch)\b/,
  pool: /\b(piscinas?|piscininhas?)\b/,
  entrance: /\b(fachada|fachadas|entrada principal|frente da pousada)\b/,
  reception: /\b(recepcao|lobby)\b/,
  water: /\b(cachoeiras?|quedas? d agua|cascatas?)\b/,
  walk: /\b(trilhas?|caminhadas?)\b/,
  garden: /\b(jardim|jardins|area externa|areas externas|patio|balancos?)\b/,
  bath: /\b(banheiras?|hidro|hidromassagem|jacuzzi)\b/,
  bathroom: /\b(banheiros?|lavabos?)\b/,
  food: /\b(pratos?|comida|refeicoes|almoco|jantar|gastronomia)\b/,
  room: /\b(quartos?|acomodac(?:ao|oes)|suites?|chales?|bangalos?|apartamentos?|dormitorios?|cama|premium|master)\b/,
};
const visual = /\b(fotos?|fotografias?|imagens?|imagem|images?|photos?|pictures?)\b/;
const noPhotos = /\b(sem (?:as )?(?:fotos?|imagens?|imagem)|so (?:por )?texto|apenas texto|nao (?:me )?(?:quero|preciso|mande|manda|envie|envia|mostre|gosto de)(?: (?:mais|ver|de|receber|nenhuma|outra|as|uma))* (?:fotos?|imagens?|imagem))\b/;
const more = /^(?:(?:me )?(?:mostra|mostre|manda|mande|quero|tem|pode mandar|pode mostrar) (?:ver )?)?(?:outra|outras|mais uma|a proxima|mais|proxima)(?: (?:fotos?|imagens?|imagem))?(?: por favor)?$/;
const exclude = /\b(reserv\w*|diarias?|cotacao|datas?|entrada|saida|pagar|paguei|pagamento|pix|cancel\w*|disponib\w*|reembolso|vagas?|tarifas?|valor\w*|precos?|custa|hora\w*|abert\w*|telefone|localizacao|endereco|mapa|distancia|chegar|reclam\w*|problema|ruim|nao|sem|criancas?|adultos?|hospedes?|obrigad\w*|documento|cpf|cnpj|senha|cadastro|codigo)\b/;
export const refusesPhotos = message => noPhotos.test(fold(message));
export const photoRequest = message => visual.test(fold(message)) && !refusesPhotos(message)
  && !/\b(tirar|tirando|fazer|fazendo|permitido|ensaio|postar|excluir|apagar|mandar minhas|enviar minhas|trocar minha|atualizar minhas)\b.*\b(fotos?|fotografias?)\b/.test(fold(message));
export const nextPhoto = message => more.test(fold(message));
export const approvedPhoto = p => p?.provider==='official_website' && p.reviewStatus==='approved' && p.displayAllowed===true
  && typeof p.attribution==='string' && !!p.attribution.trim() && typeof p.url==='string' && /^https:\/\//i.test(p.url);

const genericRoom = new Set('vila villa suite quarto bangalo chale premium master casa pousada hotel com de da do das dos em na no e a o cama casal'.split(' '));
export function photoSelection(business,message) {
  const seen = new Set();
  const photos = (business?.photos||[]).filter(p=>approvedPhoto(p)&&!seen.has(p.url)&&seen.add(p.url));
  const name = fold(business?.name);
  const words = new Set(name.split(' '));
  const query = (' '+fold(message)+' ').replace(' '+name+' ',' ').trim();
  const subject = Object.keys(groups).find(k=>groups[k].test(query));
  const roomLabel = /\b(premium|master)\b/.exec(query)?.[1];
  const matches = photos.map(photo=>{
    const caption = (' '+fold(photo.caption)+' ').replace(' '+name+' ',' ').trim();
    const isRoom = groups.room.test(caption);
    const specific = isRoom && caption.split(' ').some(word=>word.length>2&&!words.has(word)&&!genericRoom.has(word)&&(' '+query+' ').includes(' '+word+' '));
    const grade = roomLabel && isRoom && caption.split(' ').includes(roomLabel);
    const wanted = subject && groups[subject].test(caption);
    return {photo,score:specific?4:grade?3:wanted?2:0};
  });
  const best = Math.max(0,...matches.map(x=>x.score));
  if(subject&&subject!=='room'&&best>=3){
    const specific=matches.filter(x=>x.score===best&&groups[subject].test(fold(x.photo.caption))).map(x=>x.photo);
    return {photos,relevant:specific,subject,matched:specific.length>0};
  }
  const relevant = matches.filter(x=>x.score===best && (best>0||!subject)).map(x=>x.photo);
  return {photos,relevant,subject:best>=3?'room':subject,matched:best>0};
}
export function shouldIllustrate(business,message,reply) {
  const q=fold(message), name=fold(business?.name);
  if(!q||!name||business.isPartner!==true||exclude.test(q)||/\d/.test(q)||photoRequest(q)||refusesPhotos(q))return false;
  if(!reply||/https?:\/\/|\bnão\b|sem informações|etapa \d/i.test(reply)||reply.length>640)return false;
  const short=name.replace(/^(?:pousada|hotel|restaurante|fazenda|parque|cachoeira) /,'');
  const intro=q.replace(/^(?:quero conhecer|quero saber (?:mais )?sobre|(?:me )?(?:fala|fale|conte|conta)(?: mais)? (?:sobre|da|do)|como e) (?:a |o )?/,'');
  if(intro===name||intro===short)return true;
  return photoSelection(business,q).matched && /\b(como (?:e|sao)|mostra|mostre|conhecer|quero ver|me (?:fala|conte)|tem|possui)\b/.test(q);
}
export function photoCaption(business,photo) {
  const internal = /^https:\/\/(?:www\.)?piritur\.com\.br\/painel\/api\/piria\/media\//.test(photo.url);
  const credit=internal?photo.attribution.replace(/\s*·\s*https:\/\/\S+$/,'').trim():photo.attribution;
  const caption=photo.caption?.trim()||business.name;
  const short=fold(business.name).replace(/^(?:pousada|hotel|restaurante) /,'');
  const title=fold(caption).includes(fold(business.name))?caption:
    fold(caption.split('·')[0])===short?[business.name,caption.split('·').slice(1).join('·').trim()].filter(Boolean).join(' · '):business.name+' · '+caption;
  const site=!internal&&photo.sourceUrl&&photo.sourceUrl!==photo.url&&/^https:\/\/[^\s@]+$/.test(photo.sourceUrl)?'\nFonte: '+photo.sourceUrl:'';
  const attribution=credit||photo.attribution;
  return title+'\n'+(/^(?:foto|fonte|cr[eé]ditos?)\s*:/i.test(attribution)?'':'Foto: ')+attribution+site;
}

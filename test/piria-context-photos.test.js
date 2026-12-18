import test from 'node:test';
import assert from 'node:assert/strict';
import {createCityWhatsApp} from '../src/nagabot/city-whatsapp.js';
import {photoSelection,photoRequest,photoCaption,shouldIllustrate} from '../src/nagabot/city-photos.js';
import {mediaIntent,chooseBusinesses} from '../src/nagabot/city-navigation.js';
const images=['Piscina e áreas externas','Vila Aurora Premium','Vila Boa Premium','Café da manhã','Vila Luna Master'].map((caption,i)=>({
  caption,url:'https://piritur.com.br/painel/api/piria/media/vila/'+i,provider:'official_website',displayAllowed:true,reviewStatus:'approved',attribution:'Acervo Vila Rica · Artax · https://example.org/raw.jpg'
}));
const inn={id:'tenant-vila',name:'Pousada Vila Rica',category:'hospedagem',isPartner:true,photos:images,booking:{confirmationMode:'external_motor',reservationUrl:'https://pousada-vila-rica.artaxnet.com/'}};
const quote={businessId:inn.id,provider:'artax',readOnly:true,currency:'BRL',arrival:'2027-01-11',departure:'2027-01-13',adults:2,kids:0,ages:[],available:true,rates:[{roomId:'22',roomName:'Vila Boa Premium'},{roomId:'23',roomName:'Vila Aurora Premium'}]};
function fixture(options={}){
  const sent=[],calls=[],downloads=[];
  const chat=async input=>{
    calls.push(input);
    const availability=input.message.includes('reservar')?quote:undefined;
    return {reply:availability?'Prefere qual suíte?':'A Pousada Vila Rica recebe casais.',sources:[inn],focusedBusinessId:inn.id,availability};
  };
  const adapter=createCityWhatsApp({enabled:true,pilotOnly:false,ambassadors:{receiveTrusted:async()=>({route:'conversation'})},publicChat:{chat},getBusiness:async()=>inn,
    loadPhoto:async photo=>{downloads.push(photo.caption);return Buffer.from('foto')},sendText:async x=>sent.push(x),sendImage:async x=>sent.push(x),...options});
  let n=0;
  return {adapter,sent,calls,downloads,send:(text,phone='5562999998888',live)=>adapter.receive({id:'m'+(++n),phone,text},live)};
}
test('foto do quarto fica na pousada, próxima foto não procura uma rota e fotógrafo não pede mídia',()=>{
  assert.deepEqual(chooseBusinesses('Foto do quarto',[inn]),[inn]);
  assert.equal(mediaIntent('Próxima foto').route,false);
  assert.equal(mediaIntent('Quanto tempo dura o passeio?').route,false);
  assert.equal(photoRequest('preciso de um fotógrafo'),false);
  assert.equal(photoRequest('pode tirar fotos?'),false);
  assert.equal(photoSelection(inn,'Foto do quarto').relevant[0].caption,'Vila Aurora Premium');
  assert.equal(photoSelection(inn,'Quero foto da Luna').relevant[0].caption,'Vila Luna Master');
  assert.deepEqual(photoSelection(inn,'Foto da banheira').relevant,[]);
  assert.deepEqual(photoSelection(inn,'Foto da banheira da Luna Master').relevant,[]);
  assert.equal(photoCaption(inn,{...images[3],caption:'Vila Rica · café da manhã',attribution:'Fonte: Vila Rica'}),'Pousada Vila Rica · café da manhã\nFonte: Vila Rica');
  for(const text of ['Quanto custa a piscina?', 'quero reservar', 'qual o horário do café da manhã?', 'Tem vaga?', 'só texto','Como chegar?']){
    assert.equal(shouldIllustrate(inn,text,'Sim.'),false,text);
  }
});
test('uma foto com legenda na apresentação e mudança de tema, próxima imagem sem nova pergunta ao modelo',async t=>{
  const f=fixture();t.after(()=>f.adapter.close());
  await f.send('Vila Rica');assert.equal(f.sent.length,1);
  assert.match(f.sent[0].caption,/recebe casais/);assert.doesNotMatch(f.sent[0].caption,/https/);
  await f.send('Vila Rica');assert.ok(f.sent[1].text);
  await f.send('Como é o café da manhã?');assert.match(f.sent[2].caption,/Café da manhã/);
  await f.send('Manda foto do quarto');await f.send('mais uma');
  assert.deepEqual(f.downloads,['Piscina e áreas externas','Café da manhã','Vila Aurora Premium','Vila Boa Premium']);
  assert.equal(f.calls.length,3);
  await f.send('foto da banheira');assert.match(f.sent.at(-1).text,/foto autorizada/);
  await f.send('Vila Rica','5562999991111');assert.match(f.sent.at(-1).caption,/Piscina/);
});
test('pedido de texto, foto manual e reserva não se atropelam',async t=>{
  const f=fixture();t.after(()=>f.adapter.close());
  await f.send('Só texto');await f.send('Vila Rica');assert.equal(f.downloads.length,0);
  await f.send('Quero reservar');await f.send('Mostra foto da segunda opção');
  assert.match(f.sent.at(-1).caption,/Aurora/);
  await f.send('Quero a segunda');assert.match(f.sent.at(-1).text,/room_type_id=23/);
  assert.equal(f.downloads.length,1);assert.equal(f.calls.length,3);
});
test('se a imagem falhar, mantém a resposta em texto e a próxima mensagem funciona',async t=>{
  const f=fixture({loadPhoto:async()=>{throw Error('indisponível')}});t.after(()=>f.adapter.close());
  await f.send('Vila Rica');assert.match(f.sent[0].text,/recebe casais/);
  await f.send('Manda foto dela');assert.match(f.sent[1].text,/enviar a foto/);
  await f.send('Quero reservar');assert.match(f.sent[2].text,/suíte/);
});
test('mensagem nova durante o download impede o envio da foto e do texto antigo',async t=>{
  let start,finish;
  const started=new Promise(ok=>{start=ok}), done=new Promise(ok=>{finish=ok});
  const f=fixture({loadPhoto:async()=>{start();await done;return Buffer.from('x')}});t.after(()=>f.adapter.close());
  const older=f.send('Vila Rica');await started;
  const latest=f.send('Quero reservar');finish();await Promise.all([older,latest]);
  assert.equal(f.sent.length,1);assert.match(f.sent[0].text,/suíte/);
});

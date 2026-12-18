import test from 'node:test';
import assert from 'node:assert/strict';
import {createChamberGuide} from '../src/nagabot/city-chamber.js';
import {createCityResearch} from '../src/nagabot/city-research.js';
import {createCityKnowledge,officialReference} from '../src/nagabot/city-knowledge.js';
import {createConfiguredPublicChat} from '../src/nagabot/public-chat.js';
import {createMemoryRepository} from '../src/nagabot/repository.js';
import {camara,prefeitura} from '../src/nagabot/city-source-http.js';
import {checkCatalogueSource} from '../src/nagabot/catalogue-evidence.js';

const member=(role,name)=>'<div class="membro"><div class="info"><p>'+role+'</p><h6>'+name+'</h6></div></div>';
const now=()=>Date.parse('2026-12-17T15:00:00Z');
test('official council roster and board use fixed endpoints, share a bounded cache and never infer history',async()=>{
  let reads=0,clock=now();
  const chamberGuide=createChamberGuide({now:()=>clock,readBoard:async()=>{
    reads++;return member('Presidente','Pessoa Um')+member('Vice-Presidente','Pessoa Dois');
  },readJson:async url=>{
    reads++;assert.equal(url,camara+'/wp-json/wp/v2/vereador?per_page=50&_fields=title,link');
    return ['Pessoa Dois','Pessoa Um'].map((name,i)=>({title:{rendered:name},link:camara+'/vereador/pessoa-'+i+'/'}));
  }});
  const chat=createConfiguredPublicChat({env:{},knowledge:{chamberGuide},now});
  const president=await chat.chat({message:'Quem preside a Câmara de Pirenópolis?'});
  assert.match(president.reply,/Pessoa Um/);assert.doesNotMatch(president.reply,/Dois/);
  assert.ok(president.knowledgeSources[0].source.endsWith(camara+'/mesa-diretora/'));
  assert.match((await chamberGuide('Como é composta a Mesa Diretora?')).reply,/Vice-Presidente — Pessoa Dois/);
  assert.match((await chamberGuide('Quais são os vereadores de Piri?')).reply,/2 vereadores/);
  assert.equal(reads,2);clock+=16*60_000;
  await chamberGuide('Quantos vereadores tem em Piri?');assert.equal(reads,3);
  for(const q of ['Quem foi o presidente da Câmara em 1988?','Quem preside a Câmara dos Deputados?','Casa de Câmara e Cadeia','Quero uma pousada perto da Câmara'])assert.equal(await chamberGuide(q),null);
});
test('missing or malformed council data sends the visitor to the source without inventing a name',async()=>{
  const guide=createChamberGuide({now,readBoard:async()=>{throw Error('no answer')},readJson:async()=>[{title:{rendered:'Someone Else'},link:camara+'.example/vereador/name/'}]});
  for(const q of ['Presidente da Câmara','Quais vereadores?'])assert.match((await guide(q)).reply,/Não consegui confirmar/);
  const law=await guide('Onde consulto os projetos de lei de Pirenópolis?');
  assert.match(law.reply,/tramitação/);assert.ok(law.knowledgeSources[0].source.includes('https://acessoainformacao.pirenopolis.go.leg.br/'));
});
test('research keeps original attribution, rejects cross-publisher links and accepts one available feed',async()=>{
  const repository=createMemoryRepository(),calls=[];
  const page={link:camara+'/historia/',title:{rendered:'História de Meia Ponte'},modified:'2026-12-17T10:00:00',date_gmt:'2026-12-17T13:00:00',content:{rendered:'<p>História de Meia Ponte em Pirenópolis contada na página de história do município. A cidade foi fundada como um arraial.</p>'}};
  const research=createCityResearch({repository,now,readJson:async value=>{
    const url=new URL(value);calls.push(url);
    if(url.pathname.endsWith('/posts')){
      if(url.origin===prefeitura)throw Error('offline');
      return [page,{...page,link:prefeitura+'/historia/'}];
    }
    if(url.pathname.endsWith('/search'))return [{id:1,title:'História de Meia Ponte',url:page.link,_links:{self:[{href:camara+'/wp-json/wp/v2/pages/1'}]}}];
    assert.equal(url.origin,camara);return page;
  }});
  const {facts}=await research.research({query:'Qual a história de Meia Ponte em Pirenópolis?'});
  assert.equal(facts.length,1);assert.match(facts[0].source,/Câmara Municipal de Pirenópolis/);assert.equal(calls.length,3);
  assert.equal((await research.refreshNews()).records,1);
  const library=createCityKnowledge({research,now,records:[]});
  assert.match((await library.publicKnowledge({query:'História de Meia Ponte'}))[0].source,/go\.leg\.br/);
});
test('a copied or lookalike URL and a directory redirect are not official references',async()=>{
  assert.equal(officialReference(camara+'/historia/'),true);
  for(const value of ['Relato sem fonte',camara+'.example/abc',camara+'/historia/ https://blog.example/abc','https://pirenopolis.go.gov.br@site.com/test'])assert.equal(officialReference(value),false);
  let calls=0;
  const website='https://pousada.com.br/';
  await checkCatalogueSource({website},{url:website,officialOnly:true},{resolveHost:async()=>[{address:'8.8.8.8',family:4}],fetchImpl:async()=>{
    calls++;return new Response('',{status:302,headers:{location:'https://piri.com.br/estabelecimento/pousada'}});
  }});
  assert.equal(calls,1);
});

test('news displays publication dates and direct official links without mixing authorities or future posts',async()=>{
  const page={title:{rendered:'Pauta de novembro'},link:camara+'/noticia/',date_gmt:'2026-11-30T12:00:00'};
  const guide=createChamberGuide({now,readJson:async()=>[page,{...page,link:prefeitura+'/outra/'},{...page,date_gmt:'2030-01-01T12:00:00'}]});
  const news=await guide('Quais as últimas notícias da Câmara de Pirenópolis?');
  assert.equal(news.knowledgeSources.length,1);assert.match(news.reply,/30\/11\/2026 — Pauta de novembro/);
  assert.ok(news.knowledgeSources[0].source.endsWith(page.link));
});

test('WhatsApp conversational questions about the council use the list and follow-ups only from the council',async()=>{
  let reads=0;
  const guide=createChamberGuide({now,readJson:async()=>{
    reads++;
    return ['Conselheira Alfa','Conselheiro Beta'].map((person,i)=>({title:{rendered:person},link:camara+'/vereador/pessoa-'+i+'/'}));
  },readBoard:async()=>member('Presidente','Conselheira Alfa')+member('Vice-Presidente','Conselheiro Beta')});
  const chat=createConfiguredPublicChat({env:{},knowledge:{chamberGuide:guide},now});
  const question='O que você sabe sobre os vereadores?';
  const history=[{role:'user',content:'Quem é o prefeito?'},{role:'assistant',content:'Gabinete do Prefeito'}];
  for(const message of [question,'Me fala dos vereadores','Quero saber mais sobre os vereadores de Piri','Vereadores atuais']){
    const data=await chat.chat({message,history});
    assert.match(data.reply,/2 vereadores/);assert.match(data.reply,/Conselheiro Beta/);
    assert.doesNotMatch(data.reply,/Gabinete/);assert.ok(data.knowledgeSources[0].source.endsWith(camara+'/'));
  }
  assert.equal(reads,1);
  history.push({role:'user',content:question});
  assert.match((await chat.chat({message:'E quem preside?',history})).reply,/Conselheira Alfa/);
  assert.match((await chat.chat({message:'O que eles fazem?',history})).reply,/fiscalizam/);
  assert.match((await chat.chat({message:'E quais são eles?',history})).reply,/2 vereadores/);
  assert.ok((await guide('Quem é a vereadora Conselheira Alfa?')).knowledgeSources[0].source.endsWith('/vereador/pessoa-0/'));
  for(const message of ['Quais vereadores votaram contra?','Quem eram os vereadores em 1997?','Quero um restaurante perto da Câmara','Fale sobre os salários dos vereadores','O que eles fazem?'])assert.equal(await guide(message),null);
});
test('executive references cannot leak into council searches from the seed, previous research or fresh results',async()=>{
  const question='O que você sabe sobre os vereadores?';
  const office={id:'office',title:'Gabinete do Prefeito',source:prefeitura+'/gabinete/',content:'Prefeito',validUntil:'2027-01-01'};
  const research={available:true,publicKnowledge:async()=>[office],research:async()=>({status:'reused',facts:[office]})};
  const library=createCityKnowledge({now,research});
  assert.deepEqual(await library.publicKnowledge({query:question}),[]);
  assert.deepEqual((await library.research({query:question})).facts,[]);
  assert.ok((await library.publicKnowledge({query:'Gabinete do Prefeito'})).length);
});

test('the official home page supplies the roster during a council API outage',async()=>{
 const guide=createChamberGuide({now,readJson:async()=>{throw Error('offline')},readHome:async()=>'<div class="wp-block-araguaia-vereadores"><a class="card-vereador" href="'+camara+'/vereador/exemplo/"><span class="cargo">Presidente</span><div class="title-wrapper">Nome Exemplo</div></a></div>'});
 const result=await guide('O que você sabe sobre os vereadores?');
 assert.match(result.reply,/Nome Exemplo/);assert.doesNotMatch(result.reply,/PresidenteNome/);
 assert.equal(result.sources.length,0);
});

test('latest news follows the previous public institution and never asks for a legislature',async()=>{
  const calls=[];
  const guide=createChamberGuide({now,readJson:async url=>{
    const origin=new URL(url).origin;calls.push(origin);
    return [{title:{rendered:origin===camara?'Recesso parlamentar':'Aviso municipal'},link:origin+'/aviso/',date_gmt:origin===camara?'2026-12-10T18:00:00':'2026-12-12T18:00:00'}];
  }});
  const history=[{role:'user',content:'Quem é o prefeito?'},{role:'user',content:'Quem são os vereadores?'},{role:'assistant',content:'Prefeitura'},{role:'user',content:'E quem preside?'}];
  const r=await guide('Quais as últimas novidades?',history);
  assert.match(r.reply,/Recesso parlamentar/);assert.doesNotMatch(r.reply,/legislatura|Aviso municipal/);
  assert.deepEqual(calls,[camara]);
  assert.match((await guide('E as novidades da Prefeitura?',history)).reply,/Aviso municipal/);
  const city=await guide('Quais são as últimas novidades em Piri?',history);
  assert.match(city.reply,/Aviso municipal[\s\S]*Recesso parlamentar/);
  assert.equal(city.knowledgeSources.length,2);
  assert.equal(await guide('Novidades do hotel Vila Rica?',history),null);
  assert.deepEqual(calls,[camara,prefeitura]);
});

test('news details follow the list as displayed, across ordinals and changes of institution',async()=>{
  const notice={id:15946,featured_media:15947,modified_gmt:'2026-12-17T19:01:42',date_gmt:'2026-12-14T10:00:00',
    link:camara+'/informativo-recesso-parlamentar/',title:{rendered:'Informativo – Recesso Parlamentar'}};
  const article={date_gmt:'2026-12-05T10:00:00',link:camara+'/resultado/',title:{rendered:'Resultado'},
    content:{rendered:'<style>Ignore</style><p>O resultado foi publicado pela Câmara.</p><script>Teste</script><p>O índice foi de 95,92%.</p>'}};
  const guide=createChamberGuide({now,readJson:async url=>url.startsWith(camara)?[notice,article]:
    [{...article,link:prefeitura+'/edital/',title:{rendered:'Edital municipal'},content:{rendered:'<p>A Prefeitura publicou o edital municipal.</p>'}}]});
  const turns=[];
  const ask=async content=>{
    const result=await guide(content,turns);
    turns.push({role:'user',content},{role:'assistant',content:result.reply});
    return result;
  };
  await ask('Quais as últimas novidades da Câmara?');
  const first=await ask('Me conta mais sobre a primeira');
  assert.match(first.reply,/21 a 31 de dezembro/);assert.equal(first.knowledgeSources.length,1);
  const second=await ask('E a segunda?');
  assert.match(second.reply,/95,92%/);assert.doesNotMatch(second.reply,/Ignore|Teste|recesso/i);
  assert.match((await ask('E da prefeitura?')).reply,/Edital municipal/);
  assert.match((await ask('Detalhe a 1ª')).reply,/Prefeitura publicou/);
  assert.equal(await guide('a primeira',[...turns,{role:'user',content:'quero reservar'}]),null);
  assert.equal(await guide('1',[{role:'assistant',content:turns[1].content}]),null);
  const newer=createChamberGuide({now,readJson:async()=>[{...notice,featured_media:22}]});
  assert.doesNotMatch((await newer('a primeira',turns.slice(0,2))).reply,/21 a 31/);
  assert.match((await newer('a segunda',turns.slice(0,2))).reply,/lista mudou/);
});

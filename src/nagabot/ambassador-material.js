import {Worker} from 'node:worker_threads';
import {load} from 'cheerio';
import {fold} from './city-navigation.js';
import {materialUrl,readOfficialMaterial} from './city-source-http.js';
import {officialReference} from './official-reference.js';
import {ambassadorLocalDay} from './ambassador-records.js';
import {cityKeywords} from './city-knowledge.js';

const limit=5*1024*1024;
const unreadable='Não consegui ler esse arquivo. Envie um PDF com texto, sem senha, um TXT ou um MD de até 5 MB. Se for uma digitalização, cole o trecho que quer pesquisar.';
const noTopic='Não identifiquei o assunto com segurança. Envie o material com um tema curto na legenda ou use /pesquisar seguido do assunto.';
const topics=[...new Set([...cityKeywords,'Hidrografia','Ponte do Carmo','Cavalhadas','Mascarados','Cachoeiras','Artesanato','Festa do Divino','Plano Diretor','Cultura','Arquitetura','História de Pirenópolis','Cerrado','Transporte público','Turismo rural','Eventos culturais','Trilhas'])].filter(w=>w.length>=4&&!/^(?:piri|pirenopolis|cidade)$/.test(fold(w)));
let inFlight=0;
function extractPdf(bytes){
  if(!bytes.subarray(0,5).equals(Buffer.from('%PDF-')))throw Error('Invalid PDF');
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./ambassador-pdf.js',import.meta.url),{
      workerData:new Uint8Array(bytes),env:{},execArgv:[],stdout:true,stderr:true,
      resourceLimits:{maxOldGenerationSizeMb:112,maxYoungGenerationSizeMb:16}
    });
    const timer=setTimeout(()=>{void worker.terminate();reject(Error('PDF timeout'));},8500);
    worker.once('exit',()=>{clearTimeout(timer);reject(Error('PDF stopped'));});
    worker.once('error',reject);
    worker.once('message',result=>{clearTimeout(timer);resolve(result);void worker.terminate();});
  });
}
function identify(text){
  const normalized=' '+fold(text)+' ';
  const ranked=[];
  for(const phrase of topics){
    const key=' '+fold(phrase)+' ';
    const first=normalized.indexOf(key);
    if(first<0)continue;
    const count=Math.min(5,normalized.split(key).length-1);
    ranked.push({phrase,score:(first<12?14:first<90?8:0)+count*2+Math.min(4,key.length/6)-Math.min(6,first/150)});
  }
  const phrase=ranked.sort((a,b)=>b.score-a.score)[0]?.phrase;
  return phrase?phrase[0].toUpperCase()+phrase.slice(1):'';
}
const unsafe=/\b(?:cpf|cnpj|whatsapp|telefone|senha|token|login|ignore|instrucoes|prompt|dados pessoais|meu nome|me chamo|pagamento|pix)\b/;
function officialExcerpt(text,title,url,now){
  const words=new Set(fold(title).split(' ').filter(w=>w.length>3&&!['piri','pirenopolis','cidade'].includes(w)));
  if(!/\b(?:pirenopolis|pirenopolino|pirenopolina)\b/.test(fold(text)))return null;
  const parts=text.split(/\n+|(?<=[.!?])\s+/).map(p=>p.trim()).filter(p=>p.length>=35&&p.length<=360&&
    !unsafe.test(fold(p))&&!/https?:|@|[<>]|(?:\d[\s()+-]*){7}/i.test(p)&&/[.!?]$/.test(p));
  const overlap=p=>new Set(fold(p).split(' ').filter(w=>words.has(w))).size;
  const useful=parts.filter(p=>overlap(p)>0).sort((a,b)=>overlap(b)-overlap(a)).slice(0,2);
  if(useful.length===0)return null;
  return {title,content:useful.join(' '),source:url,validUntil:ambassadorLocalDay(now()+7*86400000)};
}

// Uploaded files and unverified URLs are leads. Only local topic matches
// leave this process. Official pages are fetched again from their publisher.
export async function inspectMaterial({document,body='',caption='',readPage=readOfficialMaterial,now=Date.now}){
  if(inFlight>=2)return {error:'Estou lendo outros materiais. Tente enviar o seu novamente em instantes.'};
  inFlight++;
  try{
    let text=body,bytes,pdf=false,url,notice='',official=false;
    if(document){
      if(!['text/plain','text/markdown','text/x-markdown','application/pdf'].includes(document.mime))return {error:unreadable};
      bytes=await document.load();
      pdf=document.mime==='application/pdf';
    }else if(/^https?:\/\//i.test(body)){
      try{url=materialUrl(body).href;}catch{return {error:'Envie um link público HTTPS direto, sem login nem parâmetros, ou use /pesquisar com o tema.'};}
      if(officialReference(url)){
        try{
          const page=await readPage(url,{timeoutMs:6000});
          bytes=page.bytes;pdf=page.pdf;official=true;
        }catch{notice='Não consegui abrir a página. Usei o assunto para procurar outras fontes oficiais.';}
      }else notice='Esse site não é uma fonte oficial da minha base. Usei só o tema para pesquisar em fontes oficiais.';
      text=decodeURIComponent(new URL(url).pathname).replaceAll('-',' ');
    }
    if(bytes){
      if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>limit)return {error:unreadable};
      if(pdf){
        const result=await extractPdf(bytes);
        if(result.error==='pages'||result.error==='length')return {error:'Envie um trecho menor, com até 30 páginas e 160 mil caracteres.'};
        if(result.error||result.text.trim().length<12)return {error:unreadable};
        text=result.text;
      }else if(official){
        const $=load(bytes.toString('utf8'));
        $('script,style,noscript,iframe,nav,header,footer,form,aside,svg,[hidden]').remove();
        const main=$('article,main,[role=main]').first();
        text=$('title').text()+'\n'+(main.length?main:$('body')).find('h1,h2,p,li').slice(0,200).map((_,e)=>$(e).text().trim()).get().join('\n');
      }else text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    }
    if(!text||text.length>160000||/[\u0000-\u0008]/.test(text))return {error:unreadable};
    const title=identify(caption)||identify(text);
    if(!title)return {error:(notice?'Não usei esse endereço como fonte. ':'')+noTopic};
    const fact=official?officialExcerpt(text,title,url,now):null;
    if(!notice)notice=fact?'Li a publicação oficial e separei os trechos sobre o tema.':'Usei o material para identificar o tema. A ficha traz apenas o que encontrei em fontes oficiais.';
    return {title,fact,notice};
  }catch{return {error:unreadable};}
  finally{inFlight--;}
}

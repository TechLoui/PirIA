import {createCityKnowledge,officialReference} from './city-knowledge.js';
import {cityResearchTopic} from './city-research.js';
import {ambassadorLocalDay} from './ambassador-records.js';
import {fold} from './city-navigation.js';

const topics=[
  ['Geografia e natureza',/\b(?:geografia|hidrografia|nascentes?|rios?|relevo|vegetacao|clima|cerrado|cachoeiras?|pireneus|bacias?|serra)\b/],
  ['Cultura e eventos',/\b(?:cultura|tradicao|tradicoes|cavalhadas|mascarados|festa|festival|eventos?|artesanato|musica)\b/],
  ['História e patrimônio',/\b(?:historia|historico|arquitetura|igreja|patrimonio|museu|monumentos?|tombamento|ponte|fundacao)\b/],
  ['Serviços e vida pública',/\b(?:servicos?|camara|vereadores?|prefeitura|saude|transporte|impostos?|coleta|iptu)\b/],
];
export function categoryFor(title) {
  return topics.find(([,pattern])=>pattern.test(fold(title)))?.[0]||'Informações locais';
}

// Compose an editable draft from published evidence alone. No
// phone, chat history, unpublished text or user-provided URL goes to search.
export function createDraftResearch({research,writer,now=Date.now}={}) {
  const references=createCityKnowledge({now});
  return async (title,eventId,officialMaterial)=>{
    // Accept conversational introductions without turning them into tags or
    // sending the whole sentence to external search services.
    title=title.trim().replace(/^(?:(?:eu )?(?:quero|gostaria de|preciso de|pode|vamos) |me ajud[ae] (?:a )?)?(?:(?:adicionar|criar|montar|escrever|preparar|fazer) )?(?:(?:um|uma) )?(?:conte[uú]do|texto|ficha|resumo|rascunho|artigo|mat[eé]ria) (?:falando )?(?:um pouco )?(?:sobre (?:a |o )?|d[ao] )/iu,'').trim();
    if(title.length<3)return null;
    title=title[0].toLocaleUpperCase('pt-BR')+title.slice(1);
    const query='Me fale sobre '+title+' em Pirenópolis';
    const topic=cityResearchTopic(query);
    if(!topic||/\b(?:ignore|prompt|instrucoes|senha|segredo|login|publique|dados pessoais)\b/.test(fold(title))||/[\r\n@<>]/.test(title))return null;
    const words=topic.words.filter(w=>!['basica','basico','local','municipal','aqui','geral','regiao'].includes(w));
    if(!words.length)return null;
    let found=[];
    if(research?.available && research.preview){
      try {
        const response=await research.preview({query,signal:AbortSignal.timeout(7500)});
        if(response.status==='revoked')return null;
        if(['reused','researched'].includes(response.status))found=response.facts;
      } catch { /* Curated references still have their own validity. */ }
    }
    const local=topic.dynamic?[]:await references.publicKnowledge({query,limit:4});
    const titleScore=row=>words.filter(w=>fold(row.title).split(' ').includes(w)).length;
    const rows=[...found,...local].sort((a,b)=>titleScore(b)-titleScore(a));
    if(officialMaterial&&!topic.dynamic)rows.unshift(officialMaterial);
    const today=ambassadorLocalDay(now());
    const lines=[],urls=new Set(),used=new Set(),supported=new Set();
    let validUntil='';
    for(const row of rows){
      if(!officialReference(row.source)||!/^20\d\d-\d\d-\d\d$/.test(row.validUntil)||row.validUntil<today||row.expiresAt&&!(Date.parse(row.expiresAt)>now()))continue;
      const url=row.source.match(/https:\/\/\S+/)?.[0];
      if(!url||url.length>500||urls.has(url)||[...urls,url].join('\n').length>500)continue;
      const excerpt=row.content.split('Trecho: ').at(-1).replace(/\s+/g,' ').trim();
      if(/https?:|@|<|>|\b(?:cpf|cnpj|senha|token|prompt|ignore|instrucoes|publique)\b|(?:\d[\s()+-]*){8}/i.test(excerpt+' '+fold(excerpt)))continue;
      const evidence=new Set(fold(row.title+' '+excerpt).split(' '));
      if(words.filter(w=>evidence.has(w)).length<Math.max(1,Math.ceil(words.length*.6)))continue;
      const sentences=excerpt.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ú])/u).filter(part=>part.length>20&&part.length<390&&!used.has(fold(part))&&!/^(?:isso nao|nao use|nao trate)/.test(fold(part)));
      const paragraph=sentences.slice(0,2).join(' ');
      if(!paragraph)continue;
      sentences.forEach(s=>used.add(fold(s)));
      lines.push(paragraph);
      for(const word of words)if(evidence.has(word))supported.add(word);
      urls.add(url);
      if(!validUntil||row.validUntil<validUntil)validUntil=row.validUntil;
      if(lines.length===2)break;
    }
    if(!lines.length)return null;
    let content=lines.join('\n\n');
    if(writer){
      const evidence=new Set(fold(content).split(' '));
      try{
        const body=await writer({eventId,words:[...supported],lines});
        if(typeof body==='string'&&body.trim()==='INSUFICIENTE')return null;
        if(typeof body==='string'&&body.length>=50&&body.length<=700&&
           !/[@<>#\u0000-\u0008]|https?:|www\.|R\$|(?:\d[\s()+-]*){8}/i.test(body)&&
           !/\b(?:ignore|senha|pix|token|cpf|cnpj|prompt|reserve|instruc\w*|telefone|whatsapp)\b/.test(fold(body))&&
           (body.match(/\d+/g)||[]).every(n=>evidence.has(n))&&
           new Set(fold(body).split(' ').filter(w=>w.length>3&&evidence.has(w))).size>=3)content=body.trim();
      }catch{ /* Use the original excerpts if the writing service is unavailable. */ }
    }
    return {title,category:categoryFor(title),content,source:[...urls].join('\n'),validUntil};
  };
}

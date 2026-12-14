const fold=value=>String(value||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
const century = value => { let number=0,previous=0;const roman={I:1,V:5,X:10,L:50,C:100,D:500,M:1000};for(const char of [...value.toUpperCase()].reverse()){const digit=roman[char];if(!digit)return null;number+=digit<previous?-digit:digit;previous=Math.max(previous,digit);}return number>=1&&number<=30?number:null; };
const dates=excerpt=>[...excerpt.matchAll(/s[eé]culo\s+([IVXLCDM]+)\b/gi)].map(match=>century(match[1])).filter(Boolean);

/** A narrow chronology check, not a truth classifier. Conflicting centuries
 * and actions outside an explicitly stated lifespan stay out of model facts.
 * Preserve the source URL and explain omissions instead of choosing a date. */
export function consistentCitySources(facts) {
  const unsafe=new Set(),lives=[];
  for(const fact of facts){
    const life=/\([^)]{0,110}?(\d{4})\s*[—–-][^)]{0,110}?(\d{4})\)/.exec(fact.excerpt);
    if(life&&Number(life[1])<Number(life[2])&&Number(life[2])-Number(life[1])<=120)lives.push({name:fold(fact.title),birth:Number(life[1]),death:Number(life[2])});
  }
  for(const fact of facts){
    const centuries=dates(fact.excerpt),text=fold(fact.excerpt);
    if(!centuries.length)continue;
    if(lives.some(life=>text.includes(life.name)&&/\b(?:construid\w*|construiu|fundad\w*|fundou|criad\w*|criou)\b/.test(text)&&centuries.some(value=>value*100<life.birth||(value-1)*100+1>life.death)))unsafe.add(fact);
    const same=facts.filter(other=>other!==fact&&fold(other.title)===fold(fact.title));
    if(same.some(other=>dates(other.excerpt).some(value=>!centuries.includes(value)))){unsafe.add(fact);for(const other of same)unsafe.add(other);}
  }
  return facts.map(fact=>unsafe.has(fact)?{...fact,excerpt:fact.excerpt.replace(/(?:\bdo\s+)?s[eé]culo\s+[IVXLCDM]+\b/gi,'[data omitida por inconsistência entre referências]'),sourceNote:'A data de construção não foi confirmada: há divergência entre fontes ou incompatibilidade com a vida do autor atribuído. O trecho tem uma omissão sinalizada; não reintroduza nem escolha uma data.'}:fact);
}

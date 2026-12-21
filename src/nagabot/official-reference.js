// City material must cite identifiable public institutions. A volunteer's
// approval alone does not establish official provenance.
const institutions=new Set(['pirenopolis.go.gov.br','pirenopolis.go.leg.br','turismo.pirenopolis.go.gov.br','acervo.bn.gov.br','www.gov.br','portal.iphan.gov.br','www.tjgo.jus.br','sme.goiania.go.gov.br','goias.gov.br','www.ibge.gov.br']);
export function officialReference(value){
  const links=String(value||'').match(/https?:\/\/[^\s]+/gi)||[];
  return links.length>0&&links.every(link=>{
    try {
      const url=new URL(link);
      return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&institutions.has(url.hostname)&&url.pathname!=='/';
    } catch {return false;}
  });
}

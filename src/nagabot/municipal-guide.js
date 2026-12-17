import {readFileSync} from 'node:fs';
import {fold} from './city-navigation.js';

const registry = JSON.parse(readFileSync(new URL('../../data/pirenopolis/establishment-counts.json',import.meta.url)));
const city = 'https://pirenopolis.go.gov.br/';
const forms = city+'formularios-para-servidor/';
const treasury = city+'estrutura/secretaria-municipal-de-economia-gestao-e-planejamento/';
const guide = [
  [/\balvara\b.*\b(temporada|evento|funcionamento|documentos)\b|\b(temporada|evento|documentos)\b.*\balvara\b/, 'Alvarás', 'A Prefeitura disponibiliza listas de documentos para alvará de casa de temporada, funcionamento e eventos. Escolha a lista da sua atividade.', forms],
  [/\b(cadastrar|cadastro|cadastramento)\b.*\biptu\b/, 'Cadastro de IPTU', 'Consulte a lista de documentos para cadastramento de IPTU.', forms],
  [/\biptu\b/, 'IPTU', 'Para emitir a guia do IPTU de Pirenópolis, use a página de emissão da Prefeitura.', 'https://pirenopolis.centi.com.br/servicos/emiteiptu'],
  [/\b(itbi|cancelamento de nota fiscal|cancelar nota fiscal)\b/, 'Requerimentos municipais', 'A Prefeitura publica listas de documentos para exclusão de guia de ITBI e cancelamento de nota fiscal eletrônica. Para emissão de ITBI, confirme o procedimento com a Secretaria de Economia.', forms],
  [/\b(iss|issqn|imposto sobre servicos)\b/, 'ISSQN', 'A Prefeitura indica esta consulta de débitos para o ISSQN municipal.', 'https://pirenopolis.sigep.com.br/portal/company/search-debit.jsf'],
  [/\balvaras?\b/, 'Taxa de alvará', 'Consulte a taxa de alvará pelo serviço da Prefeitura de Pirenópolis.', 'https://pirenopolis.sigep.com.br/portal/company/lisence-company-search.jsf'],
  [/\b(nfs e|nfse|nota fiscal eletronica|nota fiscal de servicos|emitir nota fiscal)\b/, 'Nota fiscal', 'A Prefeitura de Pirenópolis direciona a emissão de nota eletrônica ao Portal de Serviços. Confirme o emissor aplicável ao seu regime.', 'https://go.centi.com.br/pirenopolis/portalservicos/#/login'],
  [/\b(certidao negativa|cnd municipal)\b/, 'Certidões', 'A emissão de certidão negativa municipal fica no portal da Prefeitura.', 'https://pirenopolis.centi.com.br/servicos/certidaonegativa'],
  [/\b(tributacao|tributos|aliquota|impostos?|codigo tributario|divida ativa|secretaria de economia)\b/, 'Tributação municipal', 'A Secretaria Municipal de Economia, Gestão e Planejamento cuida da arrecadação e da política tributária de Pirenópolis. Posso indicar os serviços de IPTU, ISSQN, ITBI, alvará, nota fiscal e certidões.', treasury],
];
const result=(reply,id,title,source,validUntil)=>({reply,sources:[],provider:'deepseek',knowledgeSources:[{id:'city-'+id,title,source,validUntil}]});
export function municipalReply(message,now){
  const q=fold(message);
  if(/\b(?:brasilia|goiania|anapolis|outro municipio|de outro estado)\b/.test(q)&&! /\b(?:piri|pirenopolis)\b/.test(q))return null;
  if(/\b(?:quantos|quantas|total de|numero de)\b/.test(q)&&/\bcadastur\b/.test(q)&&/\b(?:estabelecimentos|atividades|registros|empresas|cnpjs)\b/.test(q)){
    const total=registry.cadastur.reduce((n,r)=>n+r.registros,0);
    return result('No terceiro trimestre de 2026, encontrei '+total+' registros em '+registry.cadastur.length+' categorias do Cadastur em Pirenópolis. Uma empresa pode ter várias atividades. No cruzamento com novembro de 2026, identifiquei '+registry.comCadastur+' CNPJs ativos.','cadastur','Ministério do Turismo · Cadastur','https://www.gov.br/turismo/pt-br/acesso-a-informacao/dados-abertos/prestadores-de-servicos-turisticos-cadastur','2027-03-17');
  }
  if(/\b(?:quantos|quantas|total de|numero de)\s+(?:cnpjs?|estabelecimentos|empresas)\b/.test(q)&&! /\b(?:parceiros|parceiras|cadastur|piritur|piria|setor|bairro|gastronomia|hospedagem|hoteis|restaurantes)\b/.test(q)){
    const month=new Date(registry.competencia+'-01T12:00:00Z').toLocaleDateString('pt-BR',{year:'numeric',month:'long',timeZone:'UTC'});
    return result('No recorte de '+month+', Pirenópolis tinha '+registry.ativos.toLocaleString('pt-BR')+' estabelecimentos com CNPJ ativo, incluindo matrizes e filiais. Esse cadastro inclui outros tipos de organização e não confirma quantas lojas estão abertas hoje.','cnpj','Receita Federal via Transformaí · '+month,'https://huggingface.co/datasets/transformai/cnpj','2027-03-17');
  }
  const item=guide.find(([pattern])=>pattern.test(q));
  if(!item)return null;
  const [,title,info,url]=item;
  const sensitive=/\b(aliquota|taxa|valor|quanto|calcular|pagar|prazo|vence|vencimento|isencao|desconto|obrigatorio|multa|devo|percentual|impostos?)\b/.test(q);
  const expired=now>=Date.parse('2027-03-18T03:00:00Z');
  const msg=expired?'Preciso reconferir o serviço de '+title+'. Consulte a Prefeitura de Pirenópolis.':info;
  const caveat=sensitive?' Para confirmar valores, prazos ou enquadramento, consulte a Secretaria de Economia ou seu contador.':'';
  return result(msg+caveat+'\n'+(expired?city:url)+'\nInforme dados pessoais apenas no canal oficial.','tributos',title,expired?city:(url.startsWith(city)?url:city),'2027-03-17');
}

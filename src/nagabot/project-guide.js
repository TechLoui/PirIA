import {partnerEnrollmentIntent,partnerPricingText,partnerSignupText,trialQuestion,trialAnswer} from './partner-offer.js';
import {fold} from './city-navigation.js';
import {localSubject} from './city-reference-intent.js';

// Public product explanations. These are not merchant answers, booking requests,
// or evidence for the city knowledge base.
const intro = 'Sou a PirIA, a assistente do PiriTur em Pirenópolis.';
const city = 'Junto histórias, cultura e serviços de Piri numa conversa. Quem pergunta pelas Cavalhadas pode conhecer os mascarados, descobrir o artesanato local e planejar uma visita. Moradores também podem contribuir com informações para revisão e encontrar vagas de diária.';
const visitor = 'Posso montar um roteiro no seu ritmo, indicar onde comer e ficar, mostrar fotos e orientar o caminho. Se a pousada tiver consulta integrada, verifico as opções para suas datas.';
const business = 'Quando alguém procura o que você oferece, posso apresentar seu negócio com fotos, horários e localização. Sua equipe mantém as informações atualizadas no painel e pode publicar vagas de diária.';
const lodging = 'Posso apresentar os quartos da sua pousada, explicar as regras e perguntar as datas e o número de hóspedes. Com o sistema conectado, consulto vagas e tarifas. A confirmação depende do canal de reserva de cada pousada.';
const trial = 'Depois da revisão, você pode testar por 15 dias sem cobrança automática.';
const answers = {
  overview:intro+' Ajudo quem visita a montar roteiros, conhecer a cultura local e encontrar lugares para comer e ficar. Também apresento os negócios da cidade a quem procura o que eles oferecem.\n\nVocê quer conhecer Piri ou divulgar seu negócio?',
  full:intro+'\n\nPara a cidade, reúno referências de história, cultura e serviços. Moradores podem colaborar com informações para revisão e buscar diárias.\n\nPara quem visita, combino roteiros, fotos, caminhos e sugestões de acordo com o tempo e o perfil da viagem.\n\nPara empresas, mostro produtos, horários e diferenciais. Para pousadas, também posso consultar vagas e tarifas quando há conexão com o sistema de reservas.\n\nQual parte você quer conhecer melhor?',
  city:city+'\n\nQuer conhecer uma história de Piri ou saber como colaborar?',
  visitor:visitor+'\n\nQuanto tempo você vai ter em Piri?',
  business:business+' '+trial+'\n\nQual é o ramo do seu negócio?',
  lodging:lodging+'\n\nQual sistema de reservas vocês usam hoje?',
  shop:'Se alguém procura uma lembrança de Piri, posso mostrar o que a sua loja produz, fotos das peças, horários e como chegar. '+trial+'\n\nQuais peças você gostaria de destacar?',
  food:'Posso apresentar seu cardápio, faixa de preços, horários e opções para diferentes restrições alimentares, conforme as informações da sua equipe. '+trial+'\n\nQual é o prato que melhor representa a casa?',
  integration:'No Artax, posso consultar tarifas e vagas nas pousadas com a conexão habilitada. Para concluir a reserva, levo o hóspede ao canal da pousada com as datas e a ocupação preenchidas quando o sistema aceita. A equipe precisa validar a conexão do seu negócio.',
  trial:trialAnswer,
  pricing:partnerPricingText()+' O teste de 15 dias após a revisão não gera cobrança automática.',
  details:'Para apresentar bem seu negócio, uso descrição, fotos autorizadas, horários, localização, preços de referência e regras de atendimento. O cadastro passa por revisão. Para começar, diga “Quero ser parceiro”.',
  guest:'Com as datas e o número de hóspedes, consulto as opções disponíveis quando a pousada tem essa conexão. Se a finalização for externa, encaminho a consulta com os dados que o sistema aceita. Só a confirmação do estabelecimento conclui a reserva.',
  feedback:'Com a reserva confirmada no painel e autorização do cliente, envio um convite pelo WhatsApp a partir das 10h do dia seguinte à saída. A equipe vê a nota de 1 a 5 e o comentário em Reservas. A avaliação é privada.',
  sources:'Uso informações revisadas dos parceiros, referências sobre Pirenópolis e consultas a sistemas conectados. Para pesquisar a cidade, consulto os portais oficiais da Prefeitura e da Câmara de Pirenópolis. Se não conseguir confirmar, aviso. Você pode enviar informações para revisão pelo WhatsApp da PirIA com /contribuir.',
};
const brand = /\b(?:piria|piri ia|piritur|piri tur|projeto piria|projeto piritur)\b/;
const owner = /\b(?:tenho|gerencio|administro|sou (?:don[ao]|proprietari[oa]|responsavel|gerente|empresari[oa]|comerciante))\b.{0,40}\b(?:loja|empresa|pousada|hotel|negocio|comercio|restaurante|bar|cafeteria|agencia|hostel|chale)\b/;
const hotel = /\b(?:pousadas?|hoteis|hotel|hospedagens?|hospedagem|hostel|chales?|hoteleiros?)\b/;
const merchant = /\b(?:lojistas?|empresas?|empresari[oa]s?|parceir[oa]s?|negocios?|comercio|comerciantes?|lojas?|artesanato|restaurantes?|cafeterias?|bares|empreendedores?)\b/;
const info = /\b(?:quem (?:e|sao)|o que (?:e|faz|oferece|fazem|voce|voces|a piria|o piritur)|o que.*faz|como (?:e|funciona|ajuda|voces|voce|a piria|o piritur)|se apresent\w*|apresente|apresentacao|explique|explica|fale|falar|conta|conhecer|saber|entender|sobre|qual (?:o|a|e)|vantagens?|beneficios?|ajuda|ajudar|serve|papel|impacto|importancia|diferencial|proposta)\b/;
const selling = /\b(?:aumentar|divulgar|receber mais|atrair|captar|conseguir mais|vender mais|mais clientes|mais reservas|me ajudar|me ajuda|beneficios?|vantagens?)\b/;
export function projectGuide(message,history=[],options={}) {
  const t = fold(message);
  if(partnerEnrollmentIntent(message)&&/\bintegrar (?:o |a )?(?:meu|minha)\b/.test(t))return null;
  if (!t || t.length>500 || /^(?:nao quero|cancelar|parar|sair|corrigir)\b/.test(t)) return null;
  const previous=history.at(-1);
  const prior=previous?.role==='assistant' && Object.entries(answers).find(([,value])=>previous.content===value || previous.content===intro+' '+value)?.[0];
  const addressed = t.replace(/^(?:(?:oi|ola|bom dia|boa tarde|boa noite) )?(?:piria|piri ia) /,'');
  // A greeting addressed to the guide isn't a question about the product.
  if (!/\b(?:projeto|parceria|seu papel|voce ajuda|piria ajuda|voce faz por|voce pode ajudar)\b/.test(addressed) &&
      (localSubject(addressed) || /^(?:o que (?:voce|vc) sabe (?:de|sobre)|(?:me )?(?:fale|fala|conta|conte) (?:sobre|d[ao]))\b/.test(addressed)&&!brand.test(addressed)&&!/\bsobre (?:voce|o projeto)\b/.test(addressed)))return null;
  const ask=brand.test(t) && info.test(t) && (addressed===t || brand.test(addressed) || /\b(?:voce|vc|projeto|se apresente|se apresenta|sua funcao|seu papel|me ajuda|me ajudar)\b/.test(addressed));
  if (/\b(?:historia d[aeo]|cavalhadas|cachoeira|igreja|mascarados|evento|prefeito|festa d[oa]|matriz|rua do|ponte do|trilha|imposto|tributacao)\b/.test(t) && !/\b(?:projeto|voce ajuda|piria ajuda)\b/.test(t)) return null;
  const self=/^(?:(?:oi|ola|bom dia|boa noite|boa tarde) )?(?:quem (?:e voce|e vc|sao voces|voce e)|o que (?:voce|vc|voces) (?:faz|fazem|sabe fazer|pode fazer|pode fazer por mim)|(?:se apresente|apresente se|me fale sobre voce|me conta sobre voce|me apresente o projeto|como voce funciona|o que e esse projeto|qual e a sua funcao))(?: por favor)?$/.test(addressed);
  const context=Boolean(prior||options.merchant);
  const sales=['business','shop','food','lodging','details','integration','pricing','feedback','trial'].includes(prior)||previous?.role==='assistant'&&[partnerSignupText(),partnerSignupText(true)].includes(previous.content);
  if(sales&&trialQuestion(t))return {projectTopic:'trial',reply:answers.trial,sources:[],provider:'deepseek'};
  if (sales && /^(?:e )?(?:qual (?:o )?(?:valor|preco)|quanto (?:custa|pago|e)|preco|valor|mensalidade)(?: (?:da parceria|do plano|para participar|por mes))?$/.test(t))return {projectTopic:'pricing',reply:answers.pricing,sources:[],provider:'deepseek'};
  if (sales && /^(?:e )?(?:como (?:faco para participar|participo|comeco|entro|funciona o cadastro)|o que preciso(?: enviar)?|tenho interesse|sim)$/.test(t))return {projectTopic:'details',reply:answers.details,sources:[],provider:'deepseek'};
  const explanatory=ask || self || /^(?:como funciona|fale sobre|me fala sobre|me apresente|me explica|explique|quero saber mais sobre) (?:esse |o )?projeto\b/.test(t) || /\b(?:o que (?:voce|vc) (?:faz|oferece)|como (?:voce|vc) (?:ajuda|pode ajudar)|qual (?:a )?sua (?:funcao|importancia))\b/.test(t) || context && /^(?:e (?:para|pra|pro|as|os|o|a|como)|como funciona|como assim|me explica|mais detalhes|quais as vantagens|me conte mais|e na pratica|como pode|como voce|o que voce)\b/.test(t);
  const standalone=/^(?:sou (?:um |uma )?(?:turista|visitante|empresari[oa]|comerciante|morador[a]?|hoteleir[oa])|(?:eu )?tenho (?:uma?|minha|meu) (?:empresa|negocio|loja(?: de artesanato)?|pousada|hotel|restaurante)|(?:e )?(?:para |pra |pro )?(?:a |as |os |o )?(?:empresas|turistas|pousadas|moradores|cidade))$/.test(t);
  const directOwner=owner.test(t)&&selling.test(t)&&/\b(?:como|ajuda|ajudar|beneficios|vantagens)\b/.test(t);
  if (/\b(?:quero|gostaria de|preciso|como posso|como faco para) (?:ser parceir[oa]|divulgar|cadastrar|anunciar|me cadastrar|fazer parte|virar parceir[oa])\b/.test(t)) return null;
  if (/\b(?:mensalidade|quanto custa|preco da parceria|valor da parceria|quanto pago)\b/.test(t))return null;
  // A vocative before a specific tourist request is not a product question.
  if (!directOwner && /\b(?:onde (?:fica|ficar|comer)|como (?:chego|chegar)|me indic\w*|me recomend\w*|quero reservar|qual pousada|quais pousadas|o que fazer|quero ir)\b/.test(t))return null;
  let topic;
  if ((prior==='lodging'||ask||options.merchant)&&/\bartax\b/.test(t))topic='integration';
  else if (/^(?:piria|piri ia|piritur|me apresenta o projeto|o que e o projeto|me fale do projeto|me explica o projeto|quero conhecer o projeto|apresente o projeto|o que voce faz por piri|quais sao suas funcoes)$/.test(t))topic='overview';
  else if (/^(?:oi|ola|bom dia|boa tarde|boa noite)(?: piria| piri ia)?(?: tudo bem)?$/.test(t) && !history.length && !options.merchant) topic='overview';
  else if ((ask||self||context) && /\b(?:feedback|avaliacoes|avaliacao|pos atendimento|pos reserva)\b/.test(t))topic='feedback';
  else if ((ask||context||/\b(?:voce|vc)\b/.test(t)) && /\b(?:fontes|aprende|aprendizado|pesquisa|colaborar|contribuir|de onde|atualiza)\b/.test(t))topic='sources';
  else if (context && /^(?:e )?(?:como funcionam? as reservas|e as reservas|como reservar pela piria|voces fazem reservas|consultar vagas|como e a reserva)$/.test(t))topic='guest';
  else if (context && /^(?:e )?(?:quais dados|quais informacoes|o que preciso|que dados|o que enviar|o que cadastrar|que informacoes)(?: .*)?$/.test(t))topic='details';
  else if ((ask || context && t==='me conte tudo') && (/\b(?:tudo|complet[ao]|cada publico)\b/.test(t)||hotel.test(t)&&merchant.test(t)&&/turista/.test(t)))topic='full';
  else if (explanatory||directOwner||standalone&&(/^(?:eu |sou |tenho )/.test(t)||context||/^para /.test(t))||(prior==='business'||options.merchant)&&/^(?:sou |tenho )?(?:loja de artesanato|artesanato|pousada|hotel|restaurante|cafeteria|loja)$/.test(t)||context&&/^(?:turista|morador)$/.test(t)) {
    if (hotel.test(t))topic='lodging';
    else if (/\b(?:loja|artesanato|lojista)\b/.test(t))topic='shop';
    else if (/\b(?:restaurante|bar|cafeteria)\b/.test(t))topic='food';
    else if (merchant.test(t))topic='business';
    else if (/\b(?:turistas?|visitantes?|viajantes?)\b/.test(t))topic='visitor';
    else if (/\b(?:moradores?|morador|moradora|cidade|para pirenopolis|pra pirenopolis|pra piri|para piri)\b/.test(t))topic='city';
    else if (self||brand.test(t)||t.includes('projeto'))topic='overview';
    else if (context&&/^(?:como funciona|me conte mais|mais detalhes|e na pratica)$/.test(t))topic=prior==='lodging'?'guest':options.merchant||['business','shop','food'].includes(prior)?'details':'full';
  }
  if(!topic && ['food','shop','lodging','business'].includes(prior) && !message.includes('?') && /^(?:uso|usamos|trabalho com|vendemos|vendo|ofereco|oferecemos|produzo|nao uso|nao temos sistema|nenhum|ainda nao tenho)\b/.test(t))topic='details';
  if (!topic) return null;
  const includeIntro=!prior&&!options.merchant&&!['overview','full'].includes(topic);
  return {projectTopic:topic,reply:(includeIntro?intro+' ':'')+answers[topic],sources:[],provider:'deepseek'};
}

export const projectContext = 'A PirIA é a assistente do PiriTur em Pirenópolis. Ao explicar o projeto, adapte-se ao público, sem recomendar concorrentes, prometer vendas ou iniciar um cadastro por uma pergunta. '+city+' '+visitor+' '+business+' '+lodging+' '+trial+
  '\nUse estas capacidades apenas se forem pertinentes e estiverem habilitadas para o caso. Reúna primeiro os detalhes já compartilhados na conversa e nas fontes aplicáveis. Respeite as correções mais recentes. Para roteiros, considere tempo, companhia, interesses, transporte, faixa de preço e necessidades de acesso que a pessoa informou. Se faltar algo decisivo, faça só a pergunta de maior utilidade, sem pedir dados pessoais desnecessários. Não trate preferências como fatos da cidade. Não diga que aprendeu permanentemente com a conversa. Nunca peça senha, cartão ou documentos no chat.';

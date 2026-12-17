import {CRM_COMMERCIAL_POLICY} from './crm.js';

const fold=value=>String(value||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();
export const partnerCommercialQuestion=raw=>/\b(?:quanto custa|preco|valor|valores|mensalidade|vantagens|beneficios|como funciona)\b.*\b(?:parceria|ser parceiro|plano (?:do )?(?:piritur|piria))\b|\b(?:parceria|plano (?:do )?(?:piritur|piria))\b.*\b(?:preco|valor|mensalidade|vantagens|beneficios)\b/.test(fold(raw));
export function partnerEnrollmentIntent(raw){
 const text=fold(raw);
 if(/\b(?:nao quero|nao tenho interesse|cancelar|encerrar)\b/.test(text))return false;
 if(/\b(?:sou empresari[oa]|tenho (?:uma? )?(?:empresa|negocio|comercio|loja|pousada)|sou comerciante)\b.*\b(?:como (?:a )?piria (?:me )?ajuda|como (?:voce )?pode me ajudar|mais clientes|aumentar as vendas|vender mais|captar clientes)\b/.test(text))return true;
 if(/\b(?:sou (?:dono|dona|responsavel|proprietario|proprietaria)|tenho (?:uma?|meu|minha))\b.*\b(?:empresa|pousada|hotel|restaurante|negocio)\b.*\b(?:divulgar|anunciar|parceria|aparecer)\b/.test(text))return true;
 return /\b(?:quero|gostaria de|como (?:posso|faco para))\s+(?:me tornar|ser|virar)\s+(?:um |uma )?parceir[oa]\b|\b(?:quero|gostaria de|como posso|como faco para)\s+(?:cadastrar|divulgar|anunciar|incluir)\s+(?:meu|minha|o meu|a minha)\s+(?:negocio|empresa|pousada|hotel|restaurante|servico)\b|\bcomo (?:cadastro|divulgo|anuncio|incluo) (?:meu|minha) (?:negocio|empresa|pousada|hotel|restaurante|servico)\b|\bcomo (?:meu|minha) (?:negocio|empresa|pousada|hotel|restaurante) (?:pode )?(?:aparece|aparecer|entra|entrar)\b.*\b(?:piria|piritur|guia)\b|^\/parceria$/.test(text);
}
export function partnerOfferText({pricing=false}={}){
 const benefits='Seu negócio pode aparecer no guia do PiriTur e nas indicações da PirIA, com apresentação e fotos. Você recebe pedidos e pode conectar o atendimento; reservas dependem da integração disponível para seu negócio.';
 const price=cents=>(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 return benefits+(pricing?` A proposta inicial é ${price(CRM_COMMERCIAL_POLICY.generalAmountCents)}/mês para PJ e ${price(CRM_COMMERCIAL_POLICY.personAmountCents)}/mês para PF, nos primeiros 12 meses.`:'')+' Depois da revisão, há 15 dias de teste, sem cobrança automática.';
}

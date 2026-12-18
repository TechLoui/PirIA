import {CRM_COMMERCIAL_POLICY} from './crm.js';

const fold=value=>String(value||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();
export const partnerCommercialQuestion=raw=>/\b(?:quanto custa|preco|valor|valores|mensalidade|vantagens|beneficios|como funciona)\b.*\b(?:parceria|ser parceiro|plano (?:do )?(?:piritur|piria))\b|\b(?:parceria|plano (?:do )?(?:piritur|piria))\b.*\b(?:preco|valor|mensalidade|vantagens|beneficios)\b/.test(fold(raw));
export function partnerEnrollmentIntent(raw){
 const text=fold(raw);
 if(/\b(?:nao quero|nao tenho interesse|cancelar|encerrar)\b/.test(text))return false;
 if(/\b(?:como (?:eu )?(?:posso )?integrar|quero integrar|quero incluir|quero colocar) (?:a |o )?(?:minha |meu )?(?:empresa|negocio|pousada|loja|restaurante|hotel|servico)\b.*\b(?:piria|piritur|piri tur)\b/.test(text))return true;
 if(/\b(?:como (?:eu )?(?:divulgo|anuncio|cadastro|faco (?:para|pra) (?:anunciar|divulgar|cadastrar))|quero (?:anunciar|divulgar)) (?:aqui|com voces|no piritur|na piria)\b/.test(text))return true;
 if(/\b(?:meu|minha|tenho|gerencio|administro|sou don[ao]|sou proprietari[ao])\b.{0,40}\b(?:padaria|cafeteria|sorveteria|loja|pet shop|salao|atelie|lanchonete|bar|agencia|academia|oficina|floricultura)\b/.test(text)&&
    /\b(?:quero|gostaria de|como|posso)\b.{0,30}\b(?:divulgar|anunciar|parceria|aparecer|cadastrar|divulgo|cadastro|anuncio)\b/.test(text))return true;
 if(/\b(?:sou empresari[oa]|tenho (?:uma? )?(?:empresa|negocio|comercio|loja|pousada)|sou comerciante)\b.*\b(?:como (?:a )?piria (?:me )?ajuda|como (?:voce )?pode me ajudar|mais clientes|aumentar as vendas|vender mais|captar clientes)\b/.test(text))return true;
 if(/\b(?:sou (?:dono|dona|responsavel|proprietario|proprietaria)|tenho (?:uma?|meu|minha))\b.*\b(?:empresa|pousada|hotel|restaurante|negocio)\b.*\b(?:divulgar|anunciar|parceria|aparecer)\b/.test(text))return true;
 return /\b(?:quero|gostaria de|como (?:posso|faco para))\s+(?:me tornar|ser|virar)\s+(?:um |uma )?parceir[oa]\b|\b(?:quero|gostaria de|como posso|como faco para)\s+(?:cadastrar|divulgar|anunciar|incluir)\s+(?:meu|minha|o meu|a minha)\s+(?:negocio|empresa|pousada|hotel|restaurante|servico)\b|\bcomo (?:cadastro|divulgo|anuncio|incluo) (?:meu|minha) (?:negocio|empresa|pousada|hotel|restaurante|servico)\b|\bcomo (?:meu|minha) (?:negocio|empresa|pousada|hotel|restaurante) (?:pode )?(?:aparece|aparecer|entra|entrar)\b.*\b(?:piria|piritur|guia)\b|^\/parceria$/.test(text);
}
export const trialQuestion=raw=>/^(?:e )?(?:posso (?:fazer um teste|experimentar|testar)(?: antes| de graca| sem pagar)?|tem (?:um )?(?:periodo de )?teste(?: gratis| gratuito)?|como funciona o teste|quanto (?:tempo )?dura o teste|tem que pagar pra testar|da (?:pra|para) testar(?: antes)?)[?!.]*$/.test(fold(raw));
export const trialAnswer='Depois da revisão, você pode testar por 15 dias, sem cobrança automática. Para continuar aparecendo depois desse prazo, a parceria precisa estar paga.';
export function partnerSignupText(pricing=false){
 return partnerOfferText({pricing})+' Para começar o cadastro, confirme seu WhatsApp por código. https://wa.me/556292188519?text=Quero%20ser%20parceiro';
}
export function partnerPricingText(){
 const price=cents=>(cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 return 'Nos primeiros 12 meses, a proposta é de '+price(CRM_COMMERCIAL_POLICY.generalAmountCents)+'/mês para empresas (PJ) e '+price(CRM_COMMERCIAL_POLICY.personAmountCents)+'/mês para pessoa física (PF).';
}
export function partnerOfferText({pricing=false}={}){
 const benefits='Posso mostrar suas fotos no guia do PiriTur e indicar seu negócio a quem procura o que você oferece. As reservas dependem da integração.';
 return benefits+(pricing?' '+partnerPricingText():'')+' Após a revisão, você tem 15 dias de teste, sem cobrança automática.';
}

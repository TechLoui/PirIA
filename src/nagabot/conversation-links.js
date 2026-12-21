import {fold} from './city-navigation.js';

// Referring to a previous attachment isn't a request for a new one.
export function linkIntent(message) {
  const q=fold(message);
  if (/\b(?:disse|falou|diz|fala) que nao (?:mandou|enviou|anexou|esta anexando|ta anexando)\b.*\b(?:enviou|mandou|anexou|anexa|manda|envia)\b/.test(q))return 'feedback';
  if (!/\b(?:links?|sites?|url|endereco do site|instagram|anex\w*|mandou isso|enviou isso)\b/.test(q)) return '';
  if (/\b(?:por que|porque|pra que|para que|pq|motivo|explica|sem sentido|nao pedi|nao solicitei|nada a ver|errad[oa]|indevid[oa]|desnecessari[oa]|nao abriu|nao funciona|nao abre|voce negou|voce disse que nao|disse que nao enviou)\b/.test(q) ||
      /\b(?:mandou|enviou|anexou|colocou|veio|mandando|enviando|anexando)\b/.test(q)&&!/\b(?:reenvie|reenvia|de novo|novamente|manda de novo|me passa|me mande)\b/.test(q)) return 'feedback';
  if (/\b(?:sem|chega de|pare de|para de|nao|dispenso)\b.{0,52}\b(?:links?|sites?|url|instagram|anex\w*)\b/.test(q)) return 'decline';
  if (/\b(?:no site|pelo site|vi o site|acessei|entrei no|li no|no instagram)\b/.test(q) && !/\b(?:manda|mande|envia|envie|passa|passe|qual|link)\b/.test(q)) return '';
  if (/\b(?:reserva\w*|pagamento|checkout|pagar|pix)\b/.test(q)) return 'booking';
  if (/\b(?:instagram|insta)\b/.test(q)) return 'instagram';
  return 'site';
}

export function linkFeedback(message,previous,requested=false) {
  const intent=linkIntent(message);
  if (intent==='decline') return 'Combinado. Vou seguir por aqui, sem acrescentar links.';
  if (intent!=='feedback') return '';
  if (!previous) return 'Desculpe pela confusão. Não consigo conferir esse envio agora. Vou seguir sem repetir o link.';
  if (/\b(?:nao abriu|nao funciona|nao abre|errad[oa])\b/.test(fold(message)))
    return 'Obrigado por avisar. Vou deixar esse link de lado. Posso te passar as informações por aqui.';
  if (requested) return 'Enviei o link porque entendi que você queria acessar a página. Desculpe se entendi errado. Podemos continuar por aqui.';
  return 'Eu incluí esse link na resposta e ele não fazia falta para a sua pergunta. Desculpe pela confusão. Vou seguir sem repetir o link.';
}

// Keep evidence of delivery, but never send a checkout ticket, coordinates or
// guest parameters back to a language model on a later turn.
export function deliveredContent(text) {
  return text.replace(/https?:\/\/[^\s]+/gi, value=>{
    try {return new URL(value).origin+'/';} catch {return '[link]';}
  }).slice(0,6000);
}

import { normalizeBusinessLocation, normalizeMapsUrl } from './catalogue.js';

export const fold = value => String(value || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const coordinates = raw => raw && typeof raw === 'object' && !Array.isArray(raw)
  && Number.isFinite(raw.latitude) && Number.isFinite(raw.longitude) && Math.abs(raw.latitude) <= 90 && Math.abs(raw.longitude) <= 180
  ? { latitude: raw.latitude, longitude: raw.longitude } : null;
export function businessCoordinates(business) {
  // Unreviewed geocoding does not establish the entrance of a business.
  if (business?.verificationStatus === 'unverified' || business?.verificationStatus !== 'documented' && !business?.verifiedAt) return null;
  try { return normalizeBusinessLocation(business.location); } catch { return null; }
}
const pair = point => `${point.latitude},${point.longitude}`;
export function mapsLink(business) {
  try { const url = normalizeMapsUrl(business.mapsUrl); if (url) return url; } catch {}
  const url = new URL('https://www.google.com/maps/search/');
  url.searchParams.set('api', '1');
  url.searchParams.set('query', [business.name, business.address, 'Pirenópolis, Goiás'].filter(Boolean).join(', '));
  return url.href;
}
export function directionsLink(business, origin, mode = 'driving') {
  const url = new URL('https://www.google.com/maps/dir/');
  url.searchParams.set('api', '1');
  const destination = businessCoordinates(business);
  url.searchParams.set('destination', destination ? pair(destination) : [business.name, business.address, 'Pirenópolis, Goiás'].filter(Boolean).join(', '));
  if (coordinates(origin)) url.searchParams.set('origin', pair(origin));
  url.searchParams.set('travelmode', ['driving', 'walking', 'bicycling'].includes(mode) ? mode : 'driving');
  return url.href;
}
export function straightLineMeters(a, b) {
  if (!coordinates(a) || !coordinates(b)) return null;
  const rad = value => value * Math.PI / 180;
  const h = Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;
  return 6371008.8 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}
export const distanceLabel = meters => meters < 1000 ? `${Math.round(meters / 10) * 10} m` : `${(meters / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`;
export function travelMode(message) {
  const query = fold(message);
  return /\b(a pe|caminhando|andando|walking)\b/.test(query) ? 'walking' : /\b(bicicleta|bike|pedal|cycling)\b/.test(query) ? 'bicycling' : 'driving';
}
export function mediaIntent(message) {
  const q = fold(message);
  return {
    photo: /\b(fotos?|fotografias?|images?|imagem|imagens|photos?|pictures?)\b/.test(q),
    map: /\b(localiz\w*|endereco|maps?|onde fica|where is)\b/.test(q),
    route: /\b(distanc\w*|longe|perto|proxim[oa]s? (?:da|do|de|a)|chegar|rotas?|trajeto|caminho|quanto tempo (?:ate|para (?:ir|chegar)|de (?:viagem|carro|bike))|directions?|distance)\b/.test(q)||q==='quanto tempo',
    between: /\bentre\b/.test(q) || /\bde\b.+\b(?:ate|para)\b/.test(q),
    forget: /\b(esqueca|esquecer|apague|remova|exclua)\b.*\b(localiz\w*|posicao)\b/.test(q),
  };
}
export function chooseBusinesses(message, records = []) {
  const q = fold(message);
  const ordinal = /\b(primeir[oa]|segund[oa]|terceir[oa]|quarta|quarto (?=lugar|parceiro|estabelecimento))\b/.exec(q)?.[1] || (q==='o quarto'||q==='quarto'?'quarto':null);
  const index = ordinal ? ['primeir', 'segund', 'terceir', 'quart'].findIndex(word => ordinal.startsWith(word)) : /^\s*[1-4]\s*$/.test(message) ? Number(message) - 1 : -1;
  if (index >= 0) return records[index] ? [records[index]] : [];
  const exact = records.filter(row => q.includes(fold(row.name)));
  if (exact.length) return exact.slice(0, 3);
  const generic = new Set('pousada hotel restaurante cachoeira parque casa villa vila das dos para fotos foto localizacao distancia quero mande mostre dessa desse dela dele lugar'.split(' '));
  const named = records.filter(row => fold(row.name).split(' ').some(word => word.length > 3 && !generic.has(word) && q.split(' ').includes(word)));
  if (named.length === 1) return named;
  if (records.length === 1) return records;
  return [];
}

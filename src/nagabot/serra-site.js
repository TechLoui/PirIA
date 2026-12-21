// Keep the internal integration origin separate from the hotel's public site.
export const SERRA_API = 'https://serra-do-ju-production.up.railway.app';
export const SERRA_SITE = 'https://www.serradojua.com.br';
export const serraProfileSite = value => [SERRA_API+'/', SERRA_SITE+'/', 'https://serradojua.com.br/'].includes(value);
export function publicSerraUrl(value) {
  if (typeof value !== 'string' || !value.startsWith(SERRA_API)) return value;
  try {
    const url = new URL(value);
    if (url.origin === SERRA_API && !url.username && !url.password) {
      url.hostname = new URL(SERRA_SITE).hostname;
      return url.href;
    }
  } catch {}
  return value;
}

export function publicSerraProfile(record) {
  if (!record || !['tenant-3bb6f568-4b0b-4e0c-8e00-387c61836342','diretorio-pousada-serra-do-jua'].includes(record.id)) return record;
  return {
    ...record, website: publicSerraUrl(record.website),
    ...(Array.isArray(record.sources) ? {sources:record.sources.map(s=>s&&({...s,url:publicSerraUrl(s.url)}))} : {}),
    ...(Array.isArray(record.photos) ? {photos:record.photos.map(p=>p&&({
      ...p, ...(p.sourceUrl?{sourceUrl:publicSerraUrl(p.sourceUrl)}:{}),
      ...(typeof p.attribution==='string'?{attribution:p.attribution.replaceAll(SERRA_API+'/',SERRA_SITE+'/')}:{})
    }))} : {}),
  };
}

import { lookup } from 'node:dns/promises';
import { get } from 'node:https';
import sharp from 'sharp';
import { checkedUrl, publicAddress } from './catalogue-evidence.js';

const unavailable = () => Object.assign(new Error('Não foi possível preparar esta foto.'), { code: 'CITY_PHOTO_UNAVAILABLE' });
const maxBytes = 5 * 1024 * 1024;
/** Public URLs from approved records only; DNS pinned to checked public IPs.
 * No redirect, cookies, provider API keys, disk cache or SDK URL downloader. */
export function createCityPhotoLoader({ resolveHost = hostname => lookup(hostname, { all: true, verbatim: true }), request = get } = {}) {
  let active = 0;
  return async photo => {
    if (active >= 2 || photo?.provider !== 'official_website' || photo.reviewStatus !== 'approved' || photo.displayAllowed !== true || typeof photo.attribution !== 'string' || !photo.attribution.trim()) throw unavailable();
    const url = checkedUrl(photo.url);
    active++;
    const controller = new AbortController(); let timer;
    const timeout = new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(unavailable()); }, 10000); });
    try {
      const work = async () => {
        const addresses = await resolveHost(url.hostname);
        if (controller.signal.aborted || !Array.isArray(addresses) || !addresses.length || addresses.some(row => !row || ![4, 6].includes(row.family) || !publicAddress(row.address))) throw unavailable();
        const pinned = addresses.find(row => row.family === 4) || addresses[0];
        const bytes = await new Promise((resolve, reject) => {
          const req = request(url, { agent: false, signal: controller.signal,
            headers: { Accept: 'image/jpeg,image/png,image/webp', 'User-Agent': 'PirIA-ApprovedPhotos/1.0', 'Accept-Encoding': 'identity' },
            lookup(_host, options, callback) { callback(null, ...(options?.all ? [[pinned]] : [pinned.address, pinned.family])); },
          }, response => {
            const rejectPhoto = () => { response.destroy(); reject(unavailable()); };
            const mime = String(response.headers['content-type'] || '').split(';')[0].trim();
            if (response.statusCode !== 200 || !['image/jpeg', 'image/png', 'image/webp'].includes(mime) || response.headers['content-encoding'] && response.headers['content-encoding'] !== 'identity' || Number(response.headers['content-length']) > maxBytes) return rejectPhoto();
            const chunks = []; let size = 0;
            response.on('error', rejectPhoto); response.on('aborted', rejectPhoto);
            response.on('data', chunk => { size += chunk.length; if (size > maxBytes) rejectPhoto(); else chunks.push(Buffer.from(chunk)); });
            response.on('end', () => size ? resolve(Buffer.concat(chunks)) : reject(unavailable()));
          });
          req.on('error', () => reject(unavailable()));
        });
        if (controller.signal.aborted) throw unavailable();
        const image = sharp(bytes, { limitInputPixels: 30_000_000, failOn: 'warning', sequentialRead: true });
        const metadata = await image.metadata();
        if (!['jpeg', 'png', 'webp'].includes(metadata.format) || (metadata.pages || 1) > 1) throw unavailable();
        const output = await image.rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).timeout({ seconds: 5 }).toBuffer();
        if (controller.signal.aborted || output.length > maxBytes) throw unavailable();
        return output;
      };
      return await Promise.race([work(), timeout]);
    } finally { clearTimeout(timer); controller.abort(); active--; }
  };
}

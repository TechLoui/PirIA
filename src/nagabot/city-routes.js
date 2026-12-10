import { coordinates } from './city-navigation.js';

const fail = () => Object.assign(new Error('Não foi possível consultar a rota agora.'), { code: 'CITY_ROUTE_UNAVAILABLE' });
export function createFirestoreRoutesBudget(db) {
  if (!db || db.projectId === 'grupo-zanotto' || typeof db.runTransaction !== 'function') throw fail();
  return {
    durable: true,
    async reserve({ day, limit }) {
      const ref = db.collection('nagabot').doc('main').collection('usage').doc('google_routes_' + day);
      return db.runTransaction(async tx => {
        const snap = await tx.get(ref), count = snap.exists ? snap.data().count : 0;
        if (!Number.isSafeInteger(count) || count < 0 || count >= limit) throw fail();
        tx.set(ref, { day, count: count + 1 });
      });
    },
  };
}
/** Coordinates go only to Google after the visitor asks for a route. The
 * counter contains no coordinates, phone, destination, API key or response. */
export function createCityRoutes({ apiKey = '', enabled = false, budget, dailyLimit = 50, fetchImpl = fetch, now = Date.now, timeoutMs = 8000 } = {}) {
  const configured = enabled === true && typeof apiKey === 'string' && /^[\x21-\x7e]{8,1024}$/.test(apiKey) && budget?.durable === true && typeof budget.reserve === 'function' && Number.isInteger(dailyLimit) && dailyLimit >= 1 && dailyLimit <= 1000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 10000) throw fail();
  return {
    status: () => ({ configured }),
    async compute({ origin, destination, mode = 'driving' }) {
      if (!configured || !coordinates(origin) || !coordinates(destination) || !['driving', 'walking', 'bicycling'].includes(mode)) throw fail();
      const controller = new AbortController(); let timer;
      const timeout = new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(fail()); }, timeoutMs); });
      try {
        const work = async () => {
          await budget.reserve({ day: new Date(now()).toISOString().slice(0, 10), limit: dailyLimit });
          if (controller.signal.aborted) throw fail();
          const response = await fetchImpl('https://routes.googleapis.com/directions/v2:computeRoutes', {
            method: 'POST', redirect: 'error', signal: controller.signal,
            headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': apiKey, 'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration' },
            body: JSON.stringify({ origin: { location: { latLng: coordinates(origin) } }, destination: { location: { latLng: coordinates(destination) } }, travelMode: { driving: 'DRIVE', walking: 'WALK', bicycling: 'BICYCLE' }[mode], ...(mode === 'driving' ? { routingPreference: 'TRAFFIC_UNAWARE' } : {}), computeAlternativeRoutes: false, languageCode: 'pt-BR', units: 'METRIC' }),
          });
          if (response.status !== 200 || response.redirected || !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') || '') || Number(response.headers.get('content-length')) > 65536 || !response.body?.getReader) { await response.body?.cancel?.().catch(() => {}); throw fail(); }
          const reader = response.body.getReader(), chunks = []; let size = 0;
          try {
            for (;;) { const part = await reader.read(); if (part.done) break; size += part.value.length; if (size > 65536) { await reader.cancel(); throw fail(); } chunks.push(Buffer.from(part.value)); }
          } finally { reader.releaseLock(); }
          const data = JSON.parse(Buffer.concat(chunks).toString('utf8')), route = data?.routes?.[0];
          if (!route || !Number.isSafeInteger(route.distanceMeters) || route.distanceMeters < 0 || route.distanceMeters > 20_000_000 || typeof route.duration !== 'string' || !/^\d+(?:\.\d+)?s$/.test(route.duration)) throw fail();
          const durationSeconds = Number(route.duration.slice(0, -1));
          if (!Number.isFinite(durationSeconds) || durationSeconds < 0 || durationSeconds > 604800 || controller.signal.aborted) throw fail();
          return { distanceMeters: route.distanceMeters, durationSeconds, mode, provider: 'google_routes', trafficAware: false, checkedAt: new Date(now()).toISOString() };
        };
        return await Promise.race([work(), timeout]);
      } catch { throw fail(); }
      finally { clearTimeout(timer); controller.abort(); }
    },
  };
}
export function createConfiguredCityRoutes({ env = {}, db, demo = false, ...options } = {}) {
  if (demo || env.PIRIA_GOOGLE_ROUTES_ENABLED !== 'true') return createCityRoutes();
  return createCityRoutes({ ...options, apiKey: env.PIRIA_GOOGLE_ROUTES_API_KEY || '', enabled: true, dailyLimit: env.PIRIA_ROUTES_DAILY_LIMIT === undefined ? 50 : Number(env.PIRIA_ROUTES_DAILY_LIMIT), ...(db ? { budget: createFirestoreRoutesBudget(db) } : {}) });
}

const endpoint = 'https://commons.wikimedia.org/w/api.php';
const commonsError = 'Foto dari Wikimedia Commons belum bisa dimuat.';
const searchRadius = 450;
const cacheLifetime = 20 * 60 * 1000;
const searchCache = new Map();
const pendingSearches = new Map();
let retryAllowedAt = 0;

async function fetchCommons(url, signal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort);
  if (signal?.aborted) abort();
  const timeout = setTimeout(abort, 8000);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { 'Api-User-Agent': 'DelightTravel/2.0 (https://sabeb.stei.fun/api/docs)' },
    });
    return { response, data: response.ok ? await response.json() : null };
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}

function retryDelay(response, errorCode) {
  if (!response) return 1200;
  const limited = response.status === 429 || errorCode === 'ratelimited' || errorCode === 'maxlag';
  const busy = response.status >= 500 || errorCode === 'cirrussearch-too-busy-error';
  if (!limited && !busy) return null;

  const header = response.headers.get('Retry-After');
  const delay = header && (/^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now());
  const wait = Number.isFinite(delay) ? Math.max(1200, delay) : limited ? 5000 : 1200;
  if (limited || header) retryAllowedAt = Math.max(retryAllowedAt, Date.now() + wait);
  return wait;
}

async function queryCommons(url, signal) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (signal?.aborted || Date.now() < retryAllowedAt) break;
    const { response, data } = await fetchCommons(url, signal).catch(() => ({}));
    if (response?.ok && data && !data.error) return data;

    const delay = retryDelay(response, data?.error?.code);
    if (attempt || delay === null || delay > 5000 || signal?.aborted) break;
    await new Promise(resolve => setTimeout(resolve, delay));
  }
  throw new Error(commonsError);
}

async function requestPhotos(generatorParams, signal) {
  const params = {
    action: 'query',
    format: 'json',
    formatversion: '2',
    origin: '*',
    ...generatorParams,
    prop: 'imageinfo|coordinates',
    iiprop: 'url|mime|extmetadata',
    iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl',
    iiurlwidth: '800',
  };
  const query = Object.entries(params).map(([key, value]) => key + '=' + encodeURIComponent(value)).join('&');
  const data = await queryCommons(endpoint + '?' + query, signal);
  return (data.query?.pages || []).sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).flatMap(page => {
    const info = page.imageinfo?.[0];
    const uri = info?.thumburl || info?.url;
    if (!/^https:\/\//.test(uri || '') || !/^image\/(jpeg|png|webp)$/.test(info.mime)) return [];

    const metadata = info.extmetadata;
    return [{
      source: { uri },
      label: page.title.replace(/^File:/, '').replace(/\.[^.]+$/, ''),
      url: info.descriptionurl,
      author: metadata?.Artist?.value?.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim(),
      license: metadata?.LicenseShortName?.value,
      licenseUrl: metadata?.LicenseUrl?.value,
      coordinates: page.coordinates?.[0],
    }];
  });
}

export async function loadCommonsPhotos(category, signal) {
  const photos = await requestPhotos({
    generator: 'categorymembers',
    gcmtitle: category,
    gcmtype: 'file',
    gcmlimit: '12',
  }, signal);
  return photos.slice(0, 6);
}

function words(text) {
  return (text.normalize('NFKD').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
}

function distanceInMeters(lat, lng, coordinates) {
  const toRadians = Math.PI / 180;
  const deltaLat = (coordinates.lat - lat) * toRadians;
  const deltaLng = (coordinates.lon - lng) * toRadians;
  const arc = Math.sin(deltaLat / 2) ** 2 +
    Math.cos(lat * toRadians) * Math.cos(coordinates.lat * toRadians) * Math.sin(deltaLng / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, arc)));
}

function isNearby(photo, lat, lng, radius = searchRadius) {
  const coords = photo.coordinates;
  return Boolean(coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lon) &&
    distanceInMeters(lat, lng, coords) <= radius);
}

function hasPhotoCredits(photo) {
  return Boolean(photo.license && photo.url && (!/^CC BY/i.test(photo.license) || photo.author));
}

async function searchPhotos({ name, lat, lng }) {
  const nameWords = [...new Set(words(name).filter(word => word.length >= 2))];
  const searchTerms = nameWords.map(word => 'intitle:' + word).join(' ');
  const nearPlace = 'nearcoord:' + searchRadius + 'm,' + lat + ',' + lng;
  let searchFailed = false;

  if (nameWords.length >= 2) {
    try {
      const named = await requestPhotos({
        generator: 'search',
        gsrnamespace: '6',
        gsrlimit: '10',
        gsrsearch: searchTerms + ' ' + nearPlace,
      });
      const matches = named.filter(photo => {
        const titleWords = new Set(words(photo.label));
        return hasPhotoCredits(photo) && isNearby(photo, lat, lng, 150) &&
          nameWords.every(word => titleWords.has(word));
      }).slice(0, 3);
      if (matches.length) return { matches, nearby: [] };
    } catch {
      searchFailed = true;
    }
  }

  const nearby = (await requestPhotos({
    generator: 'search',
    gsrnamespace: '6',
    gsrlimit: '8',
    gsrsearch: nearPlace,
  })).filter(photo => hasPhotoCredits(photo) && isNearby(photo, lat, lng)).slice(0, 3);

  if (searchFailed && !nearby.length) throw new Error(commonsError);
  return { matches: [], nearby };
}

export function findCommonsPhotos(place) {
  const key = JSON.stringify([place.id, place.name, place.lat, place.lng]);
  const cached = searchCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.result);
  if (pendingSearches.has(key)) return pendingSearches.get(key);

  // A card and its detail screen can share the same unfinished lookup.
  const pending = searchPhotos(place).then(result => {
    searchCache.delete(key);
    if (searchCache.size >= 64) searchCache.delete(searchCache.keys().next().value);
    searchCache.set(key, { result, expiresAt: Date.now() + cacheLifetime });
    return result;
  }).finally(() => pendingSearches.delete(key));
  pendingSearches.set(key, pending);
  return pending;
}

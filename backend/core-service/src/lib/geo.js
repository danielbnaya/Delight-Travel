/** Utilitas geospasial. */

const { features: bandungBoundaries } = require('../data/bandung-boundaries.json');

const EARTH_RADIUS_M = 6371000;

/** Jarak haversine dalam meter antara dua koordinat. */
function haversineMeters(lat1, lng1, lat2, lng2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
}

/**
 * Snap koordinat ke grid supaya cache bisa di-share antar request yang berdekatan.
 * precision 2 => ~1.1 km grid. Untuk radius 5 km ini aman.
 */
function snapToGrid(lat, lng, precision = 2) {
  const f = Math.pow(10, precision);
  return {
    lat: Math.round(lat * f) / f,
    lng: Math.round(lng * f) / f,
  };
}

/** Validasi koordinat; throw kalau tidak valid. */
function assertCoords(lat, lng) {
  const la = Number(lat);
  const ln = Number(lng);
  if (!Number.isFinite(la) || la < -90 || la > 90) {
    const e = new Error('Parameter lat tidak valid (harus -90..90)');
    e.status = 400;
    throw e;
  }
  if (!Number.isFinite(ln) || ln < -180 || ln > 180) {
    const e = new Error('Parameter lng tidak valid (harus -180..180)');
    e.status = 400;
    throw e;
  }
  return { lat: la, lng: ln };
}

/** Posisi titik terhadap cincin GeoJSON tertutup. */
function ringPosition(lat, lng, ring) {
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const [fromLng, fromLat] = ring[i - 1];
    const [toLng, toLat] = ring[i];
    if (lat < Math.min(fromLat, toLat) || lat > Math.max(fromLat, toLat)) continue;

    if (fromLat === toLat) {
      if (lng >= Math.min(fromLng, toLng) && lng <= Math.max(fromLng, toLng)) return 'boundary';
      continue;
    }

    const edgeLng = fromLng + (lat - fromLat) * (toLng - fromLng) / (toLat - fromLat);
    if (Math.abs(lng - edgeLng) < 1e-10) return 'boundary';
    if (lng < edgeLng && (fromLat > lat) !== (toLat > lat)) inside = !inside;
  }
  return inside ? 'inside' : 'outside';
}

function containsPoint(lat, lng, { bbox, geometry }) {
  const [minLng, minLat, maxLng, maxLat] = bbox;
  if (lng < minLng || lng > maxLng || lat < minLat || lat > maxLat) return false;

  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  return polygons.some(([outer, ...holes]) => {
    const position = ringPosition(lat, lng, outer);
    return position === 'boundary' || (
      position === 'inside' && holes.every(hole => ringPosition(lat, lng, hole) !== 'inside')
    );
  });
}

/** Area layanan mengikuti batas administratif Kota Bandung dan Kabupaten Bandung. */
function isInServiceArea(lat, lng) {
  if (String(process.env.SERVICE_AREA_ENABLED).toLowerCase() === 'false') return true;
  return Number.isFinite(lat) && Number.isFinite(lng) &&
    bandungBoundaries.some(boundary => containsPoint(lat, lng, boundary));
}

/** Validasi koordinat + pastikan berada di area layanan (HTTP 422 kalau di luar). */
function assertInServiceArea(lat, lng) {
  const c = assertCoords(lat, lng);
  if (!isInServiceArea(c.lat, c.lng)) {
    const e = new Error('DELIGHT TRAVEL saat ini hanya melayani Kota dan Kabupaten Bandung. Lokasimu berada di luar area layanan.');
    e.status = 422;
    e.code = 'out_of_service_area';
    throw e;
  }
  return c;
}

module.exports = { haversineMeters, snapToGrid, assertCoords, assertInServiceArea, isInServiceArea };

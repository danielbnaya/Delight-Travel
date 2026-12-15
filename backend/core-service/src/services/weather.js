/**
 * Integrasi Open-Meteo — CUACA.
 *
 * Gratis, tanpa API key, tanpa limit untuk pemakaian non-komersial.
 * Ini yang mengisi bounded context "Konteks Lingkungan" di makalah DDD:
 * cuaca dipakai bukan cuma untuk ditampilkan, tapi untuk MENGUBAH urutan
 * rekomendasi (hujan -> prioritaskan destinasi indoor).
 */

const { fetchJson } = require('../lib/http');
const { snapToGrid } = require('../lib/geo');
const cache = require('../lib/cache');

const BASE = process.env.OPENMETEO_BASE || 'https://api.open-meteo.com/v1/forecast';
const WEATHER_TTL_SECONDS = Number(process.env.WEATHER_CACHE_TTL || 15 * 60); // 15 menit
const FORECAST_DAYS = 16;
const forecastPeriods = { all: [0, 23], morning: [8, 11], midday: [12, 15], afternoon: [16, 18] };
const jakartaDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
});

/** Kode cuaca WMO -> deskripsi Bahasa Indonesia + ikon. */
const WMO = {
  0: ['Cerah', '☀️'],
  1: ['Cerah berawan', '🌤️'],
  2: ['Berawan sebagian', '⛅'],
  3: ['Berawan', '☁️'],
  45: ['Berkabut', '🌫️'],
  48: ['Kabut beku', '🌫️'],
  51: ['Gerimis ringan', '🌦️'],
  53: ['Gerimis', '🌦️'],
  55: ['Gerimis lebat', '🌧️'],
  61: ['Hujan ringan', '🌦️'],
  63: ['Hujan sedang', '🌧️'],
  65: ['Hujan lebat', '🌧️'],
  66: ['Hujan beku ringan', '🌧️'],
  67: ['Hujan beku lebat', '🌧️'],
  71: ['Salju ringan', '🌨️'],
  73: ['Salju sedang', '🌨️'],
  75: ['Salju lebat', '🌨️'],
  80: ['Hujan lokal ringan', '🌦️'],
  81: ['Hujan lokal sedang', '🌧️'],
  82: ['Hujan lokal lebat', '⛈️'],
  95: ['Badai petir', '⛈️'],
  96: ['Badai petir & hujan es', '⛈️'],
  99: ['Badai petir hebat', '⛈️'],
};

function describe(code) {
  const [text, icon] = WMO[code] || ['Tidak diketahui', '❓'];
  return { text, icon };
}

/** Apakah kode cuaca ini berarti hujan/badai. */
function isWet(code) {
  return code >= 51;
}

function forecastDate(offset = 0, now = Date.now()) {
  return jakartaDate.format(new Date(now + offset * 86400000));
}

function isForecastPeriod(period) {
  return typeof period === 'string' && Object.hasOwn(forecastPeriods, period);
}

function parseForecastSelection({ date, period }) {
  if (date === undefined && period === undefined) return null;
  const day = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? new Date(date + 'T00:00:00Z') : null;
  const now = Date.now();
  if (!day || !Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== date ||
      date < forecastDate(0, now) || date > forecastDate(FORECAST_DAYS - 1, now) ||
      (period !== undefined && !isForecastPeriod(period))) {
    const error = new Error('Pilih tanggal dalam rentang prakiraan 16 hari dan periode yang valid.');
    error.status = 400;
    error.code = 'invalid_forecast_selection';
    throw error;
  }
  return { date, period: period ?? 'all' };
}

function visitForecast(result, { date, period }) {
  const day = result?.weather?.daily?.find(item => item.date === date);
  const [start, end] = forecastPeriods[period];
  const hours = (result?.hourlyForecast || []).filter(item => {
    const hour = Number(item.time.slice(11, 13));
    return item.time.startsWith(date + 'T') && hour >= start && hour <= end;
  });
  const temps = hours.map(hour => hour.temperature_c).filter(Number.isFinite);
  const rain = hours.map(hour => hour.precipitation_probability).filter(Number.isFinite);
  const codes = new Map();
  for (const { weather_code: code } of hours) {
    if (Number.isFinite(code)) codes.set(code, (codes.get(code) || 0) + 1);
  }
  const commonCode = [...codes].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0];
  const allDay = period === 'all';
  const min = (allDay ? day?.temp_min_c : null) ?? (temps.length ? Math.min(...temps) : null);
  const max = (allDay ? day?.temp_max_c : null) ?? (temps.length ? Math.max(...temps) : null);
  const chance = (allDay ? day?.precipitation_probability_max : null) ?? (rain.length ? Math.max(...rain) : null);
  const summary = allDay && day?.condition ? day : Number.isFinite(commonCode) ? describe(commonCode) : null;
  const weather = min == null && max == null && chance == null && !summary ? null : {
    condition: summary?.condition ?? summary?.text ?? null,
    icon: summary?.icon ?? null,
    temperature_c: temps.length ? temps.reduce((sum, temp) => sum + temp, 0) / temps.length : max ?? min,
    temp_min_c: min,
    temp_max_c: max,
    precipitation_probability_max: chance,
  };
  const bestTimeCandidates = hours.filter(hour => {
    const localHour = Number(hour.time.slice(11, 13));
    return localHour >= 8 && localHour <= 18 && hour.time >= (result?.weather?.observed_at || '') &&
      (Number.isFinite(hour.precipitation_probability) || Number.isFinite(hour.temperature_c));
  });
  return { weather, hours, bestTimeCandidates };
}

/**
 * Ambil cuaca saat ini dan prakiraan 16 hari.
 * @returns {Promise<{weather: object, cached: boolean}>}
 */
async function getWeather(lat, lng) {
  // Snap ke ~1.1 km — cuaca tidak berbeda dalam jarak sedekat itu.
  const g = snapToGrid(lat, lng, 2);
  const key = `openmeteo:v2:${g.lat},${g.lng}`;

  const result = await cache.wrap(key, WEATHER_TTL_SECONDS, async () => {
    const url =
      `${BASE}?latitude=${g.lat}&longitude=${g.lng}` +
      '&current=temperature_2m,relative_humidity_2m,apparent_temperature,' +
      'precipitation,weather_code,wind_speed_10m' +
      '&hourly=temperature_2m,precipitation_probability,weather_code' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      `&timezone=auto&forecast_days=${FORECAST_DAYS}`;

    const raw = await fetchJson(url, { timeoutMs: 15000, retries: 2 });
    const cur = raw.current || {};
    const code = cur.weather_code ?? 0;
    const d = describe(code);

    // Prakiraan 6 jam ke depan (untuk kartu "berangkat jam berapa")
    const hourlyForecast = (raw.hourly?.time || []).map((time, i) => {
      const weatherCode = raw.hourly.weather_code?.[i] ?? null;
      return {
        time,
        temperature_c: raw.hourly.temperature_2m?.[i] ?? null,
        precipitation_probability: raw.hourly.precipitation_probability?.[i] ?? null,
        weather_code: weatherCode,
        condition: weatherCode == null ? null : describe(weatherCode).text,
      };
    });
    const nowIso = cur.time || new Date().toISOString().slice(0, 13) + ':00';
    const hourly = hourlyForecast.filter(item => item.time >= nowIso).slice(0, 6)
      .map(({ weather_code, ...item }) => item);

    const daily = (raw.daily?.time || []).map((t, i) => ({
      date: t,
      condition: raw.daily.weather_code?.[i] == null ? null : describe(raw.daily.weather_code[i]).text,
      icon: raw.daily.weather_code?.[i] == null ? null : describe(raw.daily.weather_code[i]).icon,
      temp_max_c: raw.daily.temperature_2m_max?.[i] ?? null,
      temp_min_c: raw.daily.temperature_2m_min?.[i] ?? null,
      precipitation_probability_max:
        raw.daily.precipitation_probability_max?.[i] ?? null,
    }));

    const weather = {
      observed_at: cur.time || null,
      temperature_c: cur.temperature_2m ?? null,
      feels_like_c: cur.apparent_temperature ?? null,
      humidity_pct: cur.relative_humidity_2m ?? null,
      precipitation_mm: cur.precipitation ?? 0,
      wind_kmh: cur.wind_speed_10m ?? null,
      weather_code: code,
      condition: d.text,
      icon: d.icon,
      is_wet: isWet(code),
      timezone: raw.timezone || null,
      hourly_next_6h: hourly,
      daily,
      source: 'open-meteo',
    };
    return { weather, hourlyForecast };
  });

  return { ...result.data, cached: result.cached };
}

module.exports = { FORECAST_DAYS, forecastDate, getWeather, describe, isWet, isForecastPeriod, parseForecastSelection, visitForecast };

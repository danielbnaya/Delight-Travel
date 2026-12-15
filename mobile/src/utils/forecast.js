import { localDate, placeExposure, shortDate } from './format';

export const periods = [
  ['all', 'Sepanjang Hari', null],
  ['morning', 'Pagi', '08:00–11:00'],
  ['midday', 'Siang', '12:00–15:00'],
  ['afternoon', 'Sore', '16:00–18:00'],
];

export function forecastDate(offset = 0) {
  return new Date(Date.now() + 7 * 3600000 + offset * 86400000).toISOString().slice(0, 10);
}

export function periodLabel(period) {
  return periods.find(([key]) => key === period)?.[1];
}

export function periodHours(period) {
  return periods.find(([key]) => key === period)?.[2];
}

export function scheduleLabel(date) {
  if (!date) return 'Sekarang';
  if (date === forecastDate()) return 'Hari Ini';
  if (date === forecastDate(1)) return 'Besok';
  if (date === forecastDate(2)) return 'Lusa';
  return shortDate(date);
}

export function scheduleDateLabel(date, year = true) {
  return localDate(date).toLocaleDateString('id-ID', {
    weekday: 'short', day: 'numeric', month: 'short', ...(year && { year: 'numeric' }),
  });
}

export function matchesForecast(forecast, date, period) {
  return Boolean(forecast && forecast.date === date && forecast.period === period);
}

export function temperatureLabel(weather, range = false) {
  const min = weather?.temp_min_c;
  const max = weather?.temp_max_c;
  const degrees = weather?.temperature_c;
  if (range && Number.isFinite(min) && Number.isFinite(max) && Math.round(min) !== Math.round(max)) {
    return `${Math.round(min)}–${Math.round(max)}°C`;
  }
  const value = degrees ?? max ?? min;
  return Number.isFinite(value) ? `${Math.round(value)}°C` : '—';
}

export function visitWeatherNote(weather, place) {
  if (!weather) return null;
  const exposure = placeExposure(place);
  if (!exposure) return null;

  const condition = weather.condition || '';
  const rainChance = weather.precipitation_probability ?? weather.precipitation_probability_max;
  if (exposure !== 'indoor' && /badai petir|hujan(?: lokal)? lebat/i.test(condition)) {
    return 'Pertimbangkan geser jam kunjungan atau pilih kegiatan di dalam ruangan.';
  }
  if (rainChance >= 60 || /hujan|gerimis/i.test(condition)) {
    if (exposure === 'outdoor') return 'Siapkan jas hujan atau payung.';
    if (exposure === 'semi-outdoor') return 'Bawa payung dan cari tempat berteduh saat berada di area terbuka.';
    return 'Bawa payung untuk menuju pintu masuk destinasi.';
  }
  if (weather.temperature_c >= 33) {
    if (exposure === 'outdoor') return 'Siapkan topi, tabir surya, dan air minum.';
    if (exposure === 'semi-outdoor') return 'Bawa air minum dan manfaatkan area teduh saat berada di luar.';
  }
  return null;
}

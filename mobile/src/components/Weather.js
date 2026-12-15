import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Gradient, Icon, Txt, styles } from './Ui';
import { COLORS } from '../theme/colors';
import { clock, weatherIcon } from '../utils/format';
import { scheduleDateLabel, temperatureLabel } from '../utils/forecast';

const glyphs = {
  'rainy-outline': 'rain',
  'partly-sunny-outline': 'mixed',
  'sunny-outline': 'sun',
  'cloud-outline': 'cloud',
};

const currentPartly = require('../../assets/figma/explore-weather.svg');
const forecastColors = ['#E1EAEB', '#BECFD6', '#C8DAE0'];

function hourlyWeatherIcon(condition) {
  if (!condition || /tidak diketahui|unknown/i.test(condition)) return 'help-circle-outline';
  if (/badai|thunder/i.test(condition)) return 'thunderstorm-outline';
  if (/kabut|fog|mist/i.test(condition)) return 'cloudy-outline';
  if (/salju|snow/i.test(condition)) return 'snow-outline';
  if (/^(berawan|mendung|overcast)$/i.test(condition.trim())) return 'cloud-outline';
  return weatherIcon(condition);
}

export function VisitWeatherNote({ message }) {
  if (!message) return null;
  return <View style={[styles.panel, local.visitNote]} accessibilityLiveRegion="polite">
    <Txt kind="strong" size={12} color={COLORS.blue}>Catatan Otomatis</Txt>
    <Txt size={13}>{message}</Txt>
  </View>;
}

export function ForecastPreview({ forecast, date, loading }) {
  const weather = forecast?.weather;
  const chance = weather?.precipitation_probability_max;
  const status = loading ? 'Memuat prakiraan…' : 'Prakiraan belum tersedia';

  return <Gradient colors={forecastColors} style={[local.frame, local.compact]}>
    <View style={[styles.row, { flex: 1 }]}>
      <Icon name={hourlyWeatherIcon(weather?.condition)} size={22} color={COLORS.blue} />
      <View style={{ flex: 1 }}>
        <Txt kind="subheading" size={16}>{weather ? [temperatureLabel(weather, true), weather.condition].filter(Boolean).join(' · ') : status}</Txt>
        <Txt size={12} color={COLORS.navy}>{scheduleDateLabel(date, false)}{chance != null ? ' · Peluang hujan ' + chance + '%' : ''}</Txt>
      </View>
    </View>
  </Gradient>;
}

export function WeatherCard({
  weather, advisory, radius, date, forecast, dailyHours = [], loading, hourlyLoading,
}) {
  const summary = date ? forecast?.weather : weather;
  const chance = summary?.precipitation_probability_max;
  const message = date ? Number.isFinite(chance) && 'Peluang hujan harian hingga ' + chance + '%.' : advisory?.message;
  const status = loading ? 'Memuat prakiraan…' : date ? 'Prakiraan belum tersedia' : 'Cuaca belum tersedia';
  const observedAt = clock(weather?.observed_at);
  const glyph = weatherIcon(summary?.condition);
  const dayHours = new Map(dailyHours.map(item => [clock(item.time)?.slice(0, 2), item]));
  const hourly = date
    ? Array.from({ length: dayHours.size ? 24 : 0 }, (_, hour) => {
      const label = String(hour).padStart(2, '0');
      return { ...dayHours.get(label), label };
    })
    : (weather?.hourly_next_6h || []).slice(0, 6).map(item => ({ ...item, label: clock(item.time)?.slice(0, 2) }));
  const rows = date ? [0, 6, 12, 18].map(start => hourly.slice(start, start + 6)) : [hourly];

  return <Gradient colors={forecastColors} style={local.frame}>
    <View style={[styles.between, { alignItems: 'flex-start' }]}>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={styles.row}>
          {date ? <Icon name={hourlyWeatherIcon(summary?.condition)} size={14} color={COLORS.navy} />
            : glyph === 'partly-sunny-outline'
              ? <Image source={currentPartly} style={{ width: 13.94, height: 14 }} contentFit="contain" />
              : <Icon name={glyphs[glyph]} size={14} />}
          <Txt kind="strong" size={12} style={{ flex: 1 }}>
            {summary?.condition || status}{!date && summary?.humidity_pct != null ? ' · Kelembapan ' + summary.humidity_pct + '%' : ''}
          </Txt>
        </View>
        <Txt kind="heading" size={32}>{temperatureLabel(summary, Boolean(date))}</Txt>
        {date ? <Txt size={11} color={COLORS.navy}>{scheduleDateLabel(date, false)}</Txt>
          : observedAt ? <Txt size={11} color={COLORS.navy}>Data cuaca pukul {observedAt} WIB</Txt> : null}
      </View>
      <View style={local.radius}>
        <Txt kind="strong" size={11} color={COLORS.navy}>Radius Aktif</Txt>
        <Txt kind="mono" size={13}>{(radius / 1000).toFixed(1)} km</Txt>
      </View>
    </View>
    {message ? <Txt color={COLORS.navy}>{message}</Txt> : null}
    {date || hourly.length ? <View style={local.hourWindow}>
      <Txt kind="strong" size={11}>{date ? 'Prakiraan 24 Jam · WIB' : 'Jendela 6 Jam ke Depan'}</Txt>
      {hourly.length ? rows.map((row, index) => <View key={index} style={local.hourRow}>
        {row.map((item, slot) => <View key={item.time || slot} style={local.hour}>
          <Txt kind="mono" size={10} color={COLORS.navy}>{item.label}</Txt>
          <Icon name={hourlyWeatherIcon(item.condition)} size={14} color={COLORS.navy}
            accessibilityLabel={item.condition || 'Kondisi cuaca belum tersedia'} />
          <Txt kind="mono" size={10} color={COLORS.navy}>
            {item.temperature_c != null ? Math.round(item.temperature_c) + '°' : '—'}
          </Txt>
        </View>)}
      </View>) : <Txt size={12} color={COLORS.navy} accessibilityLiveRegion="polite">
        {hourlyLoading ? 'Memuat prakiraan per jam…' : 'Prakiraan per jam belum tersedia untuk tanggal ini.'}
      </Txt>}
    </View> : null}
  </Gradient>;
}

const local = StyleSheet.create({
  radius: { backgroundColor: '#EDF8FA', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7, gap: 2, alignItems: 'center' },
  hourWindow: { backgroundColor: '#EDF8FA', borderRadius: 14, padding: 8, gap: 6 },
  hourRow: { flexDirection: 'row', gap: 4 },
  hour: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 3,
    backgroundColor: '#DAE8EB', borderColor: COLORS.faint, borderWidth: 1, borderRadius: 10 },
  visitNote: { padding: 12, gap: 4 },
  frame: { borderWidth: 1, borderColor: '#63899A66', borderTopLeftRadius: 24, borderTopRightRadius: 12,
    borderBottomLeftRadius: 12, borderBottomRightRadius: 24, padding: 16, gap: 12 },
  compact: { flexDirection: 'row', alignItems: 'center', padding: 12 },
});

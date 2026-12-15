import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Gradient, Icon, Tag, Txt, styles } from './Ui';
import { COLORS } from '../theme/colors';
import { clock, weatherIcon } from '../utils/format';
import { periods, periodHours, periodLabel, scheduleDateLabel, temperatureLabel } from '../utils/forecast';

const glyphs = {
  'rainy-outline': 'rain',
  'partly-sunny-outline': 'mixed',
  'sunny-outline': 'sun',
  'cloud-outline': 'cloud',
};

const forecastPartly = require('../../assets/figma/schedule-partly.svg');
const currentPartly = require('../../assets/figma/explore-weather.svg');
const forecastColors = ['#E1EAEB', '#BECFD6', '#C8DAE0'];

export function VisitWeatherNote({ message }) {
  if (!message) return null;
  return <View style={[styles.panel, local.visitNote]} accessibilityLiveRegion="polite">
    <Txt kind="strong" size={12} color={COLORS.blue}>Catatan Otomatis</Txt>
    <Txt size={13}>{message}</Txt>
  </View>;
}

export function ForecastCard({ forecast, date, period, loading, onPeriod, compact }) {
  const weather = forecast?.weather;
  const chance = weather?.precipitation_probability_max;
  const label = periodLabel(period);
  const hours = periodHours(period);
  const glyph = weatherIcon(weather?.condition);
  const degrees = temperatureLabel(weather, !compact && period === 'all');
  const status = loading ? 'Memuat prakiraan…' : 'Prakiraan belum tersedia';
  const icon = glyph === 'partly-sunny-outline' && !compact
    ? <Image source={forecastPartly} style={{ width: 12.92, height: 14 }} contentFit="contain" />
    : compact ? <Icon name={glyph.replace('-outline', '')} size={22} color={COLORS.blue} />
      : <Icon name={glyphs[glyph]} size={14} />;

  if (compact) return <Gradient colors={forecastColors} style={[local.frame, local.compact]}>
    <View style={[styles.row, { flex: 1 }]}>
      {icon}
      <View style={{ flex: 1 }}>
        <Txt kind="subheading" size={16}>{weather ? [degrees, weather.condition].filter(Boolean).join(' · ') : status}</Txt>
        <Txt size={12} color={COLORS.navy}>{scheduleDateLabel(date, false)}{chance != null ? ` · Peluang hujan ${chance}%` : ''}</Txt>
      </View>
    </View>
    <Tag size={12}>{label}</Tag>
  </Gradient>;

  return <Gradient colors={forecastColors} style={local.frame}>
    <View style={[styles.between, { alignItems: 'flex-start', gap: 8 }]}>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={[styles.row, { gap: 4 }]}>
          {icon}
          <Txt kind="strong" size={12} color={COLORS.navy} style={{ flex: 1 }}>
            {weather?.condition || status}{label ? ` · ${label}${hours ? ` (${hours})` : ''}` : ''}
          </Txt>
        </View>
        <Txt kind="heading" size={32} style={{ lineHeight: 36 }}>{degrees}</Txt>
      </View>
      <View style={local.chance}>
        <Txt kind="strong" size={12} color={COLORS.navy} style={{ textAlign: 'right' }}>{'Peluang\nHujan'}</Txt>
        <Txt kind="mono" size={13} color={COLORS.blue}>{chance == null ? '—' : `${chance}%`}</Txt>
      </View>
    </View>
    {forecast?.advisory?.message ? <Txt color={COLORS.navy}>{forecast.advisory.message}</Txt> : null}
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {periods.map(([key, title]) => {
        const selected = key === period;
        return <Pressable key={key} onPress={() => onPeriod(key)} accessibilityRole="button"
          accessibilityLabel={title} accessibilityState={{ selected }} style={[local.period, selected && local.selected]}>
          <Txt kind="strong" size={12} color={selected ? COLORS.chip : COLORS.ink} style={{ textAlign: 'center' }}>
            {key === 'all' ? 'Sepanjang\nHari' : title}
          </Txt>
        </Pressable>;
      })}
    </View>
  </Gradient>;
}

export function WeatherCard({ weather, advisory, best, radius }) {
  const hourly = weather?.hourly_next_6h?.slice(0, 6) || [];
  const time = hourly.some(item => item.time === best?.time) ? clock(best.time) : null;
  const observedAt = clock(weather?.observed_at);
  const glyph = weatherIcon(weather?.condition);
  return <Gradient colors={forecastColors} style={local.frame}>
    <View style={[styles.between, { alignItems: 'flex-start' }]}>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={styles.row}>
          {glyph === 'partly-sunny-outline'
            ? <Image source={currentPartly} style={{ width: 13.94, height: 14 }} contentFit="contain" />
            : <Icon name={glyphs[glyph]} size={14} />}
          <Txt kind="strong" size={12} style={{ flex: 1 }}>
            {weather?.condition || 'Cuaca belum tersedia'}{weather?.humidity_pct != null ? ' · Kelembapan ' + weather.humidity_pct + '%' : ''}
          </Txt>
        </View>
        <Txt kind="heading" size={32}>{weather?.temperature_c != null ? Math.round(weather.temperature_c) + '°C' : '—'}</Txt>
        {observedAt ? <Txt size={11} color={COLORS.navy}>Data cuaca pukul {observedAt} WIB</Txt> : null}
      </View>
      <View style={{ width: 95, borderRadius: 8, padding: 9, backgroundColor: '#EDF8FA', alignItems: 'flex-end' }}>
        <Txt kind="strong" size={12} style={{ textAlign: 'right' }}>{'Radius\nAktif'}</Txt>
        <Txt kind="mono" size={11}>{(radius / 1000).toFixed(1)} km</Txt>
      </View>
    </View>
    {advisory?.message ? <Txt color={COLORS.navy}>{advisory.message}</Txt> : null}
    {hourly.length ? <View style={{ backgroundColor: '#EDF8FA', borderRadius: 14, padding: 8, gap: 6 }}>
      <View style={styles.between}>
        <Txt kind="strong" size={11}>Jendela 6 Jam ke Depan</Txt>
        {time ? <Txt kind="mono" size={10} color={COLORS.navy}>Saran {time} WIB</Txt> : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {hourly.map((item, index) => {
          const selected = Boolean(time) && item.time === best.time;
          return <View key={item.time || index} style={{ flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center',
            gap: 3, backgroundColor: selected ? COLORS.navy : '#DAE8EB', borderColor: COLORS.faint, borderWidth: 1, borderRadius: 10 }}>
            <Txt kind="mono" size={10} color={selected ? COLORS.background : COLORS.navy}>{clock(item.time)?.slice(0, 2)}</Txt>
            <Icon name={selected ? weatherIcon(item.condition) : glyphs[weatherIcon(item.condition)]} size={14}
              color={selected ? COLORS.background : COLORS.navy} />
            <Txt kind="mono" size={10} color={selected ? COLORS.background : COLORS.navy}>
              {item.temperature_c != null ? Math.round(item.temperature_c) + '°' : '—'}
            </Txt>
          </View>;
        })}
      </View>
    </View> : null}
  </Gradient>;
}

const local = StyleSheet.create({
  visitNote: { padding: 12, gap: 4 },
  frame: { borderWidth: 1, borderColor: '#63899A66', borderTopLeftRadius: 24, borderTopRightRadius: 12,
    borderBottomLeftRadius: 12, borderBottomRightRadius: 24, padding: 16, gap: 12 },
  compact: { flexDirection: 'row', alignItems: 'center', padding: 12 },
  chance: { width: 104, alignItems: 'flex-end', gap: 4, borderWidth: 1, borderColor: '#63899A66',
    borderTopLeftRadius: 16, borderTopRightRadius: 6, borderBottomLeftRadius: 6, borderBottomRightRadius: 16,
    paddingVertical: 8, paddingHorizontal: 12, backgroundColor: '#F5FEFFCC' },
  period: { alignItems: 'center', justifyContent: 'center', flex: 1, minHeight: 42, paddingHorizontal: 2,
    borderRadius: 99, borderWidth: 1, borderColor: '#63899A66', backgroundColor: '#F5FEFFCC' },
  selected: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
});

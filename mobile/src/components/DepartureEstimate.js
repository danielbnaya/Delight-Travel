import { useCallback } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gradient, Icon, Txt, styles } from './Ui';
import { useAuth } from '../context/AuthContext';
import useResource from '../hooks/useResource';
import { getOnTimePrediction } from '../services/PartnerMobility';
import { targetArrival, validPoint, wibParts } from '../utils/mobility';
import { COLORS } from '../theme/colors';

const modes = [
  { id: 'motorcycle', label: 'Motor', icon: 'motorcycle' },
  { id: 'car', label: 'Mobil', icon: 'car' },
];

export function useDepartureEstimate({ date, origin, destination, attempt, targetTime, vehicle }) {
  const { session } = useAuth();
  const token = session?.token;
  const hasRoute = validPoint(origin?.lat, origin?.lng) && validPoint(destination?.lat, destination?.lng);
  const arrival = targetArrival(date, targetTime);
  const requestKey = JSON.stringify([origin, destination, vehicle, date, targetTime, attempt]);

  const load = useCallback(async signal => {
    if (!attempt || !arrival || !hasRoute || !token) return null;
    try {
      const result = await getOnTimePrediction({ token, origin, destination, vehicle, targetArrival: arrival, signal });
      return { requestKey, result };
    } catch (error) {
      const message = error.status === 404 || error.status === 503
        ? 'Layanan estimasi OnTime belum tersedia.'
        : error.message;
      return { requestKey, message };
    }
  }, [arrival, attempt, destination, hasRoute, origin, requestKey, token, vehicle]);
  const prediction = useResource(load);
  const current = prediction.data?.requestKey === requestKey ? prediction.data : null;
  const result = current?.result;
  const suggestion = [result?.latestSafe, result?.fastest].find(slot => {
    const departureTime = Date.parse(slot?.departure);
    return slot?.meetsTarget === true && departureTime > Date.now() && departureTime < Date.parse(arrival);
  });
  const departure = suggestion ? wibParts(suggestion.departure) : null;
  const loading = Boolean(attempt && arrival && hasRoute && token && (!current || prediction.loading));
  let validation = null;
  if (Date.parse(`${date}T${targetTime}:00+07:00`) <= Date.now()) {
    validation = 'Jam tiba yang dipilih sudah lewat. Pilih jam atau tanggal setelah sekarang.';
  } else if (!arrival) validation = 'OnTime menerima target tiba hingga 7 hari ke depan.';
  else if (!hasRoute) validation = 'Tentukan lokasi asal dan destinasi untuk menghitung estimasi.';
  else if (!token) validation = 'Masuk untuk melihat saran OnTime.';
  const status = validation || current?.message ||
    (result && !departure ? 'Tidak ada jam berangkat yang memenuhi target tiba.' : null) ||
    (departure && departure.date !== date ? 'Jam berangkat ini jatuh pada hari sebelumnya.' : null);
  const advice = !loading && departure ? {
    vehicle,
    departure: new Date(suggestion.departure).toISOString(),
    ...(Number.isInteger(suggestion.durationMinutes) && suggestion.durationMinutes >= 0 &&
      { duration_minutes: suggestion.durationMinutes }),
  } : null;
  return { loading, status, advice, checked: Boolean(result), latest: suggestion === result?.latestSafe };
}

export default function DepartureEstimate({ estimate, vehicle, onVehicle, targetTime }) {
  const { advice, loading, status, latest } = estimate;
  const departure = advice ? wibParts(advice.departure) : null;
  return <Gradient style={[styles.panel, local.panel]}>
    <View style={local.heading}>
      <Icon name="estimateDeparture" />
      <Txt kind="subheading" color={COLORS.chip} size={16}>Saran Jam Berangkat · OnTime</Txt>
    </View>

    <View style={styles.row}>
      {modes.map(mode => {
        const active = vehicle === mode.id;
        return <Pressable key={mode.id} onPress={() => onVehicle(mode.id)} accessibilityRole="button"
          accessibilityState={{ selected: active }} hitSlop={6} style={[local.vehicle, active && local.active]}>
          <Icon name={mode.icon} size={14} tintColor={active ? COLORS.ink : COLORS.chip} />
          <Txt kind="strong" size={12} color={active ? COLORS.ink : COLORS.chip}>{mode.label}</Txt>
        </Pressable>;
      })}
    </View>

    <View style={[styles.between, local.target]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt kind="strong" size={12} color={COLORS.chip}>Target Jam Tiba di Lokasi</Txt>
        <Txt size={12} color={COLORS.faint}>Sesuai jam kunjungan yang dipilih</Txt>
      </View>
      <View style={styles.row}>
        <Txt kind="mono" size={12} color={COLORS.chip}>{targetTime} WIB</Txt>
        <Icon name="targetTime" size={12.59} />
      </View>
    </View>

    {loading ? <Txt size={12} color={COLORS.chip} accessibilityLiveRegion="polite">Menghitung saran jam berangkat…</Txt> : null}
    {!loading && departure ? <View style={local.metric} accessibilityLiveRegion="polite">
      <View style={styles.between}>
        <Txt kind="strong" size={12} color={COLORS.chip} style={{ flexShrink: 1 }}>
          {latest ? 'Berangkat Paling Lambat' : 'Saran Jam Berangkat'}
        </Txt>
        <Txt kind="mono" size={16} color={COLORS.chip} style={{ flexShrink: 0 }}>{departure.time} WIB</Txt>
      </View>
      {Number.isFinite(advice.duration_minutes)
        ? <Txt size={12} color={COLORS.faint}>Perkiraan perjalanan {advice.duration_minutes} menit.</Txt> : null}
    </View> : null}
    {status && !loading ? <Txt size={12} color={COLORS.chip} accessibilityLiveRegion="polite">{status}</Txt> : null}
  </Gradient>;
}

const local = StyleSheet.create({
  panel: { padding: 12, gap: 12, borderColor: '#35586A80', borderTopLeftRadius: 24, borderTopRightRadius: 12, borderBottomLeftRadius: 12, borderBottomRightRadius: 24 },
  heading: { flexDirection: 'row', gap: 4, alignItems: 'center', flexShrink: 1 },
  vehicle: { flex: 1, flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center',
    paddingVertical: 5, backgroundColor: '#101C2580', borderWidth: 1, borderColor: '#A3BBC44D', borderRadius: 24 },
  active: { backgroundColor: COLORS.chip, borderColor: COLORS.chip },
  target: { minHeight: 48, gap: 8, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1,
    borderColor: '#A3BBC44D', backgroundColor: '#101C2580' },
  metric: { padding: 8, gap: 2, borderRadius: 16, borderWidth: 1, borderColor: '#A3BBC433', backgroundColor: '#101C2573' },
});

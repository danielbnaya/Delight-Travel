import { useCallback, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Attribution, Button, Chip, Gradient, Header, Icon, Input, Sheet, Tag, Txt, styles } from '../components/Ui';
import { Photo, placeSetting } from '../components/Destinations';
import DepartureEstimate from '../components/DepartureEstimate';
import PhotoCredit from '../components/PhotoCredit';
import { VisitWeatherNote } from '../components/Weather';
import { useAuth } from '../context/AuthContext';
import { useTravel } from '../context/TravelContext';
import useResource from '../hooks/useResource';
import useVisitPhoto from '../hooks/useVisitPhoto';
import { categories, dateKey, distance, localDate, shortDate, weatherIcon, weekDay } from '../utils/format';
import { forecastDate, matchesForecast, scheduleLabel, temperatureLabel, visitWeatherNote } from '../utils/forecast';
import { COLORS } from '../theme/colors';

const timeLabel = date => [date.getHours(), date.getMinutes()].map(part => String(part).padStart(2, '0')).join(':');
const visitTimes = ['09:00', '11:00', '13:30', '15:30', '18:00', '20:00'];

export default function PlanFormScreen({ navigation, route }) {
  const { place, plan, visitDate } = route.params;
  const { useApi } = useAuth();
  const { coordinates, refreshPlans } = useTravel();
  const [date, setDate] = useState(plan?.planned_date || visitDate || forecastDate(1));
  const [time, setTime] = useState(plan?.planned_arrival_time || '');
  const [note, setNote] = useState(plan?.note || '');
  const [status, setStatus] = useState(plan?.status || 'planned');
  const [picker, setPicker] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [estimateAttempt, setEstimateAttempt] = useState(0);
  const [estimateOpen, setEstimateOpen] = useState(false);
  const { lat, lng } = place;
  const destination = useMemo(() => ({ lat, lng }), [lat, lng]);
  const { photos, placeholder } = useVisitPhoto(place);
  const inForecast = date >= forecastDate() && date <= forecastDate(15);
  const canLoadWeather = Boolean(time) && inForecast && Number.isFinite(lat) && Number.isFinite(lng);
  const load = useCallback(signal => canLoadWeather
    ? useApi('/context/weather', { query: { lat, lng, date }, signal })
    : null, [lat, lng, useApi, canLoadWeather, date]);
  const weather = useResource(load);
  const dates = [forecastDate(1), forecastDate(2), forecastDate(3)];
  if (inForecast && !dates.includes(date)) dates[2] = date;
  dates.sort();
  const dateForecast = matchesForecast(weather.data?.forecast, date, 'all') ? weather.data.forecast : null;
  const forecastHour = `${time.slice(0, 2)}:00`;
  const hourly = dateForecast?.hourly ?? weather.data?.weather?.hourly_next_6h ?? [];
  const visitWeather = canLoadWeather && hourly.find(item => item.time === `${date}T${forecastHour}`);
  const rainChance = visitWeather?.precipitation_probability;
  const fromExplore = !plan && date === visitDate;
  let forecastMessage = 'Prakiraan per jam belum tersedia untuk jadwal ini.';
  if (canLoadWeather && weather.loading) forecastMessage = 'Memuat prakiraan…';
  else if (canLoadWeather && weather.error) forecastMessage = 'Prakiraan cuaca belum dapat dimuat.';
  else if (dateForecast && !Array.isArray(dateForecast.hourly)) {
    forecastMessage = 'Layanan cuaca saat ini hanya mengirim data per jam untuk 6 jam ke depan.';
  }

  function selectTime(value) {
    setTime(value);
    setError(null);
  }

  function toggleEstimate() {
    if (!estimateOpen) setEstimateAttempt(value => value + 1);
    setEstimateOpen(!estimateOpen);
  }

  function openPicker(mode) {
    const initial = localDate(date);
    if (mode !== 'date') {
      const [hours, minutes] = (time || '11:00').split(':').map(Number);
      initial.setHours(hours, minutes, 0, 0);
    }
    const props = {
      value: initial, mode: mode === 'date' ? 'date' : 'time', is24Hour: true,
      minimumDate: mode === 'date' && !plan ? localDate(forecastDate()) : undefined,
      onChange: (event, value) => {
        setPicker(null);
        if (event.type !== 'set' || !value) return;
        if (mode === 'date') setDate(dateKey(value));
        else selectTime(timeLabel(value));
      },
    };
    if (Platform.OS === 'android') DateTimePickerAndroid.open(props);
    else setPicker(props);
  }

  async function submit() {
    if (busy) return;
    if (!time) {
      setError('Pilih jam kunjungan terlebih dahulu.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body = { planned_date: date, planned_arrival_time: time, planned_period: 'all', note: note.trim() };
      if (plan) {
        await useApi('/plans/' + plan.id, { method: 'PATCH', body: { ...body, status } });
      } else {
        await useApi('/plans', { method: 'POST', body: { ...body, place_id: place.id } });
      }
      refreshPlans();
      navigation.popTo('Main', { screen: 'Rencana' });
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <ScrollView keyboardShouldPersistTaps="handled" style={styles.page} contentContainerStyle={{ flexGrow: 1 }}>
    <Header variant="form" subtitle="Jadwal Perjalanan" title={plan ? 'Ubah Rencana Kunjungan' : 'Buat Rencana Kunjungan'} onBack={navigation.goBack} />
    <Sheet style={{ gap: 24 }}>
      <View style={{ gap: 4 }}>
        <View style={[styles.panel, local.corners, styles.row, local.destination]}>
          <Photo sources={photos.map(photo => photo.source)} placeholder={placeholder} shade="thumbnail" style={local.destinationPhoto}>
            <Tag kind="mono" size={12} style={local.photoScore}>{fromExplore && Number.isFinite(place.score) ? Math.round(place.score * 100) + '% cocok' : null}</Tag>
          </Photo>
          <View style={local.destinationInfo}>
            <Tag soft icon={place.category === 'alam' ? 'leaf-outline' : 'business-outline'} size={12} style={local.photoScore}>{placeSetting(place)}</Tag>
            <Txt kind="subheading" size={16}>{place.name}</Txt>
            <Txt size={12} color="#334959">{[categories[place.category]?.[0], place.address, distance(place.distance_m)].filter(Boolean).join(' · ')}</Txt>
          </View>
        </View>
        {photos[0] ? <PhotoCredit photo={photos[0]} /> : null}
      </View>
      <View style={{ gap: 12 }}>
        <View style={[styles.between, { flexWrap: 'wrap' }]}>
          <Txt kind="subheading" size={16}>Tanggal Kunjungan</Txt>
          {fromExplore ? <View style={local.sourceBadge}>
            <Txt kind="strong" size={12} color={COLORS.blue}>Dari Jelajah · {scheduleLabel(date)}</Txt>
          </View> : null}
        </View>
        <View style={[styles.row, { alignItems: 'stretch' }]}>
          {dates.map(item => {
            const chosen = date === item;
            const color = chosen ? COLORS.background : COLORS.ink;
            return <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: chosen }}
              onPress={() => setDate(item)} style={[local.dateCard, chosen && local.checkedDate]}>
              <Txt kind="strong" size={12} color={chosen ? COLORS.faint : COLORS.navy}>{item === forecastDate() ? 'Hari Ini' : item === forecastDate(1) ? 'Besok' : weekDay(item)}</Txt>
              <Txt kind="subheading" size={16} color={color}>{shortDate(item)}</Txt>
            </Pressable>;
          })}
        </View>
        <Pressable onPress={() => openPicker('date')} accessibilityRole="button" style={[styles.between, local.picker]}>
          <View style={[styles.row, local.pickerLabel]}><Icon name="date" /><Txt kind="strong" size={14} color="#334959">Ubah tanggal kunjungan</Txt></View>
          <Txt kind="mono" size={12}>{localDate(date).toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' })}</Txt>
        </Pressable>
      </View>
      <View style={{ gap: 8 }}>
        <View style={styles.between}>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt kind="subheading" size={16}>Jam Kunjungan</Txt>
            <Txt size={12} color="#334959">Jam kamu ingin tiba di destinasi</Txt>
          </View>
          {place.opening_hours ? <Txt kind="strong" size={12} color={COLORS.blue} numberOfLines={2} style={{ flexShrink: 1 }}>Buka {place.opening_hours}</Txt> : null}
        </View>
        <View style={local.timeGrid}>
          {visitTimes.map(item => {
            const selected = time === item;
            return <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected }}
              onPress={() => selectTime(item)} style={[styles.chip, local.timeOption, selected && styles.active]}>
              <Txt kind="mono" size={12} color={selected ? COLORS.chip : COLORS.ink}>{item} WIB</Txt>
              {selected ? <Txt kind="strong" size={12} color={COLORS.faint}>Dipilih</Txt> : null}
            </Pressable>;
          })}
        </View>
        <Pressable onPress={() => openPicker('time')} accessibilityRole="button"
          accessibilityLabel={`Jam kunjungan manual${time ? ` ${time} WIB` : ''}`} style={[styles.between, local.picker]}>
          <View style={[styles.row, local.pickerLabel]}><Icon name="manualTime" /><Txt kind="strong" size={14} color="#334959">Jam kunjungan manual</Txt></View>
          <Txt kind="mono" size={12}>{time ? `${time} WIB` : '—'}</Txt>
        </Pressable>
        {time ? <Gradient colors={[COLORS.chip, '#C0D1D7', '#B4C9D0']} style={[styles.panel, local.corners, local.forecast]}>
          <Txt size={12} kind="strong" color={COLORS.blue}>Cuaca di Lokasi Tujuan</Txt>
          <Txt size={12} kind="mono" color={COLORS.navy}>{shortDate(date)} · {time} WIB</Txt>
          {visitWeather ? <>
            <View style={styles.row}>
              <Icon name={weatherIcon(visitWeather.condition)} size={14} />
              <Txt kind="strong" size={12}>{[visitWeather.condition, temperatureLabel(visitWeather)].filter(Boolean).join(' · ')}</Txt>
            </View>
            {Number.isFinite(rainChance) ? <Txt size={12} kind={rainChance >= 60 ? 'strong' : undefined}>
              Peluang hujan {rainChance}%.
            </Txt> : null}
            {time !== forecastHour ? <Txt size={11} color={COLORS.navy}>Data per jam pukul {forecastHour} WIB.</Txt> : null}
          </> : <Txt size={12} accessibilityLiveRegion="polite">
            {forecastMessage}
          </Txt>}
        </Gradient> : null}
        {time ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: estimateOpen }}
          accessibilityLabel="Lihat Saran OnTime" onPress={toggleEstimate} style={[styles.between, local.estimateTrigger]}>
          <View style={[styles.row, local.pickerLabel]}>
            <Icon name="checkDeparture" />
            <Txt kind="strong" color={COLORS.chip} style={{ flexShrink: 1 }}>Lihat Saran OnTime</Txt>
          </View>
          <Icon name="estimateChevron" style={{ width: 16, height: 16, transform: [{ rotate: estimateOpen ? '0deg' : '180deg' }] }} />
        </Pressable> : null}
        {estimateAttempt > 0 ? <View style={estimateOpen ? local.estimatePanel : { display: 'none' }}>
          <DepartureEstimate date={date} origin={coordinates} destination={destination} open={estimateOpen}
            attempt={estimateAttempt} targetTime={time} />
        </View> : null}
        {picker ? <DateTimePicker {...picker} /> : null}
      </View>
      <View style={{ gap: 8 }}>
        <VisitWeatherNote message={visitWeatherNote(visitWeather, place)} />
        <Input label="Catatan Pribadi" placeholder="Tambahkan catatan" value={note} onChangeText={setNote} multiline maxLength={500} />
      </View>
      {plan ? <View style={{ gap: 8 }}>
        <Txt kind="strong">Status Rencana</Txt>
        <View style={[styles.row, { flexWrap: 'wrap' }]}>
          {[['planned', 'Direncanakan'], ['done', 'Selesai'], ['cancelled', 'Dibatalkan']].map(([key, label]) =>
            <Chip small key={key} active={status === key} onPress={() => setStatus(key)}>{label}</Chip>)}
        </View>
      </View> : null}
      {error ? <Txt color={COLORS.danger} accessibilityLiveRegion="polite">{error}</Txt> : null}
      <View style={{ gap: 8 }}>
        <Button title="Simpan Rencana Kunjungan" icon="savePlan" busy={busy} onPress={submit} />
        <Button title="Batal" variant="secondary" disabled={busy} onPress={navigation.goBack} style={{ minHeight: 38 }} />
      </View>
      <Attribution />
    </Sheet>
  </ScrollView>;
}

const local = StyleSheet.create({
  corners: { borderTopLeftRadius: 24, borderTopRightRadius: 12, borderBottomLeftRadius: 12, borderBottomRightRadius: 24 },
  destination: { gap: 0, minHeight: 92 },
  destinationPhoto: { width: 96, alignSelf: 'stretch', padding: 4, justifyContent: 'flex-end' },
  destinationInfo: { flex: 1, padding: 12, gap: 3 },
  photoScore: { paddingVertical: 2, paddingHorizontal: 8 },
  dateCard: { flex: 1, minHeight: 80, borderRadius: 16, borderWidth: 1, borderColor: '#BFC8C9',
    backgroundColor: COLORS.chip, alignItems: 'center', justifyContent: 'center', gap: 4 },
  checkedDate: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  picker: { minHeight: 38, paddingVertical: 6, paddingLeft: 12, paddingRight: 38, borderRadius: 16,
    borderWidth: 1, borderColor: '#BFC8C9', backgroundColor: COLORS.panel },
  pickerLabel: { flex: 1, gap: 4 },
  sourceBadge: { backgroundColor: '#35586A1A', borderColor: '#35586A33', borderWidth: 1, borderRadius: 99, paddingHorizontal: 8, paddingVertical: 2 },
  timeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  timeOption: { minHeight: 34, flexBasis: '47%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 5 },
  estimateTrigger: { minHeight: 38, borderRadius: 24, paddingHorizontal: 16, paddingVertical: 6, backgroundColor: COLORS.blue },
  estimatePanel: { paddingTop: 4 },
  forecast: { minHeight: 82, padding: 12, gap: 4, borderColor: '#63899A66' },
});

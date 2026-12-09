import { useCallback, useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Attribution, Button, Chip, Gradient, Header, Icon, Input, Sheet, Tag, Txt, styles } from '../components/Ui';
import { Photo, placeSetting } from '../components/Destinations';
import { useAuth } from '../context/AuthContext';
import { useTravel } from '../context/TravelContext';
import useResource from '../hooks/useResource';
import { destinationPhotos } from '../data/destinationPhotos';
import { request } from '../services/ApiService';
import { categories, clock, dateKey, daysFromToday, distance, localDate, shortDate, weatherIcon, weekDay } from '../utils/format';
import { COLORS } from '../theme/colors';

const timeLabel = date => [date.getHours(), date.getMinutes()].map(part => String(part).padStart(2, '0')).join(':');

export default function PlanFormScreen({ navigation, route }) {
  const { place, plan } = route.params;
  const { useApi } = useAuth();
  const { refreshPlans } = useTravel();
  const [date, setDate] = useState(plan?.planned_date || daysFromToday(1));
  const [time, setTime] = useState(plan?.planned_time?.slice(0, 5) || '');
  const [note, setNote] = useState(plan?.note || '');
  const [status, setStatus] = useState(plan?.status || 'planned');
  const [picker, setPicker] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const { lat, lng } = place;
  const load = useCallback(signal => Number.isFinite(lat) && Number.isFinite(lng)
    ? request('/context', { query: { lat, lng }, signal })
    : null, [lat, lng]);
  const weather = useResource(load);
  const dates = [daysFromToday(1), daysFromToday(2), daysFromToday(3)];
  const daily = weather.data?.weather?.daily || [];
  const day = daily.find(item => item.date === date);
  const best = weather.data?.best_window_6h;
  const bestTime = best?.time?.slice(0, 10) === date ? clock(best.time) : null;
  const timings = [...new Set(['09:00', bestTime || '11:00', '13:30', '14:30', time].filter(Boolean))].sort();

  function openPicker(mode) {
    const initial = localDate(date);
    if (mode === 'time') {
      const [hours, minutes] = (time || '11:00').split(':').map(Number);
      initial.setHours(hours, minutes, 0, 0);
    }
    const props = {
      value: initial, mode, is24Hour: true,
      minimumDate: mode === 'date' && !plan ? localDate(daysFromToday(0)) : undefined,
      onChange: (event, value) => {
        setPicker(null);
        if (event.type !== 'set' || !value) return;
        if (mode === 'date') setDate(dateKey(value));
        else setTime(timeLabel(value));
      },
    };
    if (Platform.OS === 'android') DateTimePickerAndroid.open(props);
    else setPicker(props);
  }

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const body = { planned_date: date, note: note.trim(), ...(time ? { planned_time: time } : {}) };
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
    <Sheet style={{ gap: 20 }}>
      <View style={[styles.panel, styles.row, { minHeight: 82 }]}>
        <Photo sources={destinationPhotos(place).map(photo => photo.source)}
          style={{ width: 95, alignSelf: 'stretch', padding: 5, justifyContent: 'flex-end' }}>
          <Tag>{Number.isFinite(place.score) ? Math.round(place.score * 100) + '% cocok' : null}</Tag>
        </Photo>
        <View style={{ flex: 1, paddingVertical: 10, paddingRight: 8, gap: 3 }}>
          <Tag soft>{placeSetting(place)}</Tag>
          <Txt kind="strong" size={16}>{place.name}</Txt>
          <Txt size={11} color={COLORS.muted}>{[categories[place.category]?.[0], place.address, distance(place.distance_m)].filter(Boolean).join(' · ')}</Txt>
        </View>
      </View>
      <View style={{ gap: 8 }}>
        <View style={styles.between}><Txt kind="strong" size={16}>Pilih Tanggal</Txt><Txt kind="strong" size={11}>Prakiraan 3 Hari</Txt></View>
        <View style={[styles.row, { alignItems: 'stretch' }]}>
          {dates.map((item, index) => {
            const chosen = date === item;
            const forecast = daily.find(value => value.date === item);
            const color = chosen ? COLORS.background : COLORS.navy;
            return <View key={item} style={{ flex: 1 }}>
              <Button title={(index ? weekDay(item) : 'Besok') + '\n' + shortDate(item)}
                variant={chosen ? 'primary' : 'secondary'} onPress={() => setDate(item)} style={{ borderRadius: 16, minHeight: 58 }} />
              {forecast ? <View style={[styles.row, { justifyContent: 'center', gap: 3, paddingTop: 4 }]}>
                <Icon name={weatherIcon(forecast.condition)} size={12} />
                <Txt kind="mono" size={10} color={chosen ? COLORS.blue : color}>{forecast.temp_max_c == null ? '—' : Math.round(forecast.temp_max_c) + '°C'}</Txt>
              </View> : null}
            </View>;
          })}
        </View>
        <Button compact variant="secondary" title={'Atau pilih tanggal lain      ' + shortDate(date)} icon="date" onPress={() => openPicker('date')} />
      </View>
      <View style={{ gap: 8 }}>
        <View style={styles.between}>
          <Txt kind="strong" size={16}>Jam Berangkat</Txt>
          {place.opening_hours ? <Txt kind="strong" size={11} numberOfLines={2} style={{ flexShrink: 1 }}>Buka {place.opening_hours}</Txt> : null}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {timings.map(item => <Chip key={item} active={time === item} onPress={() => setTime(item)}
            style={{ alignItems: 'center', width: '48%' }}>{item}{item === bestTime ? ' Optimal' : ''}</Chip>)}
        </View>
        <Button compact variant="secondary" title="Pilih jam lain" onPress={() => openPicker('time')} />
        {picker ? <DateTimePicker {...picker} /> : null}
        {day ? <Gradient colors={['#D6E5E8', '#B9CED6']} style={[styles.panel, { padding: 12, gap: 5 }]}>
          <View style={styles.between}>
            <Txt size={11} kind="mono">{shortDate(date)}{time ? ' · ' + time : ''}</Txt>
            <Txt kind="strong" size={11}>{day.condition}</Txt>
          </View>
          {day.precipitation_probability_max != null ? <Txt size={12}>Peluang hujan harian hingga {day.precipitation_probability_max}%.</Txt> : null}
        </Gradient> : null}
      </View>
      <Input label="Catatan Kunjungan" placeholder="Tambahkan catatan" value={note} onChangeText={setNote} multiline maxLength={500} />
      {plan ? <View style={{ gap: 8 }}>
        <Txt kind="strong">Status Rencana</Txt>
        <View style={[styles.row, { flexWrap: 'wrap' }]}>
          {[['planned', 'Direncanakan'], ['done', 'Selesai'], ['cancelled', 'Dibatalkan']].map(([key, label]) =>
            <Chip small key={key} active={status === key} onPress={() => setStatus(key)}>{label}</Chip>)}
        </View>
      </View> : null}
      {error ? <Txt color={COLORS.danger} accessibilityLiveRegion="polite">{error}</Txt> : null}
      <View style={{ gap: 8 }}>
        <Button title="Simpan Rencana Kunjungan" icon="calendarLight" busy={busy} onPress={submit} />
        <Button title="Batal" variant="secondary" disabled={busy} onPress={navigation.goBack} />
      </View>
      <Attribution />
    </Sheet>
  </ScrollView>;
}

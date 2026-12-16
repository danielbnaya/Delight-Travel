import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { Attribution, Button, Chips, Header, Icon, IconButton, Notice, Sheet, Tag, Txt, report, styles } from '../components/Ui';
import { VisitBusSummary } from '../components/BusAccessCard';
import { Photo, placeSetting } from '../components/Destinations';
import PhotoCredit from '../components/PhotoCredit';
import { VisitWeatherNote } from '../components/Weather';
import { useAuth } from '../context/AuthContext';
import { useTravel } from '../context/TravelContext';
import useResource from '../hooks/useResource';
import useVisitPhoto from '../hooks/useVisitPhoto';
import { busStops, visitBusArrivals } from '../services/PartnerMobility';
import { removeLocalDepartureAdvice, withLocalDepartureAdvice } from '../services/PlanDepartureStorage';
import { COLORS } from '../theme/colors';
import { categories, distance, localDate, shortDate, weekDay } from '../utils/format';
import { forecastDate, periodLabel, temperatureLabel, visitWeatherNote } from '../utils/forecast';
import { directBusRoute, metersBetween, targetArrival, validPoint, wibParts } from '../utils/mobility';

const tabs = [['all', 'Semua'], ['today', 'Hari Ini'], ['week', 'Minggu Ini']];
const statuses = { planned: 'Direncanakan', done: 'Selesai', cancelled: 'Dibatalkan' };

export default function PlansScreen({ navigation }) {
  const { useApi, session } = useAuth();
  const { coordinates, saved, planRevision, refreshPlans } = useTravel();
  const focused = useIsFocused();
  const [filter, setFilter] = useState('all');
  const [pending, setPending] = useState(null);
  const [today, setToday] = useState(() => forecastDate());
  const userId = session?.user?.id;
  const load = useCallback(signal => useApi('/plans/outlook', { signal }), [useApi]);
  const loadAll = useCallback(async signal => {
    const result = await useApi('/plans', { signal });
    const plans = await Promise.all((result.plans || []).map(plan => withLocalDepartureAdvice(userId, plan)));
    return { ...result, plans };
  }, [useApi, userId]);
  const plans = useResource(loadAll);
  const outlook = useResource(load);
  const tomorrow = forecastDate(1);
  const weekEnd = forecastDate((7 - localDate(today).getDay()) % 7);
  const forecasts = new Map((outlook.data?.plans || []).map(plan => [plan.id, plan]));
  const savedById = useMemo(() => new Map((saved.data?.saved || []).map(place => [place.place_id, place])), [saved.data]);
  const items = useMemo(() => (plans.data?.plans || [])
    .filter(plan => filter === 'all' || (filter === 'today' ? plan.planned_date === today
      : plan.planned_date >= today && plan.planned_date <= weekEnd))
    .sort((a, b) => a.planned_date.localeCompare(b.planned_date) ||
      (a.planned_arrival_time || a.planned_time || '').localeCompare(b.planned_arrival_time || b.planned_time || ''))
    .map(plan => {
      const bookmark = savedById.get(plan.place_id);
      const place = { ...bookmark, id: plan.place_id, name: plan.place_name || 'Destinasi ' + plan.place_id,
        lat: plan.lat ?? bookmark?.lat, lng: plan.lng ?? bookmark?.lng, category: plan.place_category || bookmark?.category };
      return { plan, place, showBus: plan.planned_date === today && plan.status === 'planned' };
    }), [filter, plans.data, savedById, today, weekEnd]);

  const busVisits = useMemo(() => items.filter(({ showBus, place }) => showBus && validPoint(place.lat, place.lng)), [items]);
  const canLoadStops = focused && busVisits.length > 0 && validPoint(coordinates?.lat, coordinates?.lng);
  const loadStops = useCallback(signal => canLoadStops ? busStops(signal) : null, [canLoadStops]);
  const stops = useResource(loadStops);
  const journeys = useMemo(() => {
    const matches = new Map();
    if (canLoadStops && stops.data) {
      for (const { plan, place } of busVisits) {
        const journey = directBusRoute(stops.data, coordinates, place);
        if (journey) matches.set(plan.id, journey);
      }
    }
    return matches;
  }, [busVisits, canLoadStops, coordinates, stops.data]);
  const token = session?.token;
  const loadArrivals = useCallback(signal => visitBusArrivals(journeys, token, signal), [journeys, token]);
  const arrivals = useResource(loadArrivals);
  const live = arrivals.data?.journeys === journeys && !arrivals.error ? arrivals.data : null;
  const hasJourneys = Boolean(token && journeys.size);

  useEffect(() => {
    if (!focused) return undefined;
    setToday(forecastDate());
    const timer = setInterval(() => {
      setToday(forecastDate());
      if (hasJourneys) arrivals.refresh();
    }, 30000);
    return () => clearInterval(timer);
  }, [arrivals.refresh, focused, hasJourneys]);

  const refresh = useCallback(() => {
    plans.refresh();
    outlook.refresh();
    if (canLoadStops) stops.refresh();
    if (hasJourneys) arrivals.refresh();
  }, [arrivals.refresh, canLoadStops, hasJourneys, plans.refresh, outlook.refresh, stops.refresh]);

  const seenRevision = useRef(planRevision);
  const wasFocused = useRef(focused);
  useEffect(() => {
    const returning = focused && !wasFocused.current;
    wasFocused.current = focused;
    if (focused && (returning || seenRevision.current !== planRevision)) {
      seenRevision.current = planRevision;
      refresh();
    }
  }, [focused, planRevision, refresh]);

  const savedPlaces = saved.data?.saved || [];

  async function change(id, method, body) {
    setPending(id);
    try {
      await useApi('/plans/' + id, { method, body });
      if (method === 'DELETE') await removeLocalDepartureAdvice(userId, id);
      refreshPlans();
    } catch (error) {
      report(error);
    } finally {
      setPending(null);
    }
  }

  return <ScrollView style={styles.page} contentContainerStyle={{ flexGrow: 1 }}
    refreshControl={<RefreshControl refreshing={plans.loading && Boolean(plans.data)} onRefresh={() => { refresh(); saved.refresh(); }} />}>
    <Header variant="plans" title="Rencana Kunjungan" subtitle={'Jadwal perjalananmu, dipantau\notomatis lewat prakiraan cuaca.'} />
    <Sheet style={local.sheet}>
      <Chips items={tabs} value={filter} onChange={setFilter} />
      <View style={local.visits}>
        <Txt kind="subheading" size={22}>Jadwal Mendatang</Txt>
        <Notice loading={!plans.data && plans.loading} message={plans.error} retry={plans.refresh} />
        {outlook.error ? <Notice message="Prakiraan untuk rencana belum tersedia." retry={outlook.refresh} /> : null}
        {!plans.loading && !plans.error && !items.length ? <Txt>Belum ada rencana untuk pilihan ini.</Txt> : null}
        {items.map(({ plan, place, showBus }, index) => {
          const dayLabel = plan.planned_date === today ? 'Hari ini' : plan.planned_date === tomorrow ? 'Besok' : weekDay(plan.planned_date);
          return <VisitCard key={plan.id} plan={plan} place={place} outlook={forecasts.get(plan.id)} dayLabel={dayLabel}
            busSummary={showBus ? <VisitBusSummary origin={coordinates} destination={place} journey={journeys.get(plan.id)}
              stops={stops} arrival={live?.arrivals.get(plan.id)} calculatedAt={live?.calculatedAt}
              arrivalPending={hasJourneys && arrivals.loading} /> : null}
            alternate={index % 2 === 1} disabled={pending !== null}
            onReschedule={() => navigation.navigate('PlanForm', { place, plan })}
            onEstimate={plan.status === 'planned' && targetArrival(plan.planned_date, plan.planned_arrival_time)
              ? () => navigation.navigate('PlanForm', { place, plan, showEstimate: true }) : null}
            onComplete={() => change(plan.id, 'PATCH', { status: 'done' })}
            onDelete={() => Alert.alert('Hapus rencana?', place.name, [
              { text: 'Batal', style: 'cancel' },
              { text: 'Hapus', style: 'destructive', onPress: () => change(plan.id, 'DELETE') },
            ])} />;
        })}
      </View>
      <View style={local.visits}>
        <View style={styles.between}>
          <Txt kind="subheading" size={22} style={{ flexShrink: 1 }}>Tempat Tersimpan</Txt>
          <Txt color="#334959" kind="strong" size={12}>Tanpa tanggal</Txt>
        </View>
        <Notice loading={saved.loading && !saved.data} message={saved.error} retry={saved.refresh} />
        <View style={{ gap: 8 }}>
          {savedPlaces.map(item => {
            const place = { ...item, id: item.place_id, name: item.name || 'Destinasi ' + item.place_id };
            const hasDistance = validPoint(coordinates?.lat, coordinates?.lng) && validPoint(place.lat, place.lng);
            const metadata = [categories[place.category]?.[1], hasDistance ? distance(metersBetween(coordinates, place)) : null]
              .filter(Boolean).join(' · ');
            return <View key={place.id} style={[styles.panel, styles.between, local.savedCard]}>
              <View style={{ flex: 1 }}>
                <Txt kind="subheading" size={16}>{place.name}</Txt>
                {metadata ? <Txt color="#334959" size={12}>{metadata}</Txt> : null}
              </View>
              <Button compact title="Jadwalkan" style={{ minHeight: 32 }} onPress={() => navigation.navigate('PlanForm', { place })} />
            </View>;
          })}
        </View>
      </View>
      <Attribution />
    </Sheet>
  </ScrollView>;
}

function VisitCard({ plan, place, outlook, dayLabel, busSummary, alternate, disabled, onReschedule, onEstimate, onComplete, onDelete }) {
  const { photos, placeholder } = useVisitPhoto(place);
  const [creditOpen, setCreditOpen] = useState(false);
  const photoCredit = photos[0]?.url ? photos[0] : null;
  const thumbnail = <Photo sources={photos.map(photo => photo.source)} placeholder={placeholder} shade={false} style={local.thumbnail} />;
  const period = plan.planned_period || 'all';
  const arrival = plan.planned_arrival_time;
  const sameSchedule = outlook?.planned_date === plan.planned_date && (outlook.planned_period || 'all') === period &&
    outlook.planned_time === plan.planned_time && outlook.planned_arrival_time === arrival && plan.status === 'planned';
  const forecast = sameSchedule ? outlook.forecast : null;
  const autoNote = forecast?.time ? visitWeatherNote(forecast, place) : null;
  const alert = sameSchedule && !arrival ? outlook.alert : null;
  const category = categories[place.category]?.[1];
  const setting = placeSetting(place)?.split(' · ')[0];
  const chance = forecast?.precipitation_probability_max;
  const condition = [forecast?.condition, chance == null ? null : `${chance}%`].filter(Boolean).join(' ');
  const periodName = period === 'all' ? 'Seharian' : periodLabel(period);
  const advice = plan.departure_advice;
  const departure = advice ? wibParts(advice.departure) : null;

  return <View style={[styles.panel, local.visitCard, alternate && local.alternate]}>
    <View style={local.visitHeader}>
      {photoCredit ? <Pressable accessibilityRole="button" accessibilityLabel="Kredit foto"
        accessibilityState={{ expanded: creditOpen }} onPress={() => setCreditOpen(open => !open)}>
        {thumbnail}
        <View style={local.photoInfo}><Icon name="information-circle-outline" size={14} color={COLORS.background} /></View>
      </Pressable> : thumbnail}
      <View style={local.visitSummary}>
        <Txt kind="mono" size={12} color={COLORS.blue}>{dayLabel}, {shortDate(plan.planned_date)}{arrival ? '' : ` · ${periodName}`}</Txt>
        <Txt kind="subheading" size={16}>{place.name}</Txt>
        {category ? <Txt size={12} color="#334959">{[category, setting].filter(Boolean).join(' · ')}</Txt> : null}
      </View>
      <Tag size={12} style={local.status}>{statuses[plan.status] || plan.status}</Tag>
    </View>
    {creditOpen && photoCredit ? <PhotoCredit photo={photoCredit} /> : null}
    <View style={local.visitDetails}>
      <View style={{ flex: 1 }}>
        <Txt kind="strong" color="#334959" size={12}>{arrival ? 'Jam Kunjungan' : 'Jam Berangkat'}</Txt>
        <Txt kind="mono" size={12}>{(arrival || plan.planned_time) ? `${(arrival || plan.planned_time).slice(0, 5)} WIB` : 'Belum diatur'}</Txt>
      </View>
      <View style={{ flex: 1 }}>
        <Txt kind="strong" color="#334959" size={12}>{arrival ? 'Cuaca Saat Tiba' : period === 'all' ? 'Cuaca Harian' : `Cuaca ${periodName}`}</Txt>
        <Txt kind="mono" size={12}>
          {forecast ? [temperatureLabel(forecast, !arrival && period === 'all'), condition].filter(Boolean).join(' · ') : '—'}
        </Txt>
      </View>
    </View>
    {departure ? <View style={local.visitDetails}>
      <View style={{ flex: 1 }}>
        <Txt kind="strong" color="#334959" size={12}>Saran Jam Berangkat · {advice.vehicle === 'car' ? 'Mobil' : 'Motor'}</Txt>
        <Txt kind="mono" size={12}>{departure.date !== plan.planned_date ? shortDate(departure.date) + ' · ' : ''}{departure.time} WIB</Txt>
      </View>
      {Number.isFinite(advice.duration_minutes) ? <Txt size={12}>{advice.duration_minutes} menit</Txt> : null}
    </View> : onEstimate ? <Button compact variant="secondary" title="Hitung Saran OnTime"
      disabled={disabled} onPress={onEstimate} /> : null}
    {alert?.message ? <View style={[local.alert, { backgroundColor: alert.level === 'warn' ? COLORS.warning : COLORS.chip }]}>
      <Icon name="visitWarning" />
      <Txt color={alert.level === 'warn' ? '#2C1700' : '#334959'} size={12} style={local.alertCopy}>
        {alert.level === 'warn' ? 'Peringatan hujan: ' : ''}{alert.message}
      </Txt>
    </View> : null}
    <VisitWeatherNote message={autoNote} />
    {busSummary}
    {plan.note ? <View style={{ gap: 4 }}>
      <Txt kind="strong" size={12} color="#334959">Catatan Pribadi</Txt>
      <Txt size={13}>{plan.note}</Txt>
    </View> : null}
    <View style={[styles.between, local.visitActions]}>
      <Button compact variant="secondary" icon="visitReschedule" title="Geser Tanggal" disabled={disabled}
        style={local.reschedule} onPress={onReschedule} />
      <View style={styles.row}>
        {plan.status === 'planned' ? <Button compact variant="ocean" style={local.action} icon="visitDone" title="Selesai" disabled={disabled}
          onPress={onComplete} /> : null}
        <IconButton label="Hapus rencana" icon="delete" iconSize={14} style={local.remove} disabled={disabled} onPress={onDelete} />
      </View>
    </View>
  </View>;
}

const local = StyleSheet.create({
  sheet: { gap: 24 },
  visits: { gap: 12 },
  visitCard: { padding: 16, gap: 12, borderLeftWidth: 4, borderTopLeftRadius: 12, borderTopRightRadius: 24,
    borderBottomLeftRadius: 12, borderBottomRightRadius: 24, borderColor: '#BFC8C9' },
  alternate: { borderTopLeftRadius: 24, borderTopRightRadius: 12 },
  visitHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  visitSummary: { flex: 1, minWidth: 0, gap: 4 },
  thumbnail: { width: 56, height: 56, borderRadius: 12, borderWidth: 1, borderColor: '#BFC8C9' },
  photoInfo: { position: 'absolute', right: 3, bottom: 3, padding: 2, borderRadius: 9, backgroundColor: COLORS.ink },
  status: { paddingHorizontal: 8, paddingVertical: 4, flexShrink: 1 },
  visitDetails: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: COLORS.chip,
    borderWidth: 1, borderColor: COLORS.faint, borderRadius: 12 },
  alert: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: 12, gap: 8, padding: 12 },
  alertCopy: { flex: 1, lineHeight: 18 },
  visitActions: { borderTopWidth: 1, borderColor: '#BFC8C999', paddingTop: 4 },
  action: { minHeight: 26 },
  reschedule: { minHeight: 26, backgroundColor: COLORS.background },
  remove: { width: 32, height: 32, backgroundColor: 'transparent' },
  savedCard: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 30, backgroundColor: COLORS.chip, borderColor: '#63899A66' },
});

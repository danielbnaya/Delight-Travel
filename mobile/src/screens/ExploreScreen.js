import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { Attribution, Button, Chips, Header, Notice, Sheet, Txt, styles } from '../components/Ui';
import { PlaceCard } from '../components/Destinations';
import { ForecastCard, WeatherCard } from '../components/Weather';
import { VisitCalendar, VisitSchedule } from '../components/VisitSchedule';
import LocationPicker from '../components/LocationPicker';
import { useAuth } from '../context/AuthContext';
import { useTravel } from '../context/TravelContext';
import { destinationPhotos } from '../data/destinationPhotos';
import useCommonsPhotoSearch from '../hooks/useCommonsPhotoSearch';
import usePlacePhoto from '../hooks/usePlacePhoto';
import useResource from '../hooks/useResource';
import { categories } from '../utils/format';
import { forecastDate, matchesForecast, periodLabel, scheduleLabel } from '../utils/forecast';
import { COLORS } from '../theme/colors';

const locationPin = require('../../assets/figma/explore-pin.svg');
const locationChevron = require('../../assets/figma/explore-chevron.svg');

export default function ExploreScreen({ navigation }) {
  const { session, useApi } = useAuth();
  const { coordinates, locationName, locationBusy, locationError } = useTravel();
  const [picker, setPicker] = useState(false);
  const [filter, setFilter] = useState('all');
  const [expanded, setExpanded] = useState(null);
  const [selectedDate, setSelectedDate] = useState(null);
  const [selectedPeriod, setSelectedPeriod] = useState('all');
  const [draft, setDraft] = useState(null);
  const today = forecastDate();
  const date = selectedDate && selectedDate >= today ? selectedDate : null;
  const period = date ? selectedPeriod : 'all';
  const radius = session.user.max_radius_m || 5000;
  const preferences = Object.keys(categories).map(key => session.user.preferences?.[key]);
  const requestKey = JSON.stringify([coordinates?.lat, coordinates?.lng, radius, date, period, preferences]);
  const load = useCallback(async signal => {
    if (!coordinates) return null;
    const query = { ...coordinates, radius, limit: 50, ...(date && { date, period }) };
    return { result: await useApi('/recommendations/dashboard', { signal, query }), key: requestKey };
  }, [useApi, coordinates, radius, date, period, requestKey]);
  const dashboard = useResource(load);
  const result = dashboard.data?.result;
  const locationData = result?.coordinates?.lat === coordinates?.lat &&
    result?.coordinates?.lng === coordinates?.lng ? result : null;
  const data = dashboard.data?.key === requestKey ? locationData : null;
  const forecast = matchesForecast(data?.forecast, date, period) ? data.forecast : null;
  const availableDates = (locationData?.forecast_dates || []).filter(value => value >= today && value <= forecastDate(15));
  const loadHourly = useCallback(signal => coordinates && !date && data?.weather && !data.weather.hourly_next_6h
    ? useApi('/context/weather', { signal, query: coordinates })
    : null, [coordinates, data?.weather, date, useApi]);
  const hourly = useResource(loadHourly);
  const loadPreview = useCallback(signal => coordinates && draft
    ? useApi('/context/weather', { signal, query: { ...coordinates, date: draft, period } })
    : null, [coordinates, draft, period, useApi]);
  const preview = useResource(loadPreview);
  const previewForecast = preview.data?.coordinates?.lat === coordinates?.lat &&
    preview.data?.coordinates?.lng === coordinates?.lng && matchesForecast(preview.data?.forecast, draft, period)
    ? preview.data.forecast : null;
  const categoryKey = requestKey + '|' + filter;
  const loadCategory = useCallback(async signal => {
    if (!coordinates || filter === 'all') return null;
    const result = await useApi('/recommendations', {
      signal, query: { ...coordinates, radius, category: filter, limit: 50, ...(date && { date, period }) },
    });
    return { key: categoryKey, places: result.recommendations, forecast: result.forecast };
  }, [coordinates, filter, radius, date, period, categoryKey, useApi]);
  const category = useResource(loadCategory);
  const refresh = () => {
    dashboard.refresh();
    hourly.refresh();
    if (draft) preview.refresh();
    if (filter !== 'all') category.refresh();
  };
  const categoryItems = [['all', 'Semua'], ...Object.entries(categories).map(([key, [label]]) => [key, label])];
  const categoryResult = category.data?.key === categoryKey ? category.data : null;
  const places = filter === 'all' ? (date && !forecast ? [] : data?.recommendations || [])
    : categoryResult && (!date || matchesForecast(categoryResult.forecast, date, period)) ? categoryResult.places || [] : [];
  const expandedId = expanded && expanded.coordinates === coordinates && expanded.radius === radius
    ? expanded.placeId : null;
  const expandedPlace = places.find(place => place.id === expandedId);
  const expandedLinked = Boolean(expandedPlace && destinationPhotos(expandedPlace).length);
  // Foto fallback dari backend dibagi dengan kartu (tanpa permintaan ganda)
  const serverPhoto = usePlacePhoto(expandedPlace, Boolean(expandedPlace && !expandedLinked));
  const searchPhoto = Boolean(expandedPlace && !expandedLinked && serverPhoto.done && !serverPhoto.photo);
  const photos = useCommonsPhotoSearch(expandedPlace, searchPhoto);
  const matchedPhoto = photos.matches[0];
  let photoStatus = null;
  if (expandedPlace && !expandedLinked && serverPhoto.loading) {
    photoStatus = 'Mencari foto destinasi…';
  } else if (searchPhoto && !matchedPhoto) {
    photoStatus = photos.loading ? 'Mencari foto destinasi…' : photos.error || 'Foto destinasi belum tersedia.';
  }
  const choosingCategory = filter !== 'all' && !category.error && !categoryResult;
  const destinationsUnavailable = filter === 'all' && data?.meta?.degraded_sources?.includes('overpass');
  const weatherFallback = hourly.data?.coordinates?.lat === coordinates?.lat &&
    hourly.data?.coordinates?.lng === coordinates?.lng
    ? hourly.data : null;
  const weather = weatherFallback ? { ...data?.weather, ...weatherFallback.weather } : data?.weather;
  const heading = scheduleLabel(date) + (date && period !== 'all' ? ` ${periodLabel(period)}` : '');

  function selectSchedule(nextDate, nextPeriod = 'all') {
    setSelectedDate(nextDate);
    setSelectedPeriod(nextPeriod);
    setExpanded(null);
    setDraft(null);
  }

  return <ScrollView style={styles.page} contentContainerStyle={{ flexGrow: 1 }}
    refreshControl={coordinates ? <RefreshControl refreshing={dashboard.loading && Boolean(data)} onRefresh={refresh} /> : undefined}>
    <Header variant="explore">
      <Pressable onPress={() => setPicker(true)} accessibilityRole="button" accessibilityLabel="Ubah lokasi" style={[styles.row, { alignSelf: 'flex-start', gap: 4 }]}>
        <Image source={locationPin} style={{ width: 16, height: 16 }} contentFit="contain" />
        <Txt color={COLORS.background} kind="subheading" size={16} numberOfLines={1} style={{ flexShrink: 1 }}>
          {locationName || locationData?.location?.label || 'Pilih lokasi'}
        </Txt>
        <Image source={locationChevron} style={{ width: 14, height: 14 }} contentFit="contain" />
      </Pressable>
    </Header>
    <Sheet style={{ paddingTop: 16, gap: draft ? 16 : 24 }}>
      {!coordinates ? <>
        <Notice loading={locationBusy} message={locationError} />
        <Button title="Cari nama kota" onPress={() => setPicker(true)} />
      </> : <>
        {locationData ? <VisitSchedule date={date} period={period} draft={draft} availableDates={availableDates}
          onSelect={selectSchedule}
          onToggleCalendar={() => setDraft(draft ? null : availableDates.includes(date) ? date : availableDates[0])} /> : null}
        {draft && availableDates.includes(draft) ? <>
          <VisitCalendar dates={availableDates} selected={draft} onSelect={setDraft} onApply={() => selectSchedule(draft, period)} />
          <ForecastCard compact forecast={previewForecast} date={draft} period={period} loading={preview.loading} />
          <Notice message={preview.error} retry={preview.refresh} />
        </> : <>
          {!locationData && dashboard.loading ? <Txt color={COLORS.muted}>Memuat cuaca dan rekomendasi destinasi…</Txt> : null}
          <Notice loading={!data && !locationData && dashboard.loading} message={dashboard.error} retry={dashboard.refresh} />
          {date && locationData ? <ForecastCard forecast={forecast} date={date} period={period}
            loading={dashboard.loading || !data && !dashboard.error} onPeriod={value => selectSchedule(date, value)} /> : null}
          {!date && data ? <WeatherCard weather={weather} advisory={data.advisory}
            best={weatherFallback?.best_window_6h ?? data.best_window_6h} radius={data.radius_m || radius} /> : null}
          {locationData ? <>
            <Chips items={categoryItems} value={filter} onChange={value => {
              if (value !== filter) setExpanded(null);
              setFilter(value);
            }} />
            <View style={{ gap: 12 }}>
              <View style={styles.between}>
                <Txt kind="subheading" size={22} style={{ flex: 1, lineHeight: 28 }}>{'Rekomendasi untuk\n' + heading}</Txt>
                {locationData.total_nearby != null && !locationData.meta?.degraded_sources?.includes('overpass')
                  ? <Txt kind="mono" size={11}>{locationData.total_nearby} titik OSM</Txt> : null}
              </View>
              {data?.meta?.stale ? <Txt size={12} color={COLORS.muted}>Menampilkan data destinasi dari cache.</Txt> : null}
              {filter !== 'all' ? <Notice loading={choosingCategory} message={category.error} retry={category.refresh} /> : null}
              {filter === 'all' && !data && !dashboard.error ? <Notice loading /> : null}
              {destinationsUnavailable ? <Notice loading={dashboard.loading}
                message="Data destinasi dari OpenStreetMap belum bisa dimuat." retry={dashboard.refresh} /> : null}
              {data && !destinationsUnavailable && !places.length && !choosingCategory && (filter === 'all' || !category.error)
                ? <Txt>Belum ada rekomendasi untuk pilihan ini.</Txt> : null}
              {places.map((place, index) => {
                const isExpanded = expandedId === place.id;
                return <PlaceCard key={place.id} place={place} featured={isExpanded} topPick={index === 0}
                  alternateCorners={index % 2 === 1}
                  matchedPhoto={isExpanded ? matchedPhoto : null} photoStatus={isExpanded ? photoStatus : null}
                  onOpen={() => {
                    if (isExpanded) navigation.navigate('Detail', { place, ...(date && { visitDate: date, visitPeriod: period }) });
                    else setExpanded({ placeId: place.id, coordinates, radius });
                  }} />;
              })}
            </View>
            <Attribution />
          </> : null}
        </>}
      </>}
    </Sheet>
    {picker ? <LocationPicker onClose={() => setPicker(false)} /> : null}
  </ScrollView>;
}

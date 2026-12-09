import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Button, Icon, IconButton, Tag, Txt, report, styles } from './Ui';
import PhotoCredit from './PhotoCredit';
import { categories, distance } from '../utils/format';
import { destinationPhotos } from '../data/destinationPhotos';
import { useTravel } from '../context/TravelContext';
import { COLORS } from '../theme/colors';

export function Photo({ source, sources = source ? [source] : [], style, children, shade = true, onUnavailable }) {
  const [failed, setFailed] = useState(() => new Set());
  const current = sources.find(candidate => !failed.has(candidate.uri || candidate));
  const key = current?.uri || current;

  return <View style={[local.photo, style]}>
    {current ? <Image key={key} source={current} contentFit="cover" style={StyleSheet.absoluteFill} cachePolicy="memory-disk"
      onError={() => {
        setFailed(previous => new Set(previous).add(key));
        if (sources.every(candidate => (candidate.uri || candidate) === key || failed.has(candidate.uri || candidate))) {
          onUnavailable?.();
        }
      }} /> : (
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, local.photoPlaceholder]}>
        <Icon name="image-outline" size={24} color={COLORS.muted} />
      </View>
    )}
    {shade ? <LinearGradient pointerEvents="none" colors={['rgba(16,28,37,0.24)', 'transparent', 'rgba(16,28,37,0.72)']}
      locations={[0, 0.42, 1]} style={StyleSheet.absoluteFill} /> : null}
    {children}
  </View>;
}

export function Bookmark({ place, style, light = false, remove = false }) {
  const { isSaved, toggleSaved } = useTravel();
  const [busy, setBusy] = useState(false);
  const saved = isSaved(place.id, place.saved);
  return <IconButton style={style}
    disabled={busy}
    label={saved ? 'Hapus ' + place.name + ' dari Tersimpan' : 'Simpan ' + place.name}
    icon={remove ? 'unsave' : saved ? 'bookmark-sharp' : light ? 'bookmarkLight' : 'bookmark'}
    color={remove ? COLORS.danger : light ? COLORS.background : COLORS.blue}
    onPress={async () => {
      setBusy(true);
      try { await toggleSaved(place); } catch (error) { report(error); } finally { setBusy(false); }
    }} />;
}

export function placeSetting(place) {
  if (place.category === 'alam') return 'Outdoor';
  if (place.category === 'hiburan' || /gedung sate.*taman/i.test(place.name || '')) return 'Semi-Outdoor';
  if (place.category) return 'Indoor · Aman Hujan';
  return null;
}

export function PlaceCard({ place, featured, topPick, savedList, matchedPhoto, photoStatus, onOpen, onPlan }) {
  const category = categories[place.category]?.[0];
  const metadata = [category, place.address, distance(place.distance_m)].filter(Boolean).join(' · ');
  const score = Number.isFinite(place.score) ? Math.round(place.score * 100) + '% cocok' : null;
  const sources = destinationPhotos(place, matchedPhoto ? [matchedPhoto] : []).map(photo => photo.source);
  const openHint = featured || savedList ? 'Buka detail destinasi' : 'Perbesar kartu destinasi';
  if (featured) {
    return <View style={styles.panel}>
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={place.name}
        accessibilityHint={openHint} accessibilityState={savedList ? undefined : { expanded: true }}>
        <Photo sources={sources} style={{ aspectRatio: 16 / 9, justifyContent: 'space-between', padding: 10 }}>
          <View style={[styles.row, { paddingRight: 40 }]}>
            <Tag>{score}</Tag>{topPick ? <Tag soft>Pilihan Utama</Tag> : null}
          </View>
          <View style={styles.between}>
            <Tag soft>{placeSetting(place)}</Tag>
            <Txt kind="mono" color={COLORS.background} size={11}>{distance(place.distance_m)}</Txt>
          </View>
        </Photo>
        <View style={{ padding: 14, gap: 4 }}>
          <Txt kind="subheading" size={19}>{place.name}</Txt>
          <Txt color={COLORS.muted} size={12}>{metadata}</Txt>
          {place.reasons?.[0] ? <Txt color={COLORS.navy} style={{ marginTop: 6 }}>{place.reasons[0]}</Txt> : null}
          {photoStatus ? <Txt size={12} color={COLORS.muted} accessibilityLiveRegion="polite">{photoStatus}</Txt> : null}
        </View>
      </Pressable>
      {matchedPhoto ? <View style={{ paddingHorizontal: 14, paddingBottom: 12 }}><PhotoCredit photo={matchedPhoto} /></View> : null}
      {!savedList ? <Bookmark place={place} style={[local.bookmark, local.bookmarkOnPhoto]} light /> : (
        <View style={[styles.row, { padding: 12, paddingTop: 0 }]}>
          <Button style={{ flex: 1 }} compact title="Buat Rencana" icon="calendarSmall" onPress={onPlan} />
          <Bookmark place={place} remove />
        </View>
      )}
    </View>;
  }

  const thumbnail = (
    <Photo sources={sources} style={local.thumbnail}>
      <Tag>{score}</Tag>
    </Photo>
  );
  const summary = <>
    <View style={{ paddingRight: savedList ? 0 : 37, gap: 3 }}>
      <Txt kind="strong" size={15} numberOfLines={2}>{place.name}</Txt>
      <Txt size={11} color={COLORS.muted} numberOfLines={1}>{metadata}</Txt>
    </View>
    <Tag soft color={place.category === 'alam' ? '#A54F22' : undefined}>{placeSetting(place)}</Tag>
  </>;

  if (!savedList) {
    return <View style={styles.panel}>
      <Pressable style={local.compactRow} onPress={onOpen} accessibilityRole="button" accessibilityLabel={place.name}
        accessibilityHint={openHint} accessibilityState={{ expanded: false }}>
        {thumbnail}
        <View style={local.compactBody}>{summary}</View>
      </Pressable>
      <Bookmark place={place} style={local.bookmark} />
    </View>;
  }

  return <View style={[styles.panel, local.compactRow]}>
    <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={place.name}>
      {thumbnail}
    </Pressable>
    <View style={local.compactBody}>
      <Pressable style={{ gap: 5 }} onPress={onOpen} accessibilityRole="button">{summary}</Pressable>
      <View style={styles.row}>
        <Button compact style={{ flex: 1 }} title="Buat Rencana" icon="calendarCompact" onPress={onPlan} />
        <Bookmark place={place} remove />
      </View>
    </View>
  </View>;
}

const local = StyleSheet.create({
  photo: { backgroundColor: COLORS.chip, overflow: 'hidden' },
  photoPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  compactRow: { flexDirection: 'row' },
  compactBody: { flex: 1, padding: 10, gap: 5, justifyContent: 'center' },
  thumbnail: { width: 112, minHeight: 100, flexGrow: 1, justifyContent: 'flex-end', padding: 6 },
  bookmark: { position: 'absolute', right: 10, top: 10 },
  bookmarkOnPhoto: { backgroundColor: 'rgba(16,28,37,0.72)', borderColor: COLORS.blue },
});

import { useState } from 'react';
import { Keyboard, Modal, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Input, Notice, Txt, styles } from './Ui';
import { useAuth } from '../context/AuthContext';
import { useTravel } from '../context/TravelContext';
import { COLORS } from '../theme/colors';

export default function LocationPicker({ onClose, onSelect = onClose }) {
  const { locate, chooseCity, locationBusy, locationError } = useTravel();
  const { useApi } = useAuth();
  const [query, setQuery] = useState('');
  const [response, setResponse] = useState(null);
  const [searching, setSearching] = useState(false);
  const term = query.trim();
  const current = response?.term === term ? response : null;

  async function search() {
    if (searching) return;
    if (term.length < 3) return setResponse({ term, error: 'Masukkan minimal 3 huruf nama lokasi.' });
    Keyboard.dismiss();
    setSearching(true);
    setResponse(null);
    try {
      const data = await useApi('/context/search', { query: { q: term } });
      const results = (data.results || []).filter(city => Number.isFinite(city.lat) && Number.isFinite(city.lng));
      setResponse({ term, results });
    } catch (error) {
      setResponse({ term, error: error.message });
    } finally {
      setSearching(false);
    }
  }

  return <Modal visible animationType="slide" onRequestClose={onClose}>
    <SafeAreaView style={styles.page}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 24, gap: 12 }}>
        <Txt kind="heading" size={28}>Pilih Lokasi</Txt>
        {locationError ? <Txt>{locationError}</Txt> : null}
        <Button title="Gunakan lokasi saat ini" icon="find" variant="secondary" busy={locationBusy}
          onPress={async () => { if (await locate()) onSelect(); }} />
        <Txt size={12} color={COLORS.muted}>Pencarian lokasi mencakup Kota Bandung dan Kabupaten Bandung.</Txt>
        <Input label="Cari lokasi" accessibilityLabel="Nama lokasi" value={query} onChangeText={setQuery} onSubmitEditing={search} returnKeyType="search" />
        <Button title="Cari Lokasi" busy={searching} onPress={search} />
        <Notice message={current?.error || (current?.results?.length === 0 ? 'Lokasi tidak ditemukan di Kota Bandung atau Kabupaten Bandung.' : null)} />
        {current?.results?.map((city, index) => <Button key={city.lat + ':' + city.lng + ':' + index} variant="secondary"
          title={city.display_name || city.label || city.city} onPress={() => { chooseCity(city); onSelect(); }} />)}
        <View style={{ marginTop: 8 }}><Button title="Kembali" variant="secondary" onPress={onClose} /></View>
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}

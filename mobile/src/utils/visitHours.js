import OpeningHours from 'opening_hours';

export function parseOpeningHours(value, lat, lng) {
  if (!value) return null;
  try {
    return new OpeningHours(value, {
      lat,
      lon: lng,
      address: { country_code: 'id', state: 'Jawa Barat' },
    });
  } catch {
    return null;
  }
}

export function visitTimeError(date, time, openingHours, now = Date.now()) {
  if (Date.parse(date + 'T' + time + ':00+07:00') <= now) return 'Jam kunjungan ini sudah lewat.';
  if (!openingHours) return null;

  try {
    // The OSM parser reads local clock fields. Feed it the intended Bandung wall time.
    const local = new Date(date + 'T' + time + ':00');
    if (openingHours.getStateString(local, true) === 'closed') {
      return 'Destinasi tutup pada tanggal dan jam yang dipilih.';
    }
  } catch {
    // Tags with an unresolved calendar rule cannot safely rule out a visit.
  }
  return null;
}

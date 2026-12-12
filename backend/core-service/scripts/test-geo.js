/** Tes area layanan (Kota + Kabupaten Bandung). Jalankan: node scripts/test-geo.js */
const assert = require('assert');
const { assertInServiceArea, isInServiceArea } = require('../src/lib/geo');

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('  ok -', name); };

delete process.env.SERVICE_AREA_ENABLED;

t('titik di dalam Kota Bandung diterima (Gedung Sate)', () => assert.ok(isInServiceArea(-6.9025, 107.6187)));
t('Soreang / Alun-alun Soreang (Kab. Bandung) diterima', () => {
  assert.ok(isInServiceArea(-7.0254, 107.5199));
  assert.ok(isInServiceArea(-7.03722, 107.51667));
});
t('Cimahi, Lembang, Sumedang, dan Garut ditolak walau masuk kotak lama', () => {
  assert.ok(!isInServiceArea(-6.8731527, 107.5423099));
  assert.ok(!isInServiceArea(-6.8111033, 107.6171239));
  assert.ok(!isInServiceArea(-6.8366919, 107.9290703));
  assert.ok(!isInServiceArea(-7.2162774, 107.9014912));
});
t('Jakarta, Surabaya, Singapura ditolak', () => {
  assert.ok(!isInServiceArea(-6.2088, 106.8456));
  assert.ok(!isInServiceArea(-7.2575, 112.7521));
  assert.ok(!isInServiceArea(1.3521, 103.8198));
});
t('assertInServiceArea melempar 422 out_of_service_area', () => {
  assert.throws(() => assertInServiceArea(-6.2088, 106.8456), (e) => e.status === 422 && e.code === 'out_of_service_area');
});
t('koordinat tidak valid tetap 400', () => {
  assert.throws(() => assertInServiceArea('abc', 107), (e) => e.status === 400);
});
t('SERVICE_AREA_ENABLED=false mematikan batas', () => {
  process.env.SERVICE_AREA_ENABLED = 'false';
  assert.ok(isInServiceArea(-6.2088, 106.8456));
  delete process.env.SERVICE_AREA_ENABLED;
});
t('SERVICE_AREA_BBOX lama tidak memperluas wilayah administratif', () => {
  process.env.SERVICE_AREA_BBOX = '-7.35,107.30,-6.78,107.95';
  assert.ok(!isInServiceArea(-6.8731527, 107.5423099));
  assert.ok(isInServiceArea(-6.9025, 107.6187));
  delete process.env.SERVICE_AREA_BBOX;
});
console.log(`\n${n} tes geo lulus`);

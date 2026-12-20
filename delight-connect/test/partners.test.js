/**
 * Uji endpoint mitra untuk aplikasi mobile (/api/partners/*) tanpa internet.
 * fetch diganti tiruan: DELIGHT /auth/me, OnTime /predict, Bis.In /arrivals.
 *
 * Jalankan: npm test
 */

process.env.NODE_ENV = 'test';
process.env.BISIN_API_KEY = 'bisin_test_key';
process.env.ONTIME_API_KEY = 'y'.repeat(32);
process.env.DELIGHT_BASE = 'https://delight.test/api';
process.env.BISIN_BASE = 'https://bisin.test';
process.env.ONTIME_BASE = 'https://ontime.test/api';
process.env.ONTIME_PREDICT_TIMEOUT_MS = '300';

const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const cache = require('../src/lib/cache');
const { resetBreakers } = require('../src/lib/http');
const calllog = require('../src/lib/calllog');
const { validatePrediction, resetSessions } = require('../src/routes/partners');

const GOOD_TOKEN = 'jwt.valid.token';
const ARRIVALS = {
  stop: { id: 'xv8s81a9v80lzwa', name: 'Dago Simpang' },
  arrivals: [{ bus_id: 'p7', route: { id: 'rC', code: 'C' }, eta_minutes: 4, occupancy: { percentage: 20 } }],
};

let behavior;
const seen = [];
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const realFetch = global.fetch;
global.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.startsWith('http://127.0.0.1')) return realFetch(url, opts);
  seen.push({ url: u, headers: opts.headers || {}, method: opts.method || 'GET', body: opts.body });
  const svc = u.includes('bisin.test') ? 'bisin' : u.includes('ontime.test') ? 'ontime' : 'delight';
  const mode = behavior[svc];
  if (mode === 'timeout') {
    await new Promise((_, reject) =>
      opts.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))
    );
  }
  if (mode === 'down') throw new TypeError('fetch failed');
  if (mode === 401) return json({ message: 'Valid credentials required' }, 401);
  if (mode === 500) return json({ error: 'boom' }, 500);

  if (svc === 'delight' && u.endsWith('/auth/me')) {
    return opts.headers?.Authorization === `Bearer ${GOOD_TOKEN}` ? json({ user: { id: 1 } }) : json({ error: 'invalid_token' }, 401);
  }
  if (svc === 'ontime' && u.endsWith('/predict')) {
    const body = JSON.parse(opts.body);
    return json({ targetArrival: body.targetArrival, slots: [], latestSafe: { departure: '2026-12-21T09:30:00+07:00', meetsTarget: true }, fastest: null });
  }
  if (svc === 'bisin' && u.includes('/bisin/arrivals')) return json(ARRIVALS);
  return json({ error: 'unexpected ' + u }, 500);
};

const app = require('../src/index');
let server;
let base;

async function call(path, { method = 'GET', token, body } = {}) {
  if (!server) {
    server = http.createServer(app).listen(0);
    await new Promise((r) => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
    server.unref();
  }
  const r = await realFetch(base + path, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, headers: r.headers, body: await r.json() };
}

const target = () => new Date(Date.now() + 3 * 3600 * 1000).toISOString().replace(/\.\d{3}Z$/, '+00:00');
const predictBody = () => ({ origin: [-6.8915, 107.6107], destination: [-6.9008, 107.6214], vehicle: 'motorcycle', targetArrival: target() });

beforeEach(() => {
  behavior = { delight: 'ok', bisin: 'ok', ontime: 'ok' };
  seen.length = 0;
  cache.clear();
  resetBreakers();
  resetSessions();
  calllog.clear();
});

test('health tidak butuh login dan melaporkan key mitra', async () => {
  const { status, body } = await call('/api/partners/health');
  assert.equal(status, 200);
  assert.equal(body.ontime, true);
  assert.equal(body.bisin, true);
});

test('tanpa token -> 401, token salah -> 401', async () => {
  assert.equal((await call('/api/partners/bisin/arrivals?stop_id=abc')).status, 401);
  const bad = await call('/api/partners/bisin/arrivals?stop_id=abc', { token: 'palsu' });
  assert.equal(bad.status, 401);
  assert.equal(bad.body.error, 'invalid_session');
  assert.ok(!seen.some((s) => s.url.includes('bisin.test')), 'Bis.In tidak dipanggil bila sesi tidak valid');
});

test('predict OnTime diteruskan dengan X-API-Key, respons OnTime utuh', async () => {
  const body = predictBody();
  const r = await call('/api/partners/ontime/predict', { method: 'POST', token: GOOD_TOKEN, body });
  assert.equal(r.status, 200);
  assert.equal(r.body.latestSafe.departure, '2026-12-21T09:30:00+07:00');
  const sent = seen.find((s) => s.url.endsWith('/predict'));
  assert.equal(sent.headers['X-API-Key'], 'y'.repeat(32));
  assert.deepEqual(JSON.parse(sent.body).origin, body.origin);
  assert.equal(r.headers.get('x-delight-cache'), 'miss');
});

test('path tanpa prefiks /api juga bekerja', async () => {
  const r = await call('/partners/bisin/arrivals?stop_id=xv8s81a9v80lzwa', { token: GOOD_TOKEN });
  assert.equal(r.status, 200);
});

test('arrivals Bis.In diteruskan, sesi di-cache (auth/me sekali saja)', async () => {
  const a = await call('/api/partners/bisin/arrivals?stop_id=xv8s81a9v80lzwa', { token: GOOD_TOKEN });
  assert.equal(a.status, 200);
  assert.equal(a.body.arrivals[0].eta_minutes, 4);
  const b = await call('/api/partners/bisin/arrivals?stop_id=xv8s81a9v80lzwa', { token: GOOD_TOKEN });
  assert.equal(b.headers.get('x-delight-cache'), 'hit');
  assert.equal(seen.filter((s) => s.url.endsWith('/auth/me')).length, 1);
  const arr = seen.find((s) => s.url.includes('/bisin/arrivals'));
  assert.equal(arr.headers['X-API-Key'], 'bisin_test_key');
});

test('key mitra dan token tidak masuk log pemanggilan', async () => {
  await call('/api/partners/ontime/predict', { method: 'POST', token: GOOD_TOKEN, body: predictBody() });
  await call('/api/partners/bisin/arrivals?stop_id=xv8s81a9v80lzwa', { token: GOOD_TOKEN });
  const logged = JSON.stringify(calllog.recent(200));
  for (const secret of ['bisin_test_key', 'y'.repeat(32), GOOD_TOKEN]) assert.ok(!logged.includes(secret));
});

test('validasi input', async () => {
  const bad = { ...predictBody(), vehicle: 'pesawat' };
  assert.equal((await call('/api/partners/ontime/predict', { method: 'POST', token: GOOD_TOKEN, body: bad })).status, 400);
  assert.equal((await call('/api/partners/bisin/arrivals?stop_id=../x', { token: GOOD_TOKEN })).status, 400);
  const now = Date.parse('2026-12-20T03:00:00Z');
  assert.equal(validatePrediction({ ...predictBody(), targetArrival: '2026-12-20T12:00:00' }, now).ok, false);
  assert.equal(validatePrediction({ ...predictBody(), targetArrival: '2026-12-30T12:00:00+07:00' }, now).ok, false);
  assert.equal(validatePrediction({ ...predictBody(), targetArrival: '2026-12-21T12:00:00+07:00' }, now).ok, true);
});

test('OnTime menolak key (401) -> 503 kredensial, bukan crash', async () => {
  behavior.ontime = 401;
  const r = await call('/api/partners/ontime/predict', { method: 'POST', token: GOOD_TOKEN, body: predictBody() });
  assert.equal(r.status, 503);
  assert.equal(r.body.error, 'partner_credentials');
  assert.match(r.body.message, /OnTime/);
});

test('OnTime timeout -> 503 dengan pesan dan retry_after', async () => {
  behavior.ontime = 'timeout';
  const r = await call('/api/partners/ontime/predict', { method: 'POST', token: GOOD_TOKEN, body: predictBody() });
  assert.equal(r.status, 503);
  assert.equal(r.body.error, 'partner_unavailable');
  assert.equal(r.body.retry_after_seconds, 30);
});

test('Bis.In mati setelah pernah sukses -> data lama ditandai stale', async () => {
  await call('/api/partners/bisin/arrivals?stop_id=xv8s81a9v80lzwa', { token: GOOD_TOKEN });
  cache.set('bisin:arrivals:xv8s81a9v80lzwa', cache.get('bisin:arrivals:xv8s81a9v80lzwa').value, -1);
  behavior.bisin = 'down';
  const r = await call('/api/partners/bisin/arrivals?stop_id=xv8s81a9v80lzwa', { token: GOOD_TOKEN });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-delight-cache'), 'stale');
});

test('DELIGHT mati -> sesi tidak bisa diverifikasi, 503 jelas', async () => {
  behavior.delight = 'down';
  const r = await call('/api/partners/bisin/arrivals?stop_id=abc', { token: GOOD_TOKEN });
  assert.equal(r.status, 503);
  assert.equal(r.body.error, 'auth_unavailable');
});

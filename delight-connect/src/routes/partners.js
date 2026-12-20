/**
 * Endpoint mitra untuk aplikasi mobile DELIGHT TRAVEL.
 *
 * Sebelumnya dilayani partner-gateway di STB. Sekarang pindah ke delight-connect
 * (berjalan di luar STB) dengan path dan bentuk respons yang sama, jadi APK
 * cukup mengganti EXPO_PUBLIC_PARTNER_API_URL.
 *
 *   GET  /api/partners/health
 *   POST /api/partners/ontime/predict      diteruskan ke OnTime POST /predict
 *   GET  /api/partners/bisin/arrivals      diteruskan ke Bis.In GET /api/bisin/arrivals
 *
 * Aturan:
 *  - Pemanggil wajib login DELIGHT TRAVEL (Authorization: Bearer <JWT>). Token
 *    diperiksa ke DELIGHT GET /auth/me; hasil valid di-cache 5 menit per token
 *    (yang disimpan hanya hash SHA-256 token, bukan token mentah).
 *  - Key mitra hanya ada di .env layanan ini, tidak pernah dikirim ke aplikasi.
 *  - Timeout, retry, circuit breaker, dan log calls.jsonl memakai lib/http.
 *  - Data lama (stale) dipakai bila mitra gagal tetapi pernah sukses; ditandai
 *    lewat header X-Delight-Cache: stale.
 */

const crypto = require('crypto');
const express = require('express');
const ontime = require('../clients/ontime');
const bisin = require('../clients/bisin');
const { requestJson } = require('../lib/http');

const HOUR = 3600 * 1000;
const AUTH_TTL_MS = 5 * 60 * 1000;
const sessions = new Map(); // sha256(token) -> expiresAt

const delightBase = () => (process.env.DELIGHT_BASE || 'https://sabeb.stei.fun/api').replace(/\/$/, '');

function fail(res, status, error, message, extra = {}) {
  return res.status(status).json({ error, message, ...extra });
}

function isCoordinate(value) {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    Number.isFinite(value[0]) &&
    Math.abs(value[0]) <= 90 &&
    Number.isFinite(value[1]) &&
    Math.abs(value[1]) <= 180
  );
}

function validatePrediction(data, now = Date.now()) {
  const { origin, destination, vehicle, targetArrival } = data || {};
  if (!isCoordinate(origin) || !isCoordinate(destination) || !['motorcycle', 'car'].includes(vehicle)) {
    return { ok: false, message: 'Koordinat atau jenis kendaraan tidak valid.' };
  }
  const validTime =
    typeof targetArrival === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(targetArrival);
  const until = validTime ? Date.parse(targetArrival) - now : NaN;
  if (!(until > 0 && until <= 7 * 24 * HOUR)) {
    return { ok: false, message: 'Target tiba harus di masa depan dan maksimal 7 hari ke depan.' };
  }
  return {
    ok: true,
    value: {
      origin: { lat: origin[0], lng: origin[1] },
      destination: { lat: destination[0], lng: destination[1] },
      vehicle,
      targetArrival,
    },
  };
}

/** Middleware: pastikan pemanggil punya sesi DELIGHT TRAVEL yang valid. */
async function requireDelightSession(req, res, next) {
  const authorization = req.headers.authorization || '';
  const match = /^Bearer (\S+)$/i.exec(authorization);
  if (!match) return fail(res, 401, 'unauthorized', 'Masuk ke Delight Travel terlebih dahulu.');

  const hash = crypto.createHash('sha256').update(match[1]).digest('hex');
  const now = Date.now();
  if ((sessions.get(hash) || 0) > now) return next();

  try {
    await requestJson('delight', `${delightBase()}/auth/me`, {
      headers: { Authorization: `Bearer ${match[1]}` },
      timeoutMs: 7000,
      retries: 0,
    });
    if (sessions.size > 1000) sessions.clear();
    sessions.set(hash, now + AUTH_TTL_MS);
    return next();
  } catch (err) {
    if (err.status === 401 || err.status === 403) {
      return fail(res, 401, 'invalid_session', 'Sesi Delight Travel tidak valid. Silakan masuk lagi.');
    }
    return fail(res, 503, 'auth_unavailable', 'Sesi Delight Travel belum dapat diverifikasi. Coba lagi sebentar.', {
      retry_after_seconds: 30,
    });
  }
}

/** Terjemahkan kegagalan mitra jadi respons yang bisa dibaca aplikasi. */
function upstreamFailure(res, service, err) {
  if (err.kind === 'not_configured') {
    return fail(res, 503, 'partner_not_configured', `Key mitra ${service} belum dikonfigurasi.`);
  }
  if (err.status === 401 || err.status === 403) {
    return fail(res, 503, 'partner_credentials', `Kredensial mitra ${service} perlu diperiksa.`);
  }
  if (err.kind === 'http' && err.status >= 400 && err.status < 500 && err.status !== 429) {
    const msg = err.body?.message || err.body?.error || `Permintaan ke ${service} ditolak.`;
    return fail(res, err.status, 'partner_rejected', typeof msg === 'string' ? msg : `Permintaan ke ${service} ditolak.`);
  }
  const message =
    err.kind === 'circuit_open'
      ? `${service} sedang gangguan, dicoba lagi dalam 1 menit.`
      : err.kind === 'timeout'
        ? `${service} tidak menjawab tepat waktu.`
        : `${service} belum dapat memberi respons.`;
  return fail(res, 503, 'partner_unavailable', message, { retry_after_seconds: 30 });
}

function cacheHeader(res, r) {
  res.setHeader('X-Delight-Cache', r.stale ? 'stale' : r.cached ? 'hit' : 'miss');
}

const router = express.Router();

router.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'delight-connect',
    ontime: Boolean(process.env.ONTIME_API_KEY || (process.env.ONTIME_EMAIL && process.env.ONTIME_PASSWORD)),
    bisin: Boolean(process.env.BISIN_API_KEY),
  });
});

router.post('/ontime/predict', requireDelightSession, async (req, res) => {
  const input = validatePrediction(req.body);
  if (!input.ok) return fail(res, 400, 'invalid_request', input.message);
  if (!process.env.ONTIME_API_KEY && !(process.env.ONTIME_EMAIL && process.env.ONTIME_PASSWORD)) {
    return fail(res, 503, 'partner_not_configured', 'Key mitra OnTime belum dikonfigurasi.');
  }
  try {
    const r = await ontime.predict(input.value, {
      timeoutMs: Number(process.env.ONTIME_PREDICT_TIMEOUT_MS || 25000),
      retries: 0,
    });
    cacheHeader(res, r);
    return res.json(r.value);
  } catch (err) {
    return upstreamFailure(res, 'OnTime', err);
  }
});

router.get('/bisin/arrivals', requireDelightSession, async (req, res) => {
  const stopId = String(req.query.stop_id || '');
  if (!/^[a-z0-9]{1,64}$/i.test(stopId)) return fail(res, 400, 'invalid_stop_id', 'ID halte tidak valid.');
  try {
    const r = await bisin.getArrivals(stopId);
    cacheHeader(res, r);
    return res.json(r.value);
  } catch (err) {
    return upstreamFailure(res, 'Bis.In', err);
  }
});

function resetSessions() {
  sessions.clear();
}

module.exports = { router, validatePrediction, resetSessions };

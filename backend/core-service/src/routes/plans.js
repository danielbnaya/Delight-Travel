/**
 * Rencana kunjungan — supporting subdomain "Rencana Kunjungan" dari makalah DDD.
 *
 * Bedanya dengan bookmark: rencana punya TANGGAL. Karena punya tanggal, rencana
 * bisa dicocokkan dengan prakiraan cuaca di hari itu — inilah yang menghasilkan
 * peringatan "prakiraan berubah, pertimbangkan reschedule" di aplikasi.
 */

const express = require('express');
const db = require('../db');
const { assertInServiceArea } = require('../lib/geo');
const { requireAuth } = require('../middleware/auth');
const overpass = require('../services/overpass');
const weatherSvc = require('../services/weather');
const { outdoorFactor } = require('../services/categorize');

const router = express.Router();

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const periodError = { error: 'invalid_period', message: 'Pilih periode kunjungan yang valid.' };
const arrivalError = { error: 'invalid_arrival_time', message: 'planned_arrival_time format HH:MM (24 jam)' };

function isArrivalTime(value) {
  return value == null || typeof value === 'string' && TIME_RE.test(value);
}

function isVisitDate(value) {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function serializeDepartureAdvice(value, date, arrival) {
  if (value == null) return null;
  const { vehicle, departure, duration_minutes } = value;
  const departureTime = typeof departure === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/.test(departure)
    ? Date.parse(departure) : NaN;
  const arrivalTime = arrival ? Date.parse(date + 'T' + arrival + ':00+07:00') : NaN;
  if (!['motorcycle', 'car'].includes(vehicle) || !Number.isFinite(departureTime) || !(departureTime < arrivalTime) ||
      (duration_minutes !== undefined && (!Number.isInteger(duration_minutes) || duration_minutes < 0))) {
    const error = new Error('Saran berangkat harus memiliki kendaraan dan waktu sebelum jam tiba.');
    error.status = 400;
    error.code = 'invalid_departure_advice';
    throw error;
  }
  return JSON.stringify({ vehicle, departure: new Date(departureTime).toISOString(), duration_minutes });
}

function planResponse(row) {
  return { ...row, departure_advice: JSON.parse(row.departure_advice || 'null') };
}

function savedSnapshot(userId, placeId) {
  const saved = db.prepare('SELECT snapshot FROM saved_places WHERE user_id = ? AND place_id = ?').get(userId, placeId);
  try {
    return JSON.parse(saved?.snapshot || 'null');
  } catch {
    return null;
  }
}

/** GET /api/plans?status=planned — daftar rencana, terdekat dulu. */
router.get('/', requireAuth, (req, res, next) => {
  try {
    const status = req.query.status;
    const rows = status
      ? db
          .prepare(
            'SELECT * FROM visit_plans WHERE user_id = ? AND status = ? ORDER BY planned_date, planned_time'
          )
          .all(req.user.sub, String(status))
      : db
          .prepare(
            'SELECT * FROM visit_plans WHERE user_id = ? ORDER BY planned_date, planned_time'
          )
          .all(req.user.sub);

    res.json({ total: rows.length, plans: rows.map(planResponse) });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/plans
 * Body: { place_id, planned_date, planned_arrival_time?, planned_time?, planned_period?, note? }
 */
router.post('/', requireAuth, async (req, res, next) => {
  try {
    const { place_id, planned_date, planned_arrival_time, planned_time, planned_period = 'all', note, departure_advice } = req.body || {};

    if (!overpass.parsePlaceId(String(place_id || ''))) {
      return res.status(400).json({
        error: 'invalid_place_id',
        message: 'place_id wajib, format n<id>/w<id>/r<id>',
      });
    }
    if (!isVisitDate(planned_date)) {
      return res.status(400).json({
        error: 'invalid_date',
        message: 'planned_date wajib, format YYYY-MM-DD',
      });
    }
    if (planned_time && !TIME_RE.test(String(planned_time))) {
      return res.status(400).json({
        error: 'invalid_time',
        message: 'planned_time format HH:MM (24 jam)',
      });
    }
    if (!weatherSvc.isForecastPeriod(planned_period)) return res.status(400).json(periodError);
    if (!isArrivalTime(planned_arrival_time)) return res.status(400).json(arrivalError);
    const advice = serializeDepartureAdvice(departure_advice, planned_date, planned_arrival_time);

    let place;
    try {
      ({ place } = await overpass.getPlaceById(String(place_id)));
    } catch {
      place = savedSnapshot(req.user.sub, String(place_id));
    }
    const { name = null, category = null, lat = null, lng = null } = place || {};
    if (lat != null && lng != null) assertInServiceArea(lat, lng);

    const info = db
      .prepare(
        `INSERT INTO visit_plans
           (user_id, place_id, place_name, place_category, lat, lng, planned_date, planned_time, planned_arrival_time, planned_period, note, departure_advice)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.user.sub,
        String(place_id),
        name,
        category,
        lat,
        lng,
        String(planned_date),
        planned_time ? String(planned_time) : null,
        planned_arrival_time ?? null,
        planned_period,
        note ? String(note).slice(0, 500) : null,
        advice
      );

    const row = db.prepare('SELECT * FROM visit_plans WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ message: 'Rencana kunjungan dibuat', plan: planResponse(row) });
  } catch (err) {
    next(err);
  }
});

/** PATCH /api/plans/:id — ubah tanggal, jam, periode, status, atau catatan. */
router.patch('/:id', requireAuth, (req, res, next) => {
  try {
    const row = db
      .prepare('SELECT * FROM visit_plans WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user.sub);
    if (!row) {
      return res
        .status(404)
        .json({ error: 'plan_not_found', message: 'Rencana tidak ditemukan' });
    }

    const { planned_date, planned_time, planned_arrival_time, planned_period, status, note, departure_advice } = req.body || {};

    if (planned_date !== undefined && !isVisitDate(planned_date)) {
      return res
        .status(400)
        .json({ error: 'invalid_date', message: 'planned_date format YYYY-MM-DD' });
    }
    if (planned_time && !TIME_RE.test(String(planned_time))) {
      return res
        .status(400)
        .json({ error: 'invalid_time', message: 'planned_time format HH:MM' });
    }
    if (planned_period !== undefined && !weatherSvc.isForecastPeriod(planned_period)) {
      return res.status(400).json(periodError);
    }
    if (!isArrivalTime(planned_arrival_time)) return res.status(400).json(arrivalError);
    const allowedStatus = ['planned', 'done', 'cancelled'];
    if (status && !allowedStatus.includes(String(status))) {
      return res.status(400).json({
        error: 'invalid_status',
        message: `status harus salah satu dari: ${allowedStatus.join(', ')}`,
      });
    }

    const date = planned_date ?? row.planned_date;
    const arrival = planned_arrival_time === undefined ? row.planned_arrival_time : planned_arrival_time;
    const sameSchedule = date === row.planned_date && arrival === row.planned_arrival_time;
    const advice = departure_advice === undefined && sameSchedule
      ? row.departure_advice : serializeDepartureAdvice(departure_advice, date, arrival);
    db.prepare(
      `UPDATE visit_plans SET
         planned_date = COALESCE(?, planned_date),
         planned_time = ?,
         planned_arrival_time = ?,
         departure_advice = ?,
         planned_period = COALESCE(?, planned_period),
         status       = COALESCE(?, status),
         note         = COALESCE(?, note)
       WHERE id = ? AND user_id = ?`
    ).run(
      planned_date ? String(planned_date) : null,
      planned_time === null ? null : planned_time ? String(planned_time) : row.planned_time,
      arrival,
      advice,
      planned_period ?? null,
      status ? String(status) : null,
      note !== undefined ? String(note).slice(0, 500) : null,
      req.params.id,
      req.user.sub
    );

    const updated = db.prepare('SELECT * FROM visit_plans WHERE id = ?').get(req.params.id);
    res.json({ message: 'Rencana diperbarui', plan: planResponse(updated) });
  } catch (err) {
    next(err);
  }
});

/** DELETE /api/plans/:id */
router.delete('/:id', requireAuth, (req, res, next) => {
  try {
    const info = db
      .prepare('DELETE FROM visit_plans WHERE id = ? AND user_id = ?')
      .run(req.params.id, req.user.sub);
    if (!info.changes) {
      return res
        .status(404)
        .json({ error: 'plan_not_found', message: 'Rencana tidak ditemukan' });
    }
    res.json({ message: 'Rencana dihapus' });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/plans/outlook
 * Cek prakiraan pada jam tiba, atau sesuai periode untuk rencana lama.
 */
router.get('/outlook', requireAuth, async (req, res, next) => {
  try {
    const now = Date.now();
    const today = weatherSvc.forecastDate(0, now);
    const lastDate = weatherSvc.forecastDate(weatherSvc.FORECAST_DAYS - 1, now);
    const rows = db
      .prepare(
        `SELECT * FROM visit_plans
         WHERE user_id = ? AND status = 'planned' AND planned_date >= ?
         ORDER BY planned_date LIMIT 20`
      )
      .all(req.user.sub, today);

    const results = [];
    for (const plan of rows) {
      const entry = { ...planResponse(plan), forecast: null, alert: null };

      if (plan.planned_date <= lastDate && plan.lat != null && plan.lng != null) {
        try {
          const result = await weatherSvc.getWeather(plan.lat, plan.lng);
          entry.forecast = planForecast(result, plan);
          entry.alert = rainAlert(plan, entry.forecast?.precipitation_probability_max);
        } catch {
          /* cuaca tidak tersedia untuk rencana ini */
        }
      }
      results.push(entry);
    }

    res.json({
      total: results.length,
      plans: results,
      meta: {
        forecast_days: weatherSvc.FORECAST_DAYS,
        note: 'Rentang prakiraan dihitung mulai hari ini (WIB).',
        attribution: 'Cuaca © Open-Meteo',
      },
    });
  } catch (err) {
    next(err);
  }
});

function planForecast(result, plan) {
  const { planned_date: date, planned_arrival_time: arrival, planned_period: period } = plan;
  if (arrival) {
    const time = `${date}T${arrival.slice(0, 2)}:00`;
    const hour = result.hourlyForecast?.find(item => item.time === time);
    if (!hour || (hour.temperature_c == null && hour.precipitation_probability == null && !hour.condition)) return null;
    return { date, time, condition: hour.condition, temperature_c: hour.temperature_c,
      precipitation_probability_max: hour.precipitation_probability };
  }
  const { weather } = weatherSvc.visitForecast(result, { date, period });
  return weather ? { ...weather, date, period } : null;
}

function rainAlert(plan, chance) {
  if (chance == null || chance < 40) return null;
  const category = plan.place_category || savedSnapshot(plan.user_id, plan.place_id)?.category;

  const outdoor = category ? outdoorFactor(category) > 0 : true;
  if (chance < 60 && !outdoor) return null;
  const timing = plan.planned_arrival_time ? '' : plan.planned_time ? ` saat berangkat pukul ${plan.planned_time} WIB` : ' saat berangkat';
  const advice = chance >= 70 && outdoor ? 'Pertimbangkan geser jadwal atau pilih kegiatan indoor.' : `Siapkan payung${timing}.`;
  const message = plan.planned_arrival_time
    ? `Peluang hujan ${chance}% sekitar jam tiba ${plan.planned_arrival_time} WIB.`
    : `Peluang hujan hingga ${chance}% pada periode kunjungan.`;
  return {
    level: chance >= 60 ? 'warn' : 'info',
    message: `${message} ${advice}`,
  };
}

module.exports = router;

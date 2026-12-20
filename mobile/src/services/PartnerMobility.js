import { request } from './ApiService';
import { busOnRoute, freshBusUpdate, metersBetween } from '../utils/mobility';

const bisInBase = 'https://bisin.stei.fun/api';
// Delight Connect: layanan integrasi OnTime + Bis.In yang berjalan di luar STB.
// Isi EXPO_PUBLIC_PARTNER_API_URL dengan URL tunnel-nya, mis. https://<hostname>/api
const partnerBase = (process.env.EXPO_PUBLIC_PARTNER_API_URL || '').replace(/\/+$/, '') || undefined;
const referenceTtl = 10 * 60 * 1000;
let reference;

async function records(collection, expand, signal) {
  const items = [];
  let page = 1;
  let totalPages;
  do {
    const data = await request('/collections/' + collection + '/records', {
      base: bisInBase, query: { page, perPage: 100, expand }, signal, timeoutMs: 10000,
    });
    items.push(...data.items);
    totalPages = data.totalPages;
    page += 1;
  } while (page <= totalPages);
  return items;
}

export async function busStops(signal) {
  if (reference?.expires > Date.now()) return reference.items;
  const items = await records('route_stops', 'route,stop', signal);
  reference = { items, expires: Date.now() + referenceTtl };
  return items;
}

async function partnerRequest(path, options) {
  try {
    return await request(path, { ...options, base: partnerBase });
  } catch (error) {
    if (error.status === 0 && !options.signal?.aborted) {
      error.message = 'Delight Connect tidak dapat dihubungi. Coba lagi sebentar.';
    }
    throw error;
  }
}

export function getOnTimePrediction({ token, origin, destination, vehicle, targetArrival, signal }) {
  return partnerRequest('/partners/ontime/predict', {
    token, method: 'POST', signal, timeoutMs: 34000,
    body: { origin: [origin.lat, origin.lng], destination: [destination.lat, destination.lng], vehicle, targetArrival },
  });
}

function arrivalsAt(stopId, token, signal) {
  return token ? partnerRequest('/partners/bisin/arrivals', {
    token, query: { stop_id: stopId }, signal, timeoutMs: 12000,
  }) : Promise.resolve(null);
}

function earliestArrival(arrivals, positions, routeId) {
  const busIds = new Set(positions.map(location => location.bus));
  return (arrivals || [])
    .filter(item => item.route?.id === routeId && busIds.has(item.bus_id) &&
      Number.isFinite(item.eta_minutes) && item.eta_minutes >= 0)
    .sort((a, b) => a.eta_minutes - b.eta_minutes)[0];
}

export async function visitBusArrivals(journeys, token, signal) {
  if (!token || !journeys.size) return null;
  const stopIds = [...new Set([...journeys.values()].map(journey => journey.board.id))];
  const [positions, lookups] = await Promise.all([
    records('bus_locations', 'bus', signal),
    Promise.allSettled(stopIds.map(id => arrivalsAt(id, token, signal))),
  ]);
  const byStop = new Map(stopIds.map((id, index) => [id, lookups[index].value?.arrivals]));
  const calculatedAt = Date.now();
  const arrivals = new Map([...journeys].map(([id, journey]) => [id,
    earliestArrival(byStop.get(journey.board.id), busOnRoute(positions, journey, calculatedAt), journey.route.id),
  ]));
  return { journeys, arrivals, calculatedAt };
}

export async function busFeed(journey, token, signal) {
  const [positions, loads, eta] = await Promise.allSettled([
    records('bus_locations', 'bus', signal),
    records('occupancy', undefined, signal),
    arrivalsAt(journey.board.id, token, signal),
  ]);
  if (positions.status === 'rejected') throw positions.reason;
  const now = Date.now();
  const valid = busOnRoute(positions.value, journey, now);
  const first = earliestArrival(eta.value?.arrivals, valid, journey.route.id);
  if (first) return { arrival: first, occupancy: first.occupancy, calculatedAt: now, etaAvailable: true };

  let occupancy = null;
  if (loads.status === 'fulfilled') {
    const byBus = new Map(loads.value
      .filter(item => freshBusUpdate(item.updated, now))
      .map(item => [item.bus, item]));
    const closest = valid.filter(location => byBus.has(location.bus))
      .map(location => ({ location, distance: metersBetween(journey.board, { lat: location.latitude, lng: location.longitude }) }))
      .sort((a, b) => a.distance - b.distance)[0]?.location;
    if (closest) occupancy = { ...byBus.get(closest.bus), capacity: closest.expand.bus.capacity };
  }
  return {
    arrival: null, occupancy, calculatedAt: now,
    etaAvailable: eta.status === 'fulfilled' && Boolean(eta.value),
  };
}

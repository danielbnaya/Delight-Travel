import * as SecureStore from 'expo-secure-store';

const keyFor = (userId, planId) => 'delight-travel.departure.' + userId + '.' + planId;

export async function withLocalDepartureAdvice(userId, plan) {
  if (!userId || plan.departure_advice !== undefined || !plan.planned_arrival_time) return plan;
  try {
    const saved = JSON.parse(await SecureStore.getItemAsync(keyFor(userId, plan.id)) || 'null');
    if (saved?.date === plan.planned_date && saved?.time === plan.planned_arrival_time) {
      return { ...plan, departure_advice: saved.advice };
    }
  } catch {
    // The server plan remains available when device storage is unavailable.
  }
  return plan;
}

export async function storeLocalDepartureAdvice(userId, plan, advice) {
  if (!userId || !plan?.id) return;
  const key = keyFor(userId, plan.id);
  if (plan.departure_advice !== undefined || !advice) {
    await SecureStore.deleteItemAsync(key);
    return;
  }
  await SecureStore.setItemAsync(key, JSON.stringify({
    date: plan.planned_date, time: plan.planned_arrival_time, advice,
  }));
}

export function removeLocalDepartureAdvice(userId, planId) {
  return userId ? SecureStore.deleteItemAsync(keyFor(userId, planId)).catch(() => {}) : Promise.resolve();
}

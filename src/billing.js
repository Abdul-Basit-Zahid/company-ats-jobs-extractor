import { Actor } from 'apify';

/** True when pay per event is on and the customer's spending limit has no room for one more. */
export function nothingLeftToCharge(event) {
  const manager = Actor.getChargingManager();
  return manager.getPricingInfo().isPayPerEvent && manager.calculateMaxEventChargeCountWithinLimit(event) < 1;
}

/**
 * Keys of the rows this run has already saved. A run can start over (Apify moves it to another
 * server, or the customer resurrects it), and its own results show what must not be charged again.
 */
export async function savedKeys(keyOf) {
  const keys = new Set();
  const dataset = await Actor.openDataset();
  await dataset.forEach(async (row) => {
    keys.add(keyOf(row));
  });
  return keys;
}

/**
 * Saves and charges rows one at a time, skipping rows already saved. It checks the limit first:
 * a paid push made when nothing is left would charge one over the limit.
 */
export async function saveRows(rows, { event, keyOf, saved }) {
  let added = 0;
  for (const row of rows) {
    const key = keyOf(row);
    if (saved.has(key)) continue;
    if (nothingLeftToCharge(event)) return { added, stopped: true };
    await Actor.pushData(row, event);
    saved.add(key);
    added++;
  }
  return { added, stopped: false };
}

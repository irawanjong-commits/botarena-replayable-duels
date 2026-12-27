// Duel-log JSON export and import for the Developer page.
// Export writes the full duel (seed, bots, orders, every order's bids and
// outcome, totals, hash) as one JSON document. Import validates the shape
// and re-checks the log hash, so a tampered or truncated log is refused
// instead of replayed as if it were real.

import { duelLogHash, ORDERS_PER_DUEL } from "./engine.js";

export const DUEL_LOG_FORMAT = "botarena-duel-log/v1";

export function exportDuelLogJson(duel) {
  return JSON.stringify({
    format: DUEL_LOG_FORMAT,
    seed: duel.seed,
    botA: duel.botA,
    botB: duel.botB,
    botAName: duel.botAName,
    botBName: duel.botBName,
    orders: duel.orders,
    playings: duel.playings,
    totalA: duel.totalA,
    totalB: duel.totalB,
    winner: duel.winner,
    hash: duel.hash,
    log: duel.log,
  }, null, 2);
}

export function importDuelLogJson(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("not valid JSON");
  }
  if (!data || data.format !== DUEL_LOG_FORMAT) {
    throw new Error("format must be " + DUEL_LOG_FORMAT);
  }
  if (typeof data.seed !== "string" || !data.botA || !data.botB) {
    throw new Error("missing seed or bot ids");
  }
  if (!Array.isArray(data.orders) || data.orders.length !== ORDERS_PER_DUEL) {
    throw new Error("orders must hold exactly " + ORDERS_PER_DUEL + " orders");
  }
  if (!Array.isArray(data.log) || data.log.length !== ORDERS_PER_DUEL * 2) {
    throw new Error("log must hold " + ORDERS_PER_DUEL * 2 + " entries (two playings)");
  }
  for (const entry of data.log) {
    if (!Array.isArray(entry.bids) || entry.bids.length !== 2 ||
        !Array.isArray(entry.capacityAfter) || !Array.isArray(entry.scoreAfter)) {
      throw new Error("a log entry is missing bids, capacityAfter or scoreAfter");
    }
  }
  const duel = {
    seed: data.seed, botA: data.botA, botB: data.botB,
    botAName: data.botAName || data.botA, botBName: data.botBName || data.botB,
    orders: data.orders, playings: data.playings || [],
    totalA: data.totalA, totalB: data.totalB, winner: data.winner ?? null,
    log: data.log, hash: data.hash,
  };
  const recomputed = duelLogHash(duel);
  if (recomputed !== data.hash) {
    throw new Error("log hash mismatch: file says " + data.hash +
      ", recomputed " + recomputed + " — the log was changed after export");
  }
  return duel;
}

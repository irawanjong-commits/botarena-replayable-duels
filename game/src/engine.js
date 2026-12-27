// BotArena duel engine: sealed-bid delivery orders, fully deterministic from a seed.
//
// Rules implemented exactly as the brief states them:
//   - A duel is 30 delivery orders. Each order needs 1 to 5 capacity units and
//     has a price ceiling of 8 to 28 points.
//   - Each bot starts every playing with 24 capacity units.
//   - On every order both bots see the order size, the price ceiling and their
//     own remaining capacity, then submit one hidden integer bid, or pass.
//   - A bid is valid only above the bot's cost (3 points per capacity unit),
//     not above the ceiling, and with enough capacity left.
//   - The lowest valid bid wins; on equal bids the fixed seat priority decides
//     (seat 1, the first-listed seat, wins ties — shown in the app).
//   - The winner spends the capacity and earns its own bid minus its cost.
//   - An order with no valid bid goes to nobody.
//   - The same 30 orders are played twice with the seats swapped, each bot
//     starting again with 24 units. Higher total score wins; equal is a draw.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_PRIORITY_SEAT = 1; // seat 1 wins equal bids, always

// --- seeded randomness -------------------------------------------------------

// xmur3 string hash -> 32-bit seed, so any text seed ("lantern-7") works.
export function hashSeedText(text) {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

// mulberry32: small, fast, deterministic PRNG stream from a 32-bit seed.
export function seededRandom(seedText) {
  let a = hashSeedText(String(seedText))();
  return function nextRandom() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- order sequence ----------------------------------------------------------

// The 30 orders for a seed. Ceilings mostly leave room above cost, but about
// one order in eight is "tight": its ceiling sits at or below cost, so no
// valid bid exists and the order must go to nobody. That case is part of the
// brief, so the generator produces it on purpose and the replay explains it.
export function generateOrders(seed) {
  const rng = seededRandom("orders:" + seed);
  // Sizes stay 1..5 as the brief requires, weighted toward small orders:
  // uniform sizes would demand ~90 units against 48 total capacity, so both
  // bots would sit empty for the last third of every duel. This weighting
  // (mean ~2.4 units) keeps capacity scarce but contested to the end.
  const sizeWeights = [0.28, 0.58, 0.80, 0.92, 1.0]; // cumulative, sizes 1..5
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const roll = rng();
    const size = sizeWeights.findIndex((edge) => roll < edge) + 1;
    const cost = size * COST_PER_UNIT;
    let ceiling;
    if (rng() < 0.12) {
      ceiling = Math.max(8, cost - Math.floor(rng() * 3)); // tight / impossible
    } else {
      const marginRoom = 2 + Math.floor(rng() * (4 + size * 2));
      ceiling = Math.min(28, Math.max(8, cost + marginRoom));
    }
    orders.push({ index: i + 1, size, ceiling, cost });
  }
  return orders;
}

// --- one playing of the 30 orders -------------------------------------------

function judgeBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, why: "passed" };
  if (!Number.isInteger(bid)) return { valid: false, why: "not a whole number" };
  if (capacityLeft < order.size) return { valid: false, why: "not enough capacity left" };
  if (bid <= order.cost) return { valid: false, why: "not above cost " + order.cost };
  if (bid > order.ceiling) return { valid: false, why: "above ceiling " + order.ceiling };
  return { valid: true, why: "valid" };
}

// Plays the 30 orders once. seatBots[0] sits in seat 1 (tie priority),
// seatBots[1] in seat 2. Each bot is { id, name, bid(state) } and sees only
// the visible state the brief allows: order size, ceiling, its own capacity,
// plus the order number and a seeded rng stream of its own.
export function playOnce(seatBots, orders, seed, playing) {
  const capacity = [START_CAPACITY, START_CAPACITY];
  const score = [0, 0];
  const won = [0, 0];
  const rngs = seatBots.map((bot, seat) =>
    seededRandom("bot:" + seed + ":" + playing + ":" + seat + ":" + bot.id));
  const log = [];

  for (const order of orders) {
    const bids = seatBots.map((bot, seat) => {
      const state = {
        orderIndex: order.index,
        ordersLeft: ORDERS_PER_DUEL - order.index,
        size: order.size,
        ceiling: order.ceiling,
        cost: order.cost,
        capacityLeft: capacity[seat],
        seat: seat + 1,
        playing,
        rng: rngs[seat],
      };
      const bid = bot.bid(state);
      return bid === undefined ? null : bid;
    });
    const judged = bids.map((bid, seat) => judgeBid(bid, order, capacity[seat]));

    let winnerSeat = null;
    let reason;
    const [a, b] = judged;
    if (a.valid && b.valid) {
      if (bids[0] < bids[1]) { winnerSeat = 0; reason = "lowest valid bid"; }
      else if (bids[1] < bids[0]) { winnerSeat = 1; reason = "lowest valid bid"; }
      else { winnerSeat = TIE_PRIORITY_SEAT - 1; reason = "equal bids — seat 1 priority"; }
    } else if (a.valid) { winnerSeat = 0; reason = "only valid bid"; }
    else if (b.valid) { winnerSeat = 1; reason = "only valid bid"; }
    else reason = "no valid bid — order goes to nobody";

    let earned = 0;
    if (winnerSeat !== null) {
      earned = bids[winnerSeat] - order.cost;
      capacity[winnerSeat] -= order.size;
      score[winnerSeat] += earned;
      won[winnerSeat] += 1;
    }
    log.push({
      playing,
      order: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: order.cost,
      bids: [bids[0], bids[1]],
      valid: [a.valid, b.valid],
      why: [a.why, b.why],
      winnerSeat: winnerSeat === null ? null : winnerSeat + 1,
      winnerBot: winnerSeat === null ? null : seatBots[winnerSeat].id,
      reason,
      earned,
      capacityAfter: [capacity[0], capacity[1]],
      scoreAfter: [score[0], score[1]],
    });
  }
  return { log, score, won, capacityLeft: capacity };
}

// --- the full duel: same orders twice, seats swapped -------------------------

export function playDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const first = playOnce([botA, botB], orders, seed, 1);
  const second = playOnce([botB, botA], orders, seed, 2);
  // Totals per bot identity (not per seat): A sat seat 1, then seat 2.
  const totalA = first.score[0] + second.score[1];
  const totalB = first.score[1] + second.score[0];
  const log = [...first.log, ...second.log];
  const duel = {
    seed: String(seed),
    botA: botA.id,
    botB: botB.id,
    botAName: botA.name,
    botBName: botB.name,
    orders,
    playings: [
      { playing: 1, seat1: botA.id, seat2: botB.id, score: first.score, won: first.won },
      { playing: 2, seat1: botB.id, seat2: botA.id, score: second.score, won: second.won },
    ],
    totalA,
    totalB,
    winner: totalA > totalB ? botA.id : totalB > totalA ? botB.id : null,
    log,
  };
  duel.hash = duelLogHash(duel);
  return duel;
}

// Short stable hash of the whole duel log (cyrb53 over canonical JSON).
// Same seed + same bots => same log => same hash, every time.
export function duelLogHash(duel) {
  const canonical = JSON.stringify({
    seed: duel.seed, botA: duel.botA, botB: duel.botB,
    orders: duel.orders, log: duel.log,
    totalA: duel.totalA, totalB: duel.totalB,
  });
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < canonical.length; i++) {
    const ch = canonical.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
}

// Built-in BotArena bots and the bot interface they all follow.
//
// THE BOT INTERFACE
// A bot is a plain object { id, name, style, bid(state) }.
// bid(state) returns one hidden integer bid, or null to pass.
// The state a bot may see is exactly the visible state from the brief:
//   state.size          capacity units this order needs (1..5)
//   state.ceiling       price ceiling in points (8..28)
//   state.cost          your cost for this order (3 points per unit)
//   state.capacityLeft  your own remaining capacity units
//   state.orderIndex    1..30, state.ordersLeft  orders after this one
//   state.seat          1 or 2 (seat 1 wins equal bids), state.playing 1 or 2
//   state.rng           your own seeded random stream (deterministic per duel)
// A bid only counts when cost < bid <= ceiling and you have the capacity.
// To add a bot: write one object like the ones below and add it to BOTS.

function clampBid(state, wanted) {
  if (state.capacityLeft < state.size) return null;
  const bid = Math.min(state.ceiling, Math.max(state.cost + 1, Math.round(wanted)));
  return bid > state.cost && bid <= state.ceiling ? bid : null;
}

// Sprint: bids just above cost to win volume; profit is thin but frequent.
export const sprintBot = {
  id: "sprint",
  name: "Sprint",
  style: "Bids low to win volume — cost + 1, sometimes + 2 on big orders.",
  bid(state) {
    return clampBid(state, state.cost + (state.size >= 4 ? 2 : 1));
  },
};

// Marge: bids for margin, close under the ceiling; loses often, earns well.
export const margeBot = {
  id: "marge",
  name: "Marge",
  style: "Bids for margin — one point under the ceiling, passes thin orders.",
  bid(state) {
    if (state.ceiling - state.cost < 6) return null;
    return clampBid(state, state.ceiling - 1);
  },
};

// Taktik v1: adapts to remaining capacity versus orders left. Capacity-rich
// early it bids low; capacity-poor it raises the bid or passes small orders.
export const taktikBot = {
  id: "taktik",
  name: "Taktik v1",
  style: "Adapts to remaining capacity and orders left; guards scarce capacity.",
  bid(state) {
    if (state.capacityLeft < state.size) return null;
    const demandLeft = Math.max(1, state.ordersLeft * 1.2); // my share of remaining demand
    const abundance = state.capacityLeft / demandLeft;
    if (abundance < 0.35 && state.size <= 2) return null; // save units for big orders
    const room = state.ceiling - state.cost;
    if (room / state.size < 0.7 && state.ordersLeft > 6) return null;
    // Fixed margin per unit, loosened a little when capacity is abundant.
    // (v2 replaces this with scarcity pricing and an endgame spend-down.)
    const marginPerUnit = abundance > 1 ? 1.3 : 1.8;
    return clampBid(state, state.cost + Math.max(1, Math.round(state.size * marginPerUnit)));
  },
};

// Taktik v2: the improved version used on the comparison screen. It prices
// capacity by scarcity per remaining order, never passes a profitable big
// order late, and spends leftover capacity aggressively near the end.
export const taktik2Bot = {
  id: "taktik2",
  name: "Taktik v2",
  style: "Version 2: scarcity-priced bids, endgame capacity spend-down.",
  bid(state) {
    if (state.capacityLeft < state.size) return null;
    const room = state.ceiling - state.cost;
    if (room < 1) return null;
    const unitsPerOrderLeft = state.capacityLeft / Math.max(1, state.ordersLeft + 1);
    if (state.ordersLeft <= 4) {
      // Endgame: unused capacity is worthless, bid to win.
      return clampBid(state, state.cost + 1);
    }
    if (unitsPerOrderLeft < 0.8 && state.size <= 2 && room < 6) return null;
    // Price the margin per capacity unit: scarce capacity must earn more
    // per unit, abundant capacity can settle for less and win volume.
    const marginPerUnit = unitsPerOrderLeft >= 2 ? 0.9
      : unitsPerOrderLeft >= 1.2 ? 1.4
      : unitsPerOrderLeft >= 0.8 ? 1.9 : 2.6;
    if (room / state.size < marginPerUnit * 0.55 && state.ordersLeft > 6) return null;
    return clampBid(state, state.cost + Math.max(1, Math.round(state.size * marginPerUnit)));
  },
};

// Zufall-fix: seeded pseudo-random bids — same seed, same bids, every time.
export const zufallBot = {
  id: "zufall",
  name: "Zufall-fix",
  style: "Seeded pseudo-random bid between cost + 1 and the ceiling.",
  bid(state) {
    if (state.capacityLeft < state.size) return null;
    if (state.rng() < 0.15) return null;
    const room = state.ceiling - state.cost;
    if (room < 1) return null;
    return clampBid(state, state.cost + 1 + Math.floor(state.rng() * room));
  },
};

// Value: only bids when the margin per capacity unit is worth the units.
export const valueBot = {
  id: "value",
  name: "Value",
  style: "Bids only when margin per capacity unit clears its bar.",
  bid(state) {
    if (state.capacityLeft < state.size) return null;
    const room = state.ceiling - state.cost;
    const perUnit = room / state.size;
    if (perUnit < 1.2 && state.ordersLeft > 5) return null;
    return clampBid(state, state.cost + Math.max(1, Math.round(state.size * 1.2)));
  },
};

export const BOTS = [sprintBot, margeBot, taktikBot, taktik2Bot, zufallBot, valueBot];

export function botById(id) {
  return BOTS.find((bot) => bot.id === id) || BOTS[0];
}

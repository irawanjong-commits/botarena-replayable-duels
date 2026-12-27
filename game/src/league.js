// BotArena league tools: round-robin leaderboard and version comparison.
// Both run the real duel engine on fixed derived seeds, so every table is
// reproducible: same bots in, same standings out.

import { playDuel } from "./engine.js";

// Round-robin of all built-in bots: each pair meets in both seat orders
// (each duel itself already plays the 30 orders twice with seats swapped).
// League points: 3 per win, 1 per draw. Also tracks average duel score.
export function runRoundRobin(bots, baseSeed) {
  const table = new Map(bots.map((bot) => [bot.id, {
    bot, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreSum: 0,
  }]));
  const fixtures = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const [home, away] of [[bots[i], bots[j]], [bots[j], bots[i]]]) {
        const seed = baseSeed + ":" + home.id + "-vs-" + away.id;
        const duel = playDuel(home, away, seed);
        fixtures.push({ home: home.id, away: away.id, seed, duel });
        const h = table.get(home.id), a = table.get(away.id);
        h.played++; a.played++;
        h.scoreSum += duel.totalA; a.scoreSum += duel.totalB;
        if (duel.winner === home.id) { h.wins++; a.losses++; h.points += 3; }
        else if (duel.winner === away.id) { a.wins++; h.losses++; a.points += 3; }
        else { h.draws++; a.draws++; h.points += 1; a.points += 1; }
      }
    }
  }
  const standings = [...table.values()]
    .map((row) => ({ ...row, avgScore: row.scoreSum / Math.max(1, row.played) }))
    .sort((x, y) => y.points - x.points || y.avgScore - x.avgScore || x.bot.name.localeCompare(y.bot.name));
  return { standings, fixtures };
}

// Version comparison: version X and version Y each face the same three
// opponents on the same seeds. Returns per-opponent score difference and
// every order whose outcome changed between the X duel and the Y duel.
export function compareBotVersions(versionX, versionY, opponents, baseSeed) {
  const rows = [];
  let totalX = 0, totalY = 0;
  for (const opponent of opponents) {
    const seed = baseSeed + ":vs-" + opponent.id;
    const duelX = playDuel(versionX, opponent, seed);
    const duelY = playDuel(versionY, opponent, seed);
    totalX += duelX.totalA;
    totalY += duelY.totalA;
    const changedOrders = [];
    for (let i = 0; i < duelX.log.length; i++) {
      const ex = duelX.log[i], ey = duelY.log[i];
      const outcomeX = ex.winnerBot === versionX.id ? "won +" + ex.earned
        : ex.winnerBot === opponent.id ? "lost" : "nobody";
      const outcomeY = ey.winnerBot === versionY.id ? "won +" + ey.earned
        : ey.winnerBot === opponent.id ? "lost" : "nobody";
      if (outcomeX !== outcomeY) {
        changedOrders.push({
          playing: ex.playing, order: ex.order, size: ex.size, ceiling: ex.ceiling,
          bidX: ex.bids[ex.playing === 1 ? 0 : 1],
          bidY: ey.bids[ey.playing === 1 ? 0 : 1],
          outcomeX, outcomeY,
        });
      }
    }
    rows.push({
      opponent, seed,
      scoreX: duelX.totalA, oppScoreX: duelX.totalB,
      scoreY: duelY.totalA, oppScoreY: duelY.totalB,
      diff: duelY.totalA - duelX.totalA,
      changedOrders,
    });
  }
  return { versionX, versionY, rows, totalX, totalY, totalDiff: totalY - totalX };
}

// BotArena app shell: screens driven by the real duel engine in engine.js.
// Arena (live duel), Replay (step a finished duel from its seed),
// Leaderboard (round-robin), Version comparison, Developer (bot interface
// plus duel-log JSON export/import). No network, no build step.

import { playDuel, START_CAPACITY } from "./engine.js";
import { BOTS, botById } from "./bots.js";
import { runRoundRobin, compareBotVersions } from "./league.js";
import { exportDuelLogJson, importDuelLogJson } from "./logio.js";

const app = document.getElementById("app");
const params = new URLSearchParams(location.search);

const state = {
  screen: params.get("shot") || "arena",
  botA: params.get("a") || "taktik2",
  botB: params.get("b") || "marge",
  seed: params.get("seed") || "lantern-7",
  step: 0,          // orders revealed so far, 0..60 across both playings
  playing: false,
  timer: null,
  duel: null,
  replayStep: 1,    // replay cursor: orders shown, 1..60
  leagueSeed: params.get("league") || "season-1",
  versionX: params.get("x") || "taktik",
  versionY: params.get("y") || "taktik2",
  compareSeed: params.get("compare") || "compare-1",
  logText: "",
  logMessage: "",
};

function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function botOptions(selected) {
  return BOTS.map((bot) =>
    `<option value="${bot.id}"${bot.id === selected ? " selected" : ""}>${esc(bot.name)}</option>`).join("");
}

function seedBar(duel) {
  return `<div class="seedbar">
    <div class="big"><small>SEED</small>${esc(duel.seed)}</div>
    <div class="big hash"><small>DUEL-LOG HASH</small>#${duel.hash}</div>
    <div class="note">Same seed + same bots always produce this exact log.<br>
    30 orders, played twice with seats swapped · cost 3/unit · seat 1 wins ties.</div>
  </div>`;
}

// Running totals per bot identity after `step` revealed orders.
function totalsAt(duel, step) {
  let a = 0, b = 0, wonA = 0, wonB = 0;
  for (let i = 0; i < step && i < duel.log.length; i++) {
    const e = duel.log[i];
    if (e.winnerBot === duel.botA) { a += e.earned; wonA++; }
    if (e.winnerBot === duel.botB) { b += e.earned; wonB++; }
  }
  return { a, b, wonA, wonB };
}

// Capacity of each bot identity in the current playing at `step`.
function capacityAt(duel, step) {
  if (step === 0) return { a: START_CAPACITY, b: START_CAPACITY, playing: 1 };
  const e = duel.log[Math.min(step, duel.log.length) - 1];
  // capacityAfter is per seat; map seats back to bot identities.
  return e.playing === 1
    ? { a: e.capacityAfter[0], b: e.capacityAfter[1], playing: 1 }
    : { a: e.capacityAfter[1], b: e.capacityAfter[0], playing: 2 };
}

function botCard(duel, side, step) {
  const bot = botById(side === "a" ? duel.botA : duel.botB);
  const totals = totalsAt(duel, step);
  const caps = capacityAt(duel, step);
  const score = side === "a" ? totals.a : totals.b;
  const won = side === "a" ? totals.wonA : totals.wonB;
  const cap = side === "a" ? caps.a : caps.b;
  const seat = caps.playing === 1 ? (side === "a" ? 1 : 2) : (side === "a" ? 2 : 1);
  const entry = step > 0 ? duel.log[step - 1] : null;
  let bidHtml = `<div class="bid">—</div><div class="why">sealed bid hidden until the order plays</div>`;
  if (entry) {
    const seatIdx = (entry.playing === 1) === (side === "a") ? 0 : 1;
    const bid = entry.bids[seatIdx];
    bidHtml = `<div class="bid">${bid === null ? "PASS" : bid}</div>
      <div class="why">${entry.valid[seatIdx] ? "valid bid" : esc(entry.why[seatIdx])}
      ${entry.winnerBot === bot.id ? "· won, +" + entry.earned + " pts" : ""}</div>`;
  }
  const finished = step >= duel.log.length;
  const isWinner = finished && duel.winner === bot.id;
  return `<section class="botcard seat${seat}${isWinner ? " winner" : ""}">
    <div class="seatlabel">SEAT ${seat}${seat === 1 ? " · TIE PRIORITY" : ""} · PLAYING ${caps.playing} OF 2</div>
    <div class="botname">${esc(bot.name)}${isWinner ? " 🏆" : ""}</div>
    <div class="botstyle">${esc(bot.style)}</div>
    <div class="score">${score} <small>points · ${won} orders won</small></div>
    <div class="capbar"><div class="capfill" style="width:${(cap / START_CAPACITY) * 100}%"></div></div>
    <div class="note">capacity left: <b>${cap}</b> / ${START_CAPACITY} units</div>
    <div class="bidbox">${bidHtml}</div>
  </section>`;
}

function orderCard(duel, step) {
  if (step === 0) {
    return `<section class="ordercard"><div class="ordno">READY</div>
      <div class="size">30</div><div class="meta">delivery orders, twice over</div>
      <div class="verdict">Press play or step forward<span class="sub">both bots bid hidden, lowest valid bid wins</span></div></section>`;
  }
  const e = duel.log[step - 1];
  const winnerName = e.winnerBot ? botById(e.winnerBot).name : null;
  return `<section class="ordercard">
    <div class="ordno">PLAYING ${e.playing} · ORDER ${e.order} / 30</div>
    <div class="size">${e.size} <span style="font-size:24px">units</span></div>
    <div class="meta">ceiling <b>${e.ceiling} pts</b> · cost <b>${e.cost} pts</b></div>
    <div class="verdict">${winnerName ? esc(winnerName) + " wins +" + e.earned : "Nobody wins"}
      <span class="sub">${esc(e.reason)}</span></div>
  </section>`;
}

function logTable(duel, step) {
  const rows = duel.log.map((e, i) => {
    const cls = i === step - 1 ? "current" : i < step ? "done" : "";
    const seat1Bot = e.playing === 1 ? duel.botA : duel.botB;
    const seat2Bot = e.playing === 1 ? duel.botB : duel.botA;
    const winner = e.winnerBot
      ? `<span class="pill ${e.winnerSeat === 1 ? "s1" : "s2"}">${esc(botById(e.winnerBot).name)} +${e.earned}</span>`
      : `<span class="pill none">nobody</span>`;
    const shown = i < step;
    return `<tr class="${cls}"><td>${e.playing}.${e.order}</td><td>${e.size}u</td><td>${e.ceiling}</td>
      <td>${shown ? (e.bids[0] ?? "pass") : "·"}</td><td>${shown ? (e.bids[1] ?? "pass") : "·"}</td>
      <td>${shown ? winner : ""}</td>
      <td>${shown ? e.capacityAfter[0] + " / " + e.capacityAfter[1] : ""}</td>
      <td>${shown ? e.scoreAfter[0] + " / " + e.scoreAfter[1] : ""}</td></tr>`;
  }).join("");
  const seatNames = `seat 1 / seat 2`;
  return `<table><thead><tr><th>Order</th><th>Size</th><th>Ceiling</th>
    <th>Bid seat 1</th><th>Bid seat 2</th><th>Winner</th>
    <th>Capacity ${seatNames}</th><th>Score ${seatNames}</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function renderArena() {
  const duel = state.duel;
  app.innerHTML = `
    ${seedBar(duel)}
    <div class="controls">
      <label>Bot A<select id="botA">${botOptions(state.botA)}</select></label>
      <label>Bot B<select id="botB">${botOptions(state.botB)}</select></label>
      <label>Seed<input type="text" id="seed" value="${esc(state.seed)}"></label>
      <button class="btn primary" id="newDuel">New duel</button>
      <span class="note">Final: ${esc(duel.botAName)} <b>${duel.totalA}</b> — <b>${duel.totalB}</b> ${esc(duel.botBName)}
      ${duel.winner ? "· " + esc(botById(duel.winner).name) + " wins the duel" : "· draw"}</span>
    </div>
    <div class="duelgrid">${botCard(duel, "a", state.step)}${orderCard(duel, state.step)}${botCard(duel, "b", state.step)}</div>
    <div class="transport">
      <button class="btn" id="back">◀ Step back</button>
      <button class="btn primary" id="play">${state.playing ? "⏸ Pause" : "▶ Play"}</button>
      <button class="btn" id="fwd">Step forward ▶</button>
      <input type="range" id="scrub" min="0" max="${duel.log.length}" value="${state.step}">
      <span class="progress">${state.step} / ${duel.log.length} orders</span>
    </div>
    ${logTable(duel, state.step)}`;

  const rerun = () => {
    state.botA = document.getElementById("botA").value;
    state.botB = document.getElementById("botB").value;
    state.seed = document.getElementById("seed").value || "lantern-7";
    state.duel = playDuel(botById(state.botA), botById(state.botB), state.seed);
    state.step = 0; stopPlay(); render();
  };
  document.getElementById("newDuel").onclick = rerun;
  document.getElementById("botA").onchange = rerun;
  document.getElementById("botB").onchange = rerun;
  document.getElementById("back").onclick = () => { stopPlay(); state.step = Math.max(0, state.step - 1); render(); };
  document.getElementById("fwd").onclick = () => { stopPlay(); state.step = Math.min(duel.log.length, state.step + 1); render(); };
  document.getElementById("scrub").oninput = (ev) => { stopPlay(); state.step = Number(ev.target.value); render(); };
  document.getElementById("play").onclick = () => state.playing ? (stopPlay(), render()) : startPlay();
}

function startPlay() {
  if (state.step >= state.duel.log.length) state.step = 0;
  state.playing = true;
  state.timer = setInterval(() => {
    state.step++;
    if (state.step >= state.duel.log.length) stopPlay();
    render();
  }, 650);
  render();
}
function stopPlay() {
  state.playing = false;
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
}

// Why an order was won or lost, in one plain sentence for the replay.
function explainOrder(duel, e) {
  const seat1 = botById(e.playing === 1 ? duel.botA : duel.botB).name;
  const seat2 = botById(e.playing === 1 ? duel.botB : duel.botA).name;
  const fmt = (name, bid, valid, why) =>
    bid === null ? `${name} passed`
      : `${name} bid ${bid}${valid ? "" : " (" + why + ")"}`;
  const bids = fmt(seat1, e.bids[0], e.valid[0], e.why[0]) + "; " +
               fmt(seat2, e.bids[1], e.valid[1], e.why[1]) + ".";
  if (!e.winnerBot) return bids + " No valid bid, so the order goes to nobody.";
  const winner = botById(e.winnerBot).name;
  return bids + ` ${winner} takes it (${e.reason}), spends ${e.size} capacity, earns ` +
    `${e.earned} points over cost.`;
}

function renderReplay() {
  const duel = state.duel;
  const step = Math.max(1, Math.min(duel.log.length, state.replayStep));
  const e = duel.log[step - 1];
  app.innerHTML = `
    ${seedBar(duel)}
    <div class="controls">
      <label>Bot A<select id="botA">${botOptions(state.botA)}</select></label>
      <label>Bot B<select id="botB">${botOptions(state.botB)}</select></label>
      <label>Replay seed<input type="text" id="seed" value="${esc(state.seed)}"></label>
      <button class="btn primary" id="openReplay">Open replay from seed</button>
      <span class="note">Finished duel reopened from its seed — final
      ${esc(duel.botAName)} <b>${duel.totalA}</b> — <b>${duel.totalB}</b> ${esc(duel.botBName)}</span>
    </div>
    <div class="card" style="margin-bottom:14px"><h2>Playing ${e.playing} · order ${e.order} — why it went that way</h2>
      <p style="font-size:20px;margin:0">${esc(explainOrder(duel, e))}</p></div>
    <div class="transport">
      <button class="btn" id="rBack">◀ Previous order</button>
      <button class="btn primary" id="rFwd">Next order ▶</button>
      <input type="range" id="rScrub" min="1" max="${duel.log.length}" value="${step}">
      <span class="progress">order ${step} / ${duel.log.length}</span>
    </div>
    <div class="duelgrid">${botCard(duel, "a", step)}${orderCard(duel, step)}${botCard(duel, "b", step)}</div>
    <div style="height:16px"></div>
    ${logTable(duel, step)}`;
  const reopen = () => {
    state.botA = document.getElementById("botA").value;
    state.botB = document.getElementById("botB").value;
    state.seed = document.getElementById("seed").value || "lantern-7";
    state.duel = playDuel(botById(state.botA), botById(state.botB), state.seed);
    state.replayStep = 1; render();
  };
  document.getElementById("openReplay").onclick = reopen;
  document.getElementById("botA").onchange = reopen;
  document.getElementById("botB").onchange = reopen;
  document.getElementById("rBack").onclick = () => { state.replayStep = Math.max(1, step - 1); render(); };
  document.getElementById("rFwd").onclick = () => { state.replayStep = Math.min(duel.log.length, step + 1); render(); };
  document.getElementById("rScrub").oninput = (ev) => { state.replayStep = Number(ev.target.value); render(); };
}

function renderLeaderboard() {
  const { standings, fixtures } = runRoundRobin(BOTS, state.leagueSeed);
  const rows = standings.map((row, i) => `<tr${i === 0 ? ' class="current"' : ""}>
    <td><b>${i + 1}</b></td><td><b>${esc(row.bot.name)}</b><br><span class="note">${esc(row.bot.style)}</span></td>
    <td>${row.played}</td><td>${row.wins}</td><td>${row.draws}</td><td>${row.losses}</td>
    <td><b>${row.points}</b></td><td>${row.avgScore.toFixed(1)}</td></tr>`).join("");
  const fixtureRows = fixtures.map((f) => `<tr><td>${esc(botById(f.home).name)}</td>
    <td>${esc(botById(f.away).name)}</td><td><b>${f.duel.totalA} — ${f.duel.totalB}</b></td>
    <td>${f.duel.winner ? esc(botById(f.duel.winner).name) : "draw"}</td>
    <td><code>${esc(f.seed)}</code></td></tr>`).join("");
  app.innerHTML = `
    <h2>Leaderboard — round-robin of all built-in bots</h2>
    <div class="controls">
      <label>League seed<input type="text" id="leagueSeed" value="${esc(state.leagueSeed)}"></label>
      <button class="btn primary" id="rerunLeague">Run round-robin</button>
      <span class="note">Each pair meets in both seat orders (${fixtures.length} duels).
      League points: 3 per win, 1 per draw. Same league seed, same table.</span>
    </div>
    <table><thead><tr><th>#</th><th>Bot</th><th>Played</th><th>Wins</th><th>Draws</th>
      <th>Losses</th><th>League points</th><th>Average score</th></tr></thead>
      <tbody>${rows}</tbody></table>
    <h2 style="margin-top:22px">Fixtures</h2>
    <table><thead><tr><th>Seat order: A</th><th>B</th><th>Total</th><th>Winner</th><th>Duel seed</th></tr></thead>
      <tbody>${fixtureRows}</tbody></table>`;
  document.getElementById("rerunLeague").onclick = () => {
    state.leagueSeed = document.getElementById("leagueSeed").value || "season-1";
    render();
  };
}

function renderCompare() {
  const opponents = BOTS.filter((bot) => bot.id !== state.versionX && bot.id !== state.versionY)
    .slice(0, 3);
  const result = compareBotVersions(
    botById(state.versionX), botById(state.versionY), opponents, state.compareSeed);
  const diffCell = (diff) => diff > 0
    ? `<span class="delta-pos">+${diff}</span>`
    : diff < 0 ? `<span class="delta-neg">${diff}</span>` : "0";
  const rows = result.rows.map((row) => `<tr>
    <td><b>${esc(row.opponent.name)}</b><br><span class="note"><code>${esc(row.seed)}</code></span></td>
    <td>${row.scoreX} <span class="note">(opp ${row.oppScoreX})</span></td>
    <td>${row.scoreY} <span class="note">(opp ${row.oppScoreY})</span></td>
    <td>${diffCell(row.diff)}</td>
    <td>${row.changedOrders.length} orders changed</td></tr>`).join("");
  const changed = result.rows.flatMap((row) => row.changedOrders.map((c) => `<tr>
    <td>${esc(row.opponent.name)}</td><td>${c.playing}.${c.order}</td><td>${c.size}u</td><td>${c.ceiling}</td>
    <td>${c.bidX ?? "pass"} → ${esc(c.outcomeX)}</td>
    <td>${c.bidY ?? "pass"} → ${esc(c.outcomeY)}</td></tr>`)).join("");
  app.innerHTML = `
    <h2>Version comparison — same opponents, same seeds</h2>
    <div class="controls">
      <label>Version X<select id="versionX">${botOptions(state.versionX)}</select></label>
      <label>Version Y<select id="versionY">${botOptions(state.versionY)}</select></label>
      <label>Comparison seed<input type="text" id="compareSeed" value="${esc(state.compareSeed)}"></label>
      <button class="btn primary" id="rerunCompare">Compare versions</button>
    </div>
    <div class="seedbar">
      <div class="big"><small>${esc(result.versionX.name).toUpperCase()} TOTAL</small>${result.totalX}</div>
      <div class="big"><small>${esc(result.versionY.name).toUpperCase()} TOTAL</small>${result.totalY}</div>
      <div class="big"><small>DIFFERENCE (Y − X)</small>${diffCell(result.totalDiff)}</div>
      <div class="note">Three opponents, identical seeds for both versions.<br>
      Every order whose outcome changed is listed below.</div>
    </div>
    <table><thead><tr><th>Opponent</th><th>${esc(result.versionX.name)} score</th>
      <th>${esc(result.versionY.name)} score</th><th>Difference</th><th>Changed</th></tr></thead>
      <tbody>${rows}</tbody></table>
    <h2 style="margin-top:22px">Orders where the result changed</h2>
    <table><thead><tr><th>Opponent</th><th>Order</th><th>Size</th><th>Ceiling</th>
      <th>${esc(result.versionX.name)} bid → outcome</th>
      <th>${esc(result.versionY.name)} bid → outcome</th></tr></thead>
      <tbody>${changed || '<tr><td colspan="6">No order changed outcome.</td></tr>'}</tbody></table>`;
  const rerun = () => {
    state.versionX = document.getElementById("versionX").value;
    state.versionY = document.getElementById("versionY").value;
    state.compareSeed = document.getElementById("compareSeed").value || "compare-1";
    render();
  };
  document.getElementById("rerunCompare").onclick = rerun;
  document.getElementById("versionX").onchange = rerun;
  document.getElementById("versionY").onchange = rerun;
}

function renderDeveloper() {
  const duel = state.duel;
  app.innerHTML = `
    <h2>Developer — the bot interface</h2>
    <p>A bot is a JavaScript object with a <code>bid(state)</code> function. It receives only
    the visible state — order size, price ceiling, its cost, its own remaining capacity,
    the order number and its own seeded random stream — and returns one hidden integer
    bid, or <code>null</code> to pass. A bid counts only when
    <code>cost &lt; bid &le; ceiling</code> and the bot has enough capacity left.</p>
    <pre>export const myBot = {
  id: "my-bot",
  name: "My Bot",
  style: "What this bot tries to do, in one line.",
  bid(state) {
    // state: { size, ceiling, cost, capacityLeft,
    //          orderIndex, ordersLeft, seat, playing, rng }
    if (state.capacityLeft &lt; state.size) return null; // pass
    return state.cost + 2; // one hidden integer bid
  },
};
// Add myBot to the BOTS list in game/src/bots.js and it appears
// in the Arena, the leaderboard and the version comparison.</pre>
    <div class="cards">${BOTS.map((bot) => `<div class="card">
      <b style="font-size:19px">${esc(bot.name)}</b> <code>${esc(bot.id)}</code>
      <p class="note" style="margin:6px 0 0">${esc(bot.style)}</p></div>`).join("")}</div>
    <h2 style="margin-top:24px">Duel-log JSON export / import</h2>
    <p class="note">Current duel: ${esc(duel.botAName)} vs ${esc(duel.botBName)},
    seed <code>${esc(duel.seed)}</code>, log hash <code>#${duel.hash}</code>.
    Export writes the full log; import validates it and re-checks the hash
    before opening it in the Replay.</p>
    <div class="controls">
      <button class="btn primary" id="exportLog">Export current duel log</button>
      <button class="btn" id="downloadLog">Download JSON</button>
      <button class="btn" id="importLog">Import log from text below</button>
      <span class="note" id="logMessage">${esc(state.logMessage)}</span>
    </div>
    <textarea id="logText" spellcheck="false"
      placeholder="Exported duel-log JSON appears here — or paste one and import it.">${esc(state.logText)}</textarea>`;
  const area = document.getElementById("logText");
  document.getElementById("exportLog").onclick = () => {
    state.logText = exportDuelLogJson(state.duel);
    state.logMessage = "Exported " + state.duel.log.length + " log entries.";
    render();
  };
  document.getElementById("downloadLog").onclick = () => {
    const text = area.value || exportDuelLogJson(state.duel);
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "botarena-" + state.duel.seed + "-" + state.duel.hash + ".json";
    link.click();
    URL.revokeObjectURL(url);
  };
  document.getElementById("importLog").onclick = () => {
    try {
      const imported = importDuelLogJson(area.value);
      state.duel = imported;
      state.botA = imported.botA;
      state.botB = imported.botB;
      state.seed = imported.seed;
      state.replayStep = 1;
      state.screen = "replay";
      state.logMessage = "";
      render();
    } catch (err) {
      state.logText = area.value;
      state.logMessage = "Import refused: " + err.message;
      render();
    }
  };
}

function render() {
  document.querySelectorAll("#tabs button").forEach((btn) =>
    btn.classList.toggle("active", btn.dataset.screen === state.screen));
  if (state.screen === "replay") renderReplay();
  else if (state.screen === "leaderboard") renderLeaderboard();
  else if (state.screen === "compare") renderCompare();
  else if (state.screen === "developer") renderDeveloper();
  else renderArena();
}

document.querySelectorAll("#tabs button").forEach((btn) => {
  btn.onclick = () => { stopPlay(); state.screen = btn.dataset.screen; render(); };
});

state.duel = playDuel(botById(state.botA), botById(state.botB), state.seed);
if (params.get("shot") === "arena") state.step = Number(params.get("step") || 14);
if (params.get("shot") === "replay") state.replayStep = Number(params.get("step") || 37);
render();

// BotArena app: five screens, all driven live by the duel engine.
// Arena (play/pause/step) · Replay (why each order was won) · Leaderboard
// (round-robin) · Version comparison (changed orders) · Developer
// (bot interface, parametric bot builder, duel-log export/import).

import {
  runDuel, runLeague, compareVersions, exportDuelLogJson, importDuelLogJson,
  ORDERS_PER_DUEL, START_CAPACITY,
} from './duel-engine.js';
import { REFERENCE_BOTS, botById, makeParametricBot } from './reference-bots.js';

const params = new URLSearchParams(location.search);
const state = {
  screen: params.get('screen') || 'arena',
  roster: [...REFERENCE_BOTS],
  arena: {
    a: params.get('a') || 'taktik-v2',
    b: params.get('b') || 'sprint',
    seed: params.get('seed') || '42',
    cursor: clampInt(params.get('step'), 0, 60, 37),
    playing: false,
    timer: null,
  },
  replay: {
    a: params.get('a') || 'taktik-v2',
    b: params.get('b') || 'marge',
    seed: params.get('seed') || '42',
    cursor: clampInt(params.get('step'), 1, 60, 18),
    imported: null,
  },
  compare: {
    x: params.get('x') || 'taktik-v1',
    y: params.get('y') || 'taktik-v2',
    seed: params.get('seed') || '42',
  },
  leagueSeed: params.get('seed') || '42',
};

function clampInt(v, lo, hi, fallback) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
}
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const bot = (id) => botById(id, state.roster);
const allRows = (log) => [...log.legs[0].rows, ...log.legs[1].rows];

function setBanner(seed, hash) {
  $('#bannerSeed').textContent = seed;
  $('#bannerHash').textContent = hash || '—';
}

function botOptions(selected) {
  return state.roster.map((b) =>
    `<option value="${b.id}" ${b.id === selected ? 'selected' : ''}>${esc(b.name)}</option>`).join('');
}

function botCard(botDef, score, capacity, seatLabel) {
  const pct = Math.round((capacity / START_CAPACITY) * 100);
  return `<div class="card bot-card">
    <div class="score-label">${seatLabel}</div>
    <div class="bot-name"><span class="bot-dot" style="background:${botDef.color}"></span>${esc(botDef.name)}</div>
    <div class="bot-tag">${esc(botDef.tagline)}</div>
    <div class="big-score" style="color:${botDef.color}">${score}</div>
    <div class="score-label">points</div>
    <div class="capbar"><div class="capfill" style="width:${pct}%;background:${botDef.color}"></div></div>
    <div class="cap-text">capacity left: <b>${capacity}</b> / ${START_CAPACITY} units</div>
  </div>`;
}

// Scores/capacity of botA & botB after `cursor` revealed orders of a duel.
function snapshotAt(log, cursor) {
  const rows = allRows(log);
  let scoreA = 0, scoreB = 0, capA = START_CAPACITY, capB = START_CAPACITY;
  for (let i = 0; i < cursor; i++) {
    const r = rows[i];
    if (i === ORDERS_PER_DUEL) { capA = START_CAPACITY; capB = START_CAPACITY; } // leg 2 reset
    const aIsSeat1 = r.seat1Bot === log.botA;
    scoreA = aIsSeat1 ? legScore(log, 0, cursor, true) : scoreA;
    capA = aIsSeat1 ? r.capacity1After : r.capacity2After;
    capB = aIsSeat1 ? r.capacity2After : r.capacity1After;
    scoreB = legScore(log, 0, cursor, false);
  }
  return { scoreA, scoreB, capA, capB, row: cursor > 0 ? rows[cursor - 1] : null };
}
function legScore(log, _leg, cursor, isA) {
  const rows = allRows(log).slice(0, cursor);
  let s = 0;
  for (const r of rows) if (r.winnerBot === (isA ? log.botA : log.botB)) s += r.profit;
  return s;
}

function orderPanel(log, cursor, title) {
  const rows = allRows(log);
  const r = cursor > 0 ? rows[cursor - 1] : null;
  if (!r) return `<div class="card order-card"><div class="order-title">${title}</div>
    <div class="order-main">Press play or step →</div>
    <p class="lede" style="margin:0 auto">30 orders, played twice with seats swapped. Seat 1 wins ties.</p></div>`;
  const b1 = bot(r.seat1Bot), b2 = bot(r.seat2Bot);
  const bidText = (bid, valid, reason) => bid === null ? 'PASS' : `${bid}${valid ? '' : ' ✗'}`;
  return `<div class="card order-card">
    <div class="order-title">${title} · leg ${r.leg} of 2 · order ${r.order} of ${ORDERS_PER_DUEL}</div>
    <div class="order-main">📦 ${r.size} units · ceiling ${r.ceiling} · cost ${r.cost}</div>
    <div class="bid-row">
      <div class="bid-box ${r.winnerSeat === 1 ? 'winner' : ''}">
        <div class="bid-who">Seat 1 · ${esc(b1.name)} ${r.winnerSeat === 1 ? '🏆 +' + r.profit : ''}</div>
        <div class="bid-value" style="color:${b1.color}">${bidText(r.bid1, r.valid1)}</div>
        <div class="bid-who">${esc(r.reason1)} · capacity ${r.capacity1After} left</div>
      </div>
      <div class="bid-box ${r.winnerSeat === 2 ? 'winner' : ''}">
        <div class="bid-who">Seat 2 · ${esc(b2.name)} ${r.winnerSeat === 2 ? '🏆 +' + r.profit : ''}</div>
        <div class="bid-value" style="color:${b2.color}">${bidText(r.bid2, r.valid2)}</div>
        <div class="bid-who">${esc(r.reason2)} · capacity ${r.capacity2After} left</div>
      </div>
    </div>
    <div class="verdict ${r.winnerSeat === 0 ? 'none' : ''}">${esc(r.explanation)}</div>
  </div>`;
}

function logTable(log, cursor, clickable) {
  const rows = allRows(log);
  const body = rows.map((r, i) => {
    const w = r.winnerBot ? bot(r.winnerBot).name : 'nobody';
    return `<tr class="${i === cursor - 1 ? 'current' : i >= cursor ? 'future' : ''}"
      ${clickable ? `data-step="${i + 1}" style="cursor:pointer"` : ''}>
      <td>L${r.leg} #${r.order}</td><td>${r.size}u</td><td>≤${r.ceiling}</td>
      <td>${r.bid1 ?? 'pass'}</td><td>${r.bid2 ?? 'pass'}</td>
      <td>${esc(w)}${r.profit ? ' +' + r.profit : ''}</td>
      <td>${r.score1After}–${r.score2After}</td></tr>`;
  }).join('');
  return `<div class="card"><div class="order-title" style="text-align:left">Duel log — every order, both legs</div>
    <div class="logwrap"><table><thead><tr><th>Order</th><th>Size</th><th>Ceiling</th>
    <th>Seat 1 bid</th><th>Seat 2 bid</th><th>Winner</th><th>Leg score</th></tr></thead>
    <tbody>${body}</tbody></table></div></div>`;
}

function scoreSparkline(log, cursor) {
  const rows = allRows(log).slice(0, cursor);
  let a = 0, b = 0;
  const ptsA = ['0,80'], ptsB = ['0,80'];
  rows.forEach((r, i) => {
    if (r.winnerBot === log.botA) a += r.profit;
    if (r.winnerBot === log.botB) b += r.profit;
    const x = ((i + 1) / 60) * 600;
    ptsA.push(`${x},${80 - Math.min(74, a * 1.1)}`);
    ptsB.push(`${x},${80 - Math.min(74, b * 1.1)}`);
  });
  return `<svg class="spark" viewBox="0 0 600 90" preserveAspectRatio="none" aria-label="Score progression">
    <polyline points="${ptsA.join(' ')}" fill="none" stroke="${bot(log.botA).color}" stroke-width="3"/>
    <polyline points="${ptsB.join(' ')}" fill="none" stroke="${bot(log.botB).color}" stroke-width="3"/></svg>`;
}

// ---------- Screen 1: Arena / live duel ----------
function renderArena() {
  const s = state.arena;
  const log = runDuel(s.seed, bot(s.a), bot(s.b));
  setBanner(s.seed, log.hash);
  const snap = snapshotAt(log, s.cursor);
  const done = s.cursor >= 60;
  const result = done
    ? (log.winner ? `🏆 ${bot(log.winner).name} wins ${log.totals[log.botA]}–${log.totals[log.botB]}`
                  : `Draw ${log.totals[log.botA]}–${log.totals[log.botB]}`)
    : `Order ${Math.min(60, s.cursor + 1)} of 60 next`;
  $('#screen').innerHTML = `
    <div class="controls">
      <label>Bot A<select id="arenaA">${botOptions(s.a)}</select></label>
      <label>Bot B<select id="arenaB">${botOptions(s.b)}</select></label>
      <label>Seed<input type="text" id="arenaSeed" value="${esc(s.seed)}" size="10"></label>
      <button class="btn primary" id="arenaNew">New duel</button>
      <span class="pos" style="color:var(--muted)">${result} · hash <code>${log.hash}</code></span>
    </div>
    <div class="grid arena-grid">
      ${botCard(bot(s.a), snap.scoreA, snap.capA, 'Bot A · Seat 1 in leg 1')}
      ${orderPanel(log, s.cursor, 'Live duel')}
      ${botCard(bot(s.b), snap.scoreB, snap.capB, 'Bot B · Seat 1 in leg 2')}
    </div>
    <div class="transport">
      <button class="btn" id="tBack" ${s.cursor === 0 ? 'disabled' : ''}>⏮ Step back</button>
      <button class="btn primary" id="tPlay">${s.playing ? '⏸ Pause' : '▶ Play'}</button>
      <button class="btn" id="tFwd" ${done ? 'disabled' : ''}>Step forward ⏭</button>
      <input type="range" id="tSlider" min="0" max="60" value="${s.cursor}">
      <span class="pos">${s.cursor} / 60 orders revealed</span>
    </div>
    <div class="grid two-col">
      <div class="card"><div class="order-title" style="text-align:left">Score progression (both legs)</div>${scoreSparkline(log, s.cursor)}</div>
      ${logTable(log, s.cursor, false)}
    </div>`;
  const stop = () => { s.playing = false; clearInterval(s.timer); };
  $('#arenaNew').onclick = () => {
    stop();
    s.a = $('#arenaA').value; s.b = $('#arenaB').value; s.seed = $('#arenaSeed').value || '42';
    s.cursor = 0; renderArena();
  };
  $('#tBack').onclick = () => { stop(); s.cursor = Math.max(0, s.cursor - 1); renderArena(); };
  $('#tFwd').onclick = () => { stop(); s.cursor = Math.min(60, s.cursor + 1); renderArena(); };
  $('#tSlider').oninput = (e) => { stop(); s.cursor = Number(e.target.value); renderArena(); };
  $('#tPlay').onclick = () => {
    if (s.playing) { stop(); renderArena(); return; }
    if (s.cursor >= 60) s.cursor = 0;
    s.playing = true; renderArena();
    s.timer = setInterval(() => {
      s.cursor++;
      if (s.cursor >= 60) { stop(); }
      if (state.screen === 'arena') renderArena(); else stop();
    }, 650);
  };
  afterRender();
}

// ---------- Screen 2: Replay ----------
function renderReplay() {
  const s = state.replay;
  const log = s.imported || runDuel(s.seed, bot(s.a), bot(s.b));
  setBanner(log.seed, log.hash);
  const snap = snapshotAt(log, s.cursor);
  const r = allRows(log)[s.cursor - 1];
  $('#screen').innerHTML = `
    <h2 class="screen-title">Replay — step through a finished duel</h2>
    <p class="lede">Open any duel from its seed: the engine regenerates the identical log
    (hash <code>${log.hash}</code>), so a loss can be replayed move by move and every
    order explains why it was won or lost. Click any log row to jump to it.</p>
    <div class="controls">
      <label>Bot A<select id="repA">${botOptions(s.a)}</select></label>
      <label>Bot B<select id="repB">${botOptions(s.b)}</select></label>
      <label>Seed<input type="text" id="repSeed" value="${esc(s.seed)}" size="10"></label>
      <button class="btn primary" id="repOpen">Open replay</button>
      <span style="color:var(--muted)">Final: <b>${esc(bot(log.botA).name)} ${log.totals[log.botA]}</b> –
      <b>${log.totals[log.botB]} ${esc(bot(log.botB).name)}</b>${log.winner ? ` · 🏆 ${esc(bot(log.winner).name)}` : ' · draw'}</span>
    </div>
    <div class="grid arena-grid">
      ${botCard(bot(log.botA), snap.scoreA, snap.capA, 'Bot A')}
      ${orderPanel(log, s.cursor, 'Replay')}
      ${botCard(bot(log.botB), snap.scoreB, snap.capB, 'Bot B')}
    </div>
    <div class="transport">
      <button class="btn" id="rBack" ${s.cursor <= 1 ? 'disabled' : ''}>⏮ Previous order</button>
      <input type="range" id="rSlider" min="1" max="60" value="${s.cursor}">
      <button class="btn" id="rFwd" ${s.cursor >= 60 ? 'disabled' : ''}>Next order ⏭</button>
      <span class="pos">leg ${r.leg}, order ${r.order} · step ${s.cursor} / 60</span>
    </div>
    ${logTable(log, s.cursor, true)}`;
  $('#repOpen').onclick = () => {
    s.a = $('#repA').value; s.b = $('#repB').value; s.seed = $('#repSeed').value || '42';
    s.imported = null; s.cursor = 1; renderReplay();
  };
  $('#rBack').onclick = () => { s.cursor = Math.max(1, s.cursor - 1); renderReplay(); };
  $('#rFwd').onclick = () => { s.cursor = Math.min(60, s.cursor + 1); renderReplay(); };
  $('#rSlider').oninput = (e) => { s.cursor = Number(e.target.value); renderReplay(); };
  document.querySelectorAll('[data-step]').forEach((tr) =>
    tr.onclick = () => { s.cursor = Number(tr.dataset.step); renderReplay(); });
  afterRender();
}

// ---------- Screen 3: Leaderboard ----------
function renderLeaderboard() {
  const base = parseInt(state.leagueSeed, 10) || 42;
  const seeds = [base, base + 1, base + 2];
  const { standings, matrix } = runLeague(state.roster, seeds);
  setBanner(seeds.join(' · '), runDuel(seeds[0], state.roster[0], state.roster[1]).hash);
  const rows = standings.map((r, i) => {
    const b = bot(r.botId);
    return `<tr><td>${i + 1}. <span class="bot-dot" style="background:${b.color}"></span><b>${esc(b.name)}</b></td>
      <td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td>
      <td><b>${r.leaguePoints}</b></td><td>${r.averageScore.toFixed(1)}</td><td>${r.ordersWon}</td></tr>`;
  }).join('');
  const head = state.roster.map((b) => `<th>${esc(b.name)}</th>`).join('');
  const matrixRows = state.roster.map((rowBot) => {
    const cells = state.roster.map((colBot) => {
      if (rowBot.id === colBot.id) return '<td>—</td>';
      const fwd = matrix[`${rowBot.id}|${colBot.id}`];
      const rev = matrix[`${colBot.id}|${rowBot.id}`];
      const w = (fwd?.wins || 0) + (rev?.losses || 0);
      const d = (fwd?.draws || 0) + (rev?.draws || 0);
      const l = (fwd?.losses || 0) + (rev?.wins || 0);
      return `<td>${w}W ${d}D ${l}L</td>`;
    }).join('');
    return `<tr><td><b>${esc(rowBot.name)}</b></td>${cells}</tr>`;
  }).join('');
  $('#screen').innerHTML = `
    <h2 class="screen-title">Leaderboard — round-robin league</h2>
    <p class="lede">Every pair of built-in bots, both seat orders, on seeds ${seeds.join(', ')}
    (${standings[0].played} duels each). League points: 3 per win, 1 per draw.
    Fully deterministic — rerun it and the table is identical.</p>
    <div class="controls">
      <label>League base seed<input type="text" id="leagueSeed" value="${esc(state.leagueSeed)}" size="10"></label>
      <button class="btn primary" id="leagueRun">Run league</button>
    </div>
    <div class="grid two-col">
      <div class="card"><table><thead><tr><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th>
        <th>League pts</th><th>Avg score</th><th>Orders won</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="card"><div class="order-title" style="text-align:left">Head-to-head (row vs column)</div>
        <table class="matrix"><thead><tr><th></th>${head}</tr></thead><tbody>${matrixRows}</tbody></table></div>
    </div>`;
  $('#leagueRun').onclick = () => { state.leagueSeed = $('#leagueSeed').value || '42'; renderLeaderboard(); };
}

// ---------- Screen 4: Version comparison ----------
function renderCompare() {
  const s = state.compare;
  const base = parseInt(s.seed, 10) || 42;
  const seeds = [base, base + 1, base + 2, base + 3, base + 4];
  const opponents = state.roster.filter((b) => b.id !== s.x && b.id !== s.y).slice(0, 3);
  const cmp = compareVersions(bot(s.x), bot(s.y), opponents, seeds);
  setBanner(seeds.join(' · '), runDuel(seeds[0], bot(s.y), opponents[0]).hash);
  const total = Math.max(1, cmp.totalX + cmp.totalY);
  const perOpp = cmp.perOpponent.map((p) => `<tr>
    <td><b>${esc(bot(p.opponent).name)}</b></td><td>${p.scoreX}</td><td>${p.scoreY}</td>
    <td><span class="pill ${p.difference > 0 ? 'win' : p.difference < 0 ? 'lose' : 'draw'}">
    ${p.difference > 0 ? '+' : ''}${p.difference}</span></td></tr>`).join('');
  const changed = cmp.changedOrders.slice(0, 14).map((c) => `<tr>
    <td>${esc(bot(c.opponent).name)}</td><td>${c.seed}</td><td>L${c.leg} #${c.order}</td>
    <td>${c.size}u ≤${c.ceiling}</td><td>${c.xBid ?? 'pass'} → ${c.yBid ?? 'pass'}</td>
    <td>${c.xOutcome} → ${c.yOutcome}</td>
    <td><span class="pill ${c.swing > 0 ? 'win' : c.swing < 0 ? 'lose' : 'draw'}">${c.swing > 0 ? '+' : ''}${c.swing}</span></td></tr>`).join('');
  $('#screen').innerHTML = `
    <h2 class="screen-title">Version comparison — did the new bot actually improve?</h2>
    <p class="lede"><b>${esc(bot(s.x).name)}</b> (X) and <b>${esc(bot(s.y).name)}</b> (Y) face the same
    three opponents (${opponents.map((o) => esc(o.name)).join(', ')}) on the same seeds
    ${seeds.join(', ')}. Identical tasks, so every difference is the version change — and
    every order whose result changed is listed below.</p>
    <div class="controls">
      <label>Version X<select id="cmpX">${botOptions(s.x)}</select></label>
      <label>Version Y<select id="cmpY">${botOptions(s.y)}</select></label>
      <label>Base seed<input type="text" id="cmpSeed" value="${esc(s.seed)}" size="10"></label>
      <button class="btn primary" id="cmpRun">Compare</button>
    </div>
    <div class="kpis">
      <div class="kpi"><div class="v" style="color:${bot(s.x).color}">${cmp.totalX}</div><div class="k">${esc(bot(s.x).name)} total</div></div>
      <div class="kpi"><div class="v" style="color:${bot(s.y).color}">${cmp.totalY}</div><div class="k">${esc(bot(s.y).name)} total</div></div>
      <div class="kpi"><div class="v" style="color:${cmp.difference >= 0 ? 'var(--good)' : 'var(--bad)'}">${cmp.difference > 0 ? '+' : ''}${cmp.difference}</div><div class="k">Difference (Y − X)</div></div>
      <div class="kpi"><div class="v">${cmp.changedOrders.length}</div><div class="k">Orders changed</div></div>
    </div>
    <div class="diffbar">
      <div style="width:${(cmp.totalX / total) * 100}%;background:${bot(s.x).color}">X ${cmp.totalX}</div>
      <div style="width:${(cmp.totalY / total) * 100}%;background:${bot(s.y).color}">Y ${cmp.totalY}</div>
    </div>
    <div class="grid two-col">
      <div class="card"><div class="order-title" style="text-align:left">Per opponent (5 seeds each)</div>
        <table><thead><tr><th>Opponent</th><th>X score</th><th>Y score</th><th>Diff</th></tr></thead>
        <tbody>${perOpp}</tbody></table></div>
      <div class="card"><div class="order-title" style="text-align:left">Orders where the result changed (first 14 of ${cmp.changedOrders.length})</div>
        <table><thead><tr><th>Vs</th><th>Seed</th><th>Order</th><th>Task</th><th>Bid X → Y</th><th>Outcome</th><th>Swing</th></tr></thead>
        <tbody>${changed || '<tr><td colspan="7">No order changed — the versions play identically here.</td></tr>'}</tbody></table></div>
    </div>`;
  $('#cmpRun').onclick = () => {
    s.x = $('#cmpX').value; s.y = $('#cmpY').value; s.seed = $('#cmpSeed').value || '42';
    renderCompare();
  };
}

// ---------- Screen 5: Developer ----------
function renderDeveloper() {
  const log = runDuel(state.arena.seed, bot(state.arena.a), bot(state.arena.b));
  setBanner(log.seed, log.hash);
  $('#screen').innerHTML = `
    <h2 class="screen-title">Developer — write a bot, export a duel</h2>
    <p class="lede">A bot is a JavaScript function that receives the visible state and returns
    an integer bid, or <code>null</code> to pass. It sees the order and its own remaining
    capacity — never the opponent's hidden bid. Keep it deterministic (seed any randomness
    from <code>state.seed</code>) or your duels will not replay.</p>
    <div class="grid two-col">
      <div class="card"><div class="order-title" style="text-align:left">Bot interface</div>
<pre>// game/src/reference-bots.js — add yours to REFERENCE_BOTS
export const myBot = {
  id: 'my-bot', name: 'MyBot',
  tagline: 'What it does, in one line.',
  color: '#f72585',
  create(seed, seat) {          // fresh instance per leg
    return (state) =&gt; {
      // state.order: { index, size, ceiling, cost }
      // state.capacityLeft, state.ownScore,
      // state.ordersLeft, state.leg, state.seat
      const { order, capacityLeft } = state;
      if (capacityLeft &lt; order.size) return null; // pass
      if (order.ceiling &lt;= order.cost) return null;
      return order.cost + 2;    // integer bid &gt; cost, ≤ ceiling
    };
  },
};</pre>
        <p class="lede">Rules the engine enforces: bid must be an integer above cost
        (3 × size), at or below the ceiling, with enough capacity left. Lowest valid
        bid wins; Seat 1 wins ties; winner earns bid − cost and spends the capacity.
        Invalid bids and passes simply lose the order — the replay explains why.</p>
      </div>
      <div class="card"><div class="order-title" style="text-align:left">Try a parametric bot (no code)</div>
        <div class="controls" style="margin-top:10px">
          <label>Name<input type="text" id="devName" value="MyBot" size="12"></label>
          <label>Aggression %<input type="number" id="devAgg" value="70" min="0" max="100"></label>
          <label>Min headroom<input type="number" id="devPat" value="3" min="1" max="20"></label>
          <label>Endgame orders<input type="number" id="devEnd" value="5" min="0" max="30"></label>
          <button class="btn primary" id="devAdd">Add to roster</button>
        </div>
        <div class="msg" id="devMsg"></div>
        <div class="order-title" style="text-align:left;margin-top:16px">Duel-log export / import (JSON)</div>
        <p class="lede">Current arena duel: ${esc(bot(log.botA).name)} vs ${esc(bot(log.botB).name)},
        seed ${esc(log.seed)}, hash <code>${log.hash}</code>. Export it, share it, import it
        anywhere — the hash is recomputed on import, so a tampered log is refused.</p>
        <div class="controls">
          <button class="btn" id="devExport">⬇ Export duel log JSON</button>
          <button class="btn" id="devImport">Import from box ↓ &amp; open replay</button>
        </div>
        <textarea id="devJson" placeholder="Paste a botarena-duel-log/v1 JSON here to import…"></textarea>
        <div class="msg" id="devIoMsg"></div>
      </div>
    </div>`;
  $('#devAdd').onclick = () => {
    const custom = makeParametricBot({
      name: $('#devName').value.trim() || 'MyBot',
      aggression: clampInt($('#devAgg').value, 0, 100, 70),
      patience: clampInt($('#devPat').value, 1, 20, 3),
      endgame: clampInt($('#devEnd').value, 0, 30, 5),
    });
    state.roster = state.roster.filter((b) => b.id !== custom.id);
    state.roster.push(custom);
    $('#devMsg').className = 'msg ok';
    $('#devMsg').textContent = `Added “${custom.name}” — it now appears in Arena, Replay, Leaderboard and Comparison.`;
  };
  $('#devExport').onclick = () => {
    const text = exportDuelLogJson(log);
    $('#devJson').value = text;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = `botarena-duel-seed-${log.seed}-${log.hash}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    $('#devIoMsg').className = 'msg ok';
    $('#devIoMsg').textContent = `Exported ${text.length} bytes, hash ${log.hash}.`;
  };
  $('#devImport').onclick = () => {
    try {
      const imported = importDuelLogJson($('#devJson').value);
      state.replay.imported = imported;
      state.replay.cursor = 1;
      state.screen = 'replay';
      render();
    } catch (err) {
      $('#devIoMsg').className = 'msg err';
      $('#devIoMsg').textContent = 'Import refused: ' + err.message;
    }
  };
}

// Keep the current log row in view, and let ←/→ step the arena/replay —
// replaying a loss move by move should not need mouse hunting.
function afterRender() {
  const current = document.querySelector('tr.current');
  const wrap = document.querySelector('.logwrap');
  if (current && wrap) wrap.scrollTop = Math.max(0, current.offsetTop - wrap.clientHeight / 2);
}
document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, textarea, select')) return;
  const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
  if (!delta) return;
  if (state.screen === 'arena') {
    state.arena.cursor = Math.max(0, Math.min(60, state.arena.cursor + delta));
    renderArena();
  } else if (state.screen === 'replay') {
    state.replay.cursor = Math.max(1, Math.min(60, state.replay.cursor + delta));
    renderReplay();
  }
});

const RENDERERS = {
  arena: renderArena, replay: renderReplay, leaderboard: renderLeaderboard,
  compare: renderCompare, developer: renderDeveloper,
};
function render() {
  document.querySelectorAll('#tabs button').forEach((b) =>
    b.classList.toggle('active', b.dataset.screen === state.screen));
  (RENDERERS[state.screen] || renderArena)();
  afterRender();
}
document.querySelectorAll('#tabs button').forEach((b) =>
  b.onclick = () => { state.screen = b.dataset.screen; render(); });
render();

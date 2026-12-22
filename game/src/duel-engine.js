// BotArena duel engine: deterministic sealed-bid delivery orders.
// Same seed + same two bots => byte-identical duel log (and hash), always.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const SEAT_PRIORITY = 'Seat 1 wins ties';

// --- seeded randomness (no Math.random, no clock, anywhere in the engine) ---
export function hashSeedString(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function seededRandom(seedText) {
  let state = hashSeedString(String(seedText)) || 1;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 30 orders: size 1..5 capacity units, price ceiling 8..28 points.
// A big order with a low ceiling can be unwinnable (ceiling <= cost): nobody gets it.
export function generateOrders(seed) {
  const rand = seededRandom('orders:' + seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(rand() * 5);
    const ceiling = 8 + Math.floor(rand() * 21);
    orders.push({ index: i + 1, size, ceiling, cost: size * COST_PER_UNIT });
  }
  return orders;
}

// Why a bid counts or not. A bid is valid only above cost, at or below the
// ceiling, an integer, and backed by enough remaining capacity.
export function judgeBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, reason: 'passed' };
  if (!Number.isInteger(bid)) return { valid: false, reason: 'not an integer bid' };
  if (capacityLeft < order.size) return { valid: false, reason: 'not enough capacity left' };
  if (bid <= order.cost) return { valid: false, reason: `bid ${bid} is not above cost ${order.cost}` };
  if (bid > order.ceiling) return { valid: false, reason: `bid ${bid} is above ceiling ${order.ceiling}` };
  return { valid: true, reason: 'valid bid' };
}

// One playing ("leg") of the order sequence. seat1Bot / seat2Bot are bot
// definitions { id, name, create(seed, seat) -> bidFunction }.
// The bid function receives only what a bot may see: the order, its own
// remaining capacity, its own score, and how many orders remain.
export function playLeg(seed, orders, seat1Bot, seat2Bot, legNumber) {
  const seats = [
    { bot: seat1Bot, seat: 1, capacity: START_CAPACITY, score: 0, bidFn: seat1Bot.create(seed, 1) },
    { bot: seat2Bot, seat: 2, capacity: START_CAPACITY, score: 0, bidFn: seat2Bot.create(seed, 2) },
  ];
  const rows = [];
  for (const order of orders) {
    const bids = seats.map((s) => {
      const visibleState = {
        seed,
        leg: legNumber,
        seat: s.seat,
        order: { index: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost },
        capacityLeft: s.capacity,
        ownScore: s.score,
        ordersLeft: ORDERS_PER_DUEL - order.index + 1,
        ordersTotal: ORDERS_PER_DUEL,
      };
      const raw = s.bidFn(visibleState);
      return raw === undefined ? null : raw;
    });
    const judged = bids.map((bid, i) => judgeBid(bid, order, seats[i].capacity));
    let winnerSeat = 0;
    let explanation;
    if (judged[0].valid && judged[1].valid) {
      if (bids[0] < bids[1]) { winnerSeat = 1; explanation = `Seat 1 bid lower (${bids[0]} < ${bids[1]}), so Seat 1 wins the order.`; }
      else if (bids[1] < bids[0]) { winnerSeat = 2; explanation = `Seat 2 bid lower (${bids[1]} < ${bids[0]}), so Seat 2 wins the order.`; }
      else { winnerSeat = 1; explanation = `Equal bids (${bids[0]} = ${bids[1]}): fixed seat priority decides — ${SEAT_PRIORITY}.`; }
    } else if (judged[0].valid || judged[1].valid) {
      winnerSeat = judged[0].valid ? 1 : 2;
      const loser = winnerSeat === 1 ? 2 : 1;
      explanation = `Only Seat ${winnerSeat} made a valid bid; Seat ${loser} ${judged[loser - 1].reason}.`;
    } else {
      explanation = `No valid bid (Seat 1 ${judged[0].reason}; Seat 2 ${judged[1].reason}) — the order goes to nobody.`;
    }
    let profit = 0;
    if (winnerSeat > 0) {
      const w = seats[winnerSeat - 1];
      profit = bids[winnerSeat - 1] - order.cost;
      w.capacity -= order.size;
      w.score += profit;
    }
    rows.push({
      leg: legNumber,
      order: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: order.cost,
      seat1Bot: seat1Bot.id,
      seat2Bot: seat2Bot.id,
      bid1: bids[0],
      bid2: bids[1],
      valid1: judged[0].valid,
      valid2: judged[1].valid,
      reason1: judged[0].reason,
      reason2: judged[1].reason,
      winnerSeat,
      winnerBot: winnerSeat === 0 ? null : seats[winnerSeat - 1].bot.id,
      profit,
      capacity1After: seats[0].capacity,
      capacity2After: seats[1].capacity,
      score1After: seats[0].score,
      score2After: seats[1].score,
      explanation,
    });
  }
  return {
    leg: legNumber,
    seat1Bot: seat1Bot.id,
    seat2Bot: seat2Bot.id,
    seat1Score: seats[0].score,
    seat2Score: seats[1].score,
    seat1CapacityLeft: seats[0].capacity,
    seat2CapacityLeft: seats[1].capacity,
    rows,
  };
}

// A full duel: the same 30 orders played twice, seats swapped, capacity reset
// to 24 for each playing. Higher total wins; equal totals draw.
export function runDuel(seed, botA, botB) {
  const orders = generateOrders(seed);
  const leg1 = playLeg(seed, orders, botA, botB, 1);
  const leg2 = playLeg(seed, orders, botB, botA, 2);
  const totalA = leg1.seat1Score + leg2.seat2Score;
  const totalB = leg1.seat2Score + leg2.seat1Score;
  const log = {
    format: 'botarena-duel-log/v1',
    seed: String(seed),
    botA: botA.id,
    botB: botB.id,
    seatPriority: SEAT_PRIORITY,
    orders,
    legs: [leg1, leg2],
    totals: { [botA.id]: totalA, [botB.id]: totalB },
    winner: totalA === totalB ? null : totalA > totalB ? botA.id : botB.id,
  };
  log.hash = duelLogHash(log);
  return log;
}

// Canonical JSON (sorted keys) so the hash never depends on key order.
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  const keys = Object.keys(value).filter((k) => k !== 'hash').sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}';
}

// Short, stable hash of the whole duel log (cyrb53 pair, 13 hex chars).
export function duelLogHash(log) {
  const text = canonicalJson(log);
  let h1 = 0xdeadbeef ^ text.length;
  let h2 = 0x41c6ce57 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(5, '0');
}

export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

// Import + verify: recompute the hash and refuse a tampered or foreign log.
export function importDuelLogJson(text) {
  const log = JSON.parse(text);
  if (!log || log.format !== 'botarena-duel-log/v1') throw new Error('Not a botarena-duel-log/v1 file.');
  if (!Array.isArray(log.legs) || log.legs.length !== 2) throw new Error('Log must hold exactly two legs.');
  const recomputed = duelLogHash(log);
  if (log.hash !== recomputed) throw new Error(`Hash mismatch: file says ${log.hash}, recomputed ${recomputed}.`);
  return log;
}

// Round-robin league: every pair, both seat orders, over several seeds.
// 3 league points per duel win, 1 per draw; average score per duel.
export function runLeague(bots, seeds) {
  const table = new Map(bots.map((b) => [b.id, {
    botId: b.id, played: 0, wins: 0, draws: 0, losses: 0,
    leaguePoints: 0, totalScore: 0, ordersWon: 0,
  }]));
  const matrix = {};
  const duels = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        for (const [first, second] of [[bots[i], bots[j]], [bots[j], bots[i]]]) {
          const log = runDuel(seed, first, second);
          duels.push(log);
          const a = table.get(first.id);
          const b = table.get(second.id);
          a.played++; b.played++;
          a.totalScore += log.totals[first.id];
          b.totalScore += log.totals[second.id];
          for (const leg of log.legs) for (const row of leg.rows) {
            if (row.winnerBot) table.get(row.winnerBot).ordersWon++;
          }
          const key = `${first.id}|${second.id}`;
          matrix[key] = matrix[key] || { wins: 0, draws: 0, losses: 0 };
          if (log.winner === first.id) { a.wins++; b.losses++; a.leaguePoints += 3; matrix[key].wins++; }
          else if (log.winner === second.id) { b.wins++; a.losses++; b.leaguePoints += 3; matrix[key].losses++; }
          else { a.draws++; b.draws++; a.leaguePoints += 1; b.leaguePoints += 1; matrix[key].draws++; }
        }
      }
    }
  }
  const standings = [...table.values()]
    .map((r) => ({ ...r, averageScore: r.played ? r.totalScore / r.played : 0 }))
    .sort((x, y) => y.leaguePoints - x.leaguePoints || y.averageScore - x.averageScore || x.botId.localeCompare(y.botId));
  return { standings, matrix, duels };
}

// Version comparison: X and Y each face the same opponents on the same seeds
// (always in the botA slot, so rows line up order by order). Returns the
// score difference and every order whose outcome changed between versions.
export function compareVersions(botX, botY, opponents, seeds) {
  const changedOrders = [];
  const perOpponent = [];
  let totalX = 0;
  let totalY = 0;
  for (const opponent of opponents) {
    let scoreX = 0;
    let scoreY = 0;
    for (const seed of seeds) {
      const logX = runDuel(seed, botX, opponent);
      const logY = runDuel(seed, botY, opponent);
      scoreX += logX.totals[botX.id];
      scoreY += logY.totals[botY.id];
      for (let leg = 0; leg < 2; leg++) {
        for (let r = 0; r < ORDERS_PER_DUEL; r++) {
          const rx = logX.legs[leg].rows[r];
          const ry = logY.legs[leg].rows[r];
          const xWon = rx.winnerBot === botX.id;
          const yWon = ry.winnerBot === botY.id;
          const xProfit = xWon ? rx.profit : 0;
          const yProfit = yWon ? ry.profit : 0;
          if (xWon !== yWon || xProfit !== yProfit) {
            changedOrders.push({
              opponent: opponent.id, seed: String(seed), leg: leg + 1, order: rx.order,
              size: rx.size, ceiling: rx.ceiling,
              xBid: leg === 0 ? rx.bid1 : rx.bid2,
              yBid: leg === 0 ? ry.bid1 : ry.bid2,
              opponentBidX: leg === 0 ? rx.bid2 : rx.bid1,
              opponentBidY: leg === 0 ? ry.bid2 : ry.bid1,
              xOutcome: xWon ? `won +${xProfit}` : 'lost',
              yOutcome: yWon ? `won +${yProfit}` : 'lost',
              swing: yProfit - xProfit,
            });
          }
        }
      }
    }
    perOpponent.push({ opponent: opponent.id, scoreX, scoreY, difference: scoreY - scoreX });
    totalX += scoreX;
    totalY += scoreY;
  }
  return { botX: botX.id, botY: botY.id, opponents: opponents.map((o) => o.id), seeds: seeds.map(String), perOpponent, totalX, totalY, difference: totalY - totalX, changedOrders };
}

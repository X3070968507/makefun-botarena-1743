// BotArena reference bots. A bot is a definition:
//   { id, name, tagline, color, create(seed, seat) -> bidFunction }
// bidFunction(visibleState) returns an integer bid, or null to pass.
// visibleState: { seed, leg, seat, order:{index,size,ceiling,cost},
//                 capacityLeft, ownScore, ordersLeft, ordersTotal }
// Every bot here is deterministic: same seed + seat => same bids, every run.

import { seededRandom } from './duel-engine.js';

function clampBid(bid, state) {
  const { order, capacityLeft } = state;
  if (capacityLeft < order.size) return null;
  if (order.ceiling <= order.cost) return null; // no bid can be above cost
  return Math.max(order.cost + 1, Math.min(order.ceiling, Math.round(bid)));
}

// Sprint: bids barely above cost to win volume, spends capacity fast.
export const sprintBot = {
  id: 'sprint',
  name: 'Sprint',
  tagline: 'Bids cost+1 or cost+2 — wins volume, burns capacity early.',
  color: '#ff7847',
  create() {
    return (state) => clampBid(state.order.cost + (state.order.size >= 4 ? 2 : 1), state);
  },
};

// Marge: bids for margin, only takes orders that pay well per unit.
export const margeBot = {
  id: 'marge',
  name: 'Marge',
  tagline: 'Bids near the ceiling and passes on thin orders — margin over volume.',
  color: '#ffd166',
  create() {
    return (state) => {
      const { order } = state;
      const headroom = order.ceiling - order.cost;
      if (headroom < 4) return null; // not worth the capacity
      return clampBid(order.ceiling - Math.max(1, Math.floor(headroom / 5)), state);
    };
  },
};

// Taktik v1: adapts to remaining capacity vs orders left. When capacity is
// scarce relative to the orders still coming, it demands more margin; when
// capacity would otherwise go to waste, it bids low to convert it.
export const taktikV1Bot = {
  id: 'taktik-v1',
  name: 'Taktik v1',
  tagline: 'Adapts to remaining capacity and orders left; guards scarce capacity.',
  color: '#4cc9f0',
  create() {
    return (state) => {
      const { order, capacityLeft, ordersLeft } = state;
      const headroom = order.ceiling - order.cost;
      if (headroom < 2) return null;
      const scarcity = capacityLeft / Math.max(1, ordersLeft); // units per remaining order
      let share;
      if (scarcity < 0.8) share = 0.75;       // capacity scarce: charge for it
      else if (scarcity < 1.6) share = 0.45;  // balanced
      else share = 0.15;                       // capacity to burn: bid low
      if (ordersLeft <= 3) share = Math.min(share, 0.2); // endgame: convert or lose it
      return clampBid(order.cost + Math.max(1, Math.round(headroom * share)), state);
    };
  },
};

// Taktik v2: same idea, tuned — value density (profit per capacity unit)
// gates the bid, and the endgame conversion starts earlier. The version
// comparison screen exists to prove (or refute) that v2 beats v1.
export const taktikV2Bot = {
  id: 'taktik-v2',
  name: 'Taktik v2',
  tagline: 'Taktik tuned: profit-per-unit gate, earlier endgame conversion.',
  color: '#4361ee',
  create() {
    return (state) => {
      const { order, capacityLeft, ordersLeft } = state;
      const headroom = order.ceiling - order.cost;
      if (headroom < 2) return null;
      const scarcity = capacityLeft / Math.max(1, ordersLeft);
      let share;
      if (scarcity < 0.7) share = 0.75;
      else if (scarcity < 1.4) share = 0.52;
      else share = 0.25;
      if (ordersLeft <= 6 && capacityLeft >= order.size * 2) share = Math.min(share, 0.18);
      const bid = clampBid(order.cost + Math.max(1, Math.round(headroom * share)), state);
      if (bid === null) return null;
      const profitPerUnit = (bid - order.cost) / order.size;
      // Skip low-density orders while plenty of orders remain to fill capacity.
      if (profitPerUnit < 1.1 && ordersLeft > capacityLeft && scarcity < 1.2) return null;
      return bid;
    };
  },
};

// Zufall-fix: seeded pseudo-random bids — "random", but the seed fixes every
// bid, so its duels replay exactly like everyone else's.
export const zufallFixBot = {
  id: 'zufall-fix',
  name: 'Zufall-fix',
  tagline: 'Seeded pseudo-random bids — chaotic, yet perfectly replayable.',
  color: '#b388ff',
  create(seed, seat) {
    const rand = seededRandom(`zufall:${seed}:${seat}`);
    return (state) => {
      const { order } = state;
      if (rand() < 0.12) return null;
      const headroom = order.ceiling - order.cost;
      if (headroom < 1) return null;
      return clampBid(order.cost + 1 + Math.floor(rand() * headroom), state);
    };
  },
};

// Kapitaen: patient sniper — waits for high-ceiling small orders, then
// undercuts hard; lets big low-ceiling orders go.
export const kapitaenBot = {
  id: 'kapitaen',
  name: 'Kapitän',
  tagline: 'Patient sniper: hoards capacity for small, high-ceiling orders.',
  color: '#2ee6a8',
  create() {
    return (state) => {
      const { order, capacityLeft, ordersLeft } = state;
      const headroom = order.ceiling - order.cost;
      if (headroom < 3) return null;
      const density = headroom / order.size;
      const late = ordersLeft <= 8;
      if (density < 2.2 && !late) return null;
      if (capacityLeft <= 6 && density < 3 && !late) return null;
      return clampBid(order.cost + Math.max(1, Math.round(headroom * (late ? 0.25 : 0.4))), state);
    };
  },
};

export const REFERENCE_BOTS = [sprintBot, margeBot, taktikV1Bot, taktikV2Bot, zufallFixBot, kapitaenBot];

export function botById(id, roster = REFERENCE_BOTS) {
  return roster.find((b) => b.id === id) || roster[0];
}

// Build a bot from developer-page parameters (no code execution needed):
// aggression = how close to cost it bids, patience = minimum headroom.
export function makeParametricBot({ name, aggression, patience, endgame }) {
  const id = 'custom-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return {
    id: id || 'custom-bot',
    name: name || 'Custom bot',
    tagline: `Parametric bot: aggression ${aggression}%, patience ${patience}, endgame ${endgame}.`,
    color: '#f72585',
    create() {
      return (state) => {
        const { order, ordersLeft } = state;
        const headroom = order.ceiling - order.cost;
        if (headroom < patience) return null;
        let share = 1 - aggression / 100;
        if (ordersLeft <= endgame) share = Math.min(share, 0.15);
        return clampBid(order.cost + Math.max(1, Math.round(headroom * share)), state);
      };
    },
  };
}

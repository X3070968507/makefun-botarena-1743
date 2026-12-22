// BotArena engine tests: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  runDuel, runLeague, compareVersions, generateOrders, judgeBid,
  exportDuelLogJson, importDuelLogJson, duelLogHash,
} from '../game/src/duel-engine.js';
import { REFERENCE_BOTS, botById } from '../game/src/reference-bots.js';

test('orders: exactly 30, size 1-5, ceiling 8-28, cost 3/unit', () => {
  for (const seed of ['1', '42', 'arena-7']) {
    const orders = generateOrders(seed);
    assert.equal(orders.length, 30);
    for (const o of orders) {
      assert.ok(o.size >= 1 && o.size <= 5);
      assert.ok(o.ceiling >= 8 && o.ceiling <= 28);
      assert.equal(o.cost, o.size * 3);
    }
  }
});

test('determinism: same seed + bots => identical log and hash', () => {
  const a = runDuel('42', botById('taktik-v2'), botById('zufall-fix'));
  const b = runDuel('42', botById('taktik-v2'), botById('zufall-fix'));
  assert.deepEqual(a, b);
  assert.equal(a.hash, b.hash);
  assert.equal(a.hash, duelLogHash(a));
  const c = runDuel('43', botById('taktik-v2'), botById('zufall-fix'));
  assert.notEqual(c.hash, a.hash);
});

test('rules invariants across every pairing and several seeds', () => {
  for (const seed of ['1', '42', '99']) {
    for (const botA of REFERENCE_BOTS) {
      for (const botB of REFERENCE_BOTS) {
        if (botA.id === botB.id) continue;
        const log = runDuel(seed, botA, botB);
        assert.equal(log.legs.length, 2);
        // seats swapped in leg 2, capacity reset to 24
        assert.equal(log.legs[1].seat1Bot, botB.id);
        assert.equal(log.legs[1].seat2Bot, botA.id);
        for (const leg of log.legs) {
          assert.equal(leg.rows.length, 30);
          let spent1 = 0, spent2 = 0;
          for (const r of leg.rows) {
            if (r.winnerSeat === 1) { spent1 += r.size; assert.equal(r.profit, r.bid1 - r.cost); assert.ok(r.valid1); }
            if (r.winnerSeat === 2) { spent2 += r.size; assert.equal(r.profit, r.bid2 - r.cost); assert.ok(r.valid2); }
            if (r.winnerSeat === 0) assert.ok(!r.valid1 && !r.valid2);
            if (r.valid1 && r.valid2 && r.bid1 === r.bid2) assert.equal(r.winnerSeat, 1, 'Seat 1 wins ties');
            if (r.valid1 && r.valid2 && r.bid1 !== r.bid2)
              assert.equal(r.winnerSeat, r.bid1 < r.bid2 ? 1 : 2, 'lowest valid bid wins');
            assert.ok(r.capacity1After >= 0 && r.capacity2After >= 0);
          }
          assert.equal(leg.seat1CapacityLeft, 24 - spent1);
          assert.equal(leg.seat2CapacityLeft, 24 - spent2);
        }
        const totalA = log.legs[0].seat1Score + log.legs[1].seat2Score;
        assert.equal(log.totals[botA.id], totalA);
        if (log.totals[botA.id] === log.totals[botB.id]) assert.equal(log.winner, null);
      }
    }
  }
});

test('judgeBid: validity edges', () => {
  const order = { index: 1, size: 2, ceiling: 20, cost: 6 };
  assert.equal(judgeBid(null, order, 24).valid, false);
  assert.equal(judgeBid(6, order, 24).valid, false, 'bid must be above cost');
  assert.equal(judgeBid(21, order, 24).valid, false, 'bid must not exceed ceiling');
  assert.equal(judgeBid(7.5, order, 24).valid, false, 'integer bids only');
  assert.equal(judgeBid(7, order, 1).valid, false, 'needs enough capacity');
  assert.equal(judgeBid(20, order, 2).valid, true);
});

test('unwinnable order (ceiling <= cost) goes to nobody', () => {
  const greedy = { id: 'g', name: 'G', create: () => () => 99 };
  const log = runDuel('42', greedy, greedy);
  for (const leg of log.legs) for (const r of leg.rows) assert.equal(r.winnerSeat, 0);
  assert.equal(log.winner, null);
});

test('league: points accounting and averages', () => {
  const { standings } = runLeague(REFERENCE_BOTS, ['42', '43', '44']);
  assert.equal(standings.length, REFERENCE_BOTS.length);
  for (const r of standings) {
    assert.equal(r.played, (REFERENCE_BOTS.length - 1) * 2 * 3);
    assert.equal(r.wins + r.draws + r.losses, r.played);
    assert.equal(r.leaguePoints, r.wins * 3 + r.draws);
    assert.ok(Math.abs(r.averageScore - r.totalScore / r.played) < 1e-9);
  }
  for (let i = 1; i < standings.length; i++)
    assert.ok(standings[i - 1].leaguePoints >= standings[i].leaguePoints);
});

test('version comparison lines up identical tasks', () => {
  const opponents = [botById('sprint'), botById('marge'), botById('kapitaen')];
  const cmp = compareVersions(botById('taktik-v1'), botById('taktik-v2'), opponents, ['42', '43']);
  assert.equal(cmp.difference, cmp.totalY - cmp.totalX);
  assert.equal(cmp.perOpponent.length, 3);
  for (const c of cmp.changedOrders) assert.ok(c.xOutcome !== c.yOutcome || c.swing !== 0);
  const same = compareVersions(botById('sprint'), botById('sprint'), opponents, ['42']);
  assert.equal(same.difference, 0);
  assert.equal(same.changedOrders.length, 0);
});

test('export/import roundtrip, tamper refused', () => {
  const log = runDuel('42', botById('sprint'), botById('marge'));
  const back = importDuelLogJson(exportDuelLogJson(log));
  assert.deepEqual(back, log);
  const tampered = exportDuelLogJson(log).replace('"profit": 1', '"profit": 9');
  if (tampered !== exportDuelLogJson(log))
    assert.throws(() => importDuelLogJson(tampered), /Hash mismatch/);
  assert.throws(() => importDuelLogJson('{"format":"nope"}'), /Not a botarena/);
});

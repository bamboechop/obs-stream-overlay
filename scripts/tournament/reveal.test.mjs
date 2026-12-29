import assert from 'node:assert/strict';
// eslint-disable-next-line test/no-import-node-test -- Uses the built-in Node runner.
import { it } from 'node:test';
import { fitName } from '../../src/components/tournament/fitName.ts';
import { coinPose, frameAt, liveAction, pacing, sequence } from '../../src/components/tournament/reveal.ts';
import fixtures from './fixtures.json' with { type: 'json' };

it('only accepts the selected individual result or the actual coronation', () => {
  const { event, partial, revealed } = fixtures;
  const [match] = revealed.matches;
  const [result] = revealed.results;
  assert.equal(liveAction(event, match, result, false), 'coin');
  assert.equal(liveAction(event, match, partial.results[0], false), undefined);
  assert.equal(liveAction({ ...event, action: 'reveal' }, match, partial.results[0], false), 'reveal');
  for (const change of [
    { matchId: 'other' },
    { round: 2 },
    { action: 'reveal-all' },
    { action: 'advance' },
    { action: 'crown' },
  ]) {
    assert.equal(liveAction({
      ...event,
      ...change,
    }, match, result, false), undefined);
  }
  assert.equal(liveAction({ ...event, action: 'crown' }, match, result, true), 'crown');
});

it('counts together at each pace, withholding the decision through the pause', () => {
  const win = {
    decision: 'votes',
    first: { votes: 0 },
    second: { votes: 1 },
  };
  for (const [pace, { count, pause }] of Object.entries(pacing)) {
    const plan = sequence('reveal', win, pace, false, 1);
    assert.equal(frameAt(plan, 1).progress, 0);
    assert.equal(frameAt(plan, 1 + count / 2).progress, 0.5);
    assert.equal(frameAt(plan, 1 + count).progress, 1);
    assert.equal(frameAt(plan, count + pause).won, false);
    assert.equal(frameAt(plan, count + pause + 1).won, true);
    assert.equal(plan.crown, undefined);
  }
});

it('waits indefinitely on a tie, including 0–0, and joins rapid coin and crown commands without restarting', () => {
  const [decided] = fixtures.revealed.results;
  const scores = sequence('reveal', fixtures.partial.results[0], 'normal', false, 200);
  assert.deepEqual(frameAt(scores, 100000), {
    progress: 1,
    tossMs: undefined,
    won: false,
    celebrating: false,
  });
  const coin = sequence('coin', decided, 'normal', false, 300, scores);
  assert.equal(coin.scored, scores.scored);
  assert.equal(coin.toss, scores.scored + pacing.normal.pause);
  assert.equal(frameAt(coin, coin.toss - 1).tossMs, undefined);
  assert.equal(frameAt(coin, coin.toss).tossMs, 0);
  assert.equal(frameAt(coin, coin.toss + 2465).won, false);
  const crown = sequence('crown', decided, 'normal', true, 400, coin);
  assert.deepEqual(crown, sequence('replay', decided, 'normal', true, 200));
  assert.equal(frameAt(crown, coin.won).won, true);
  assert.equal(frameAt(crown, crown.crown - 1).celebrating, false);
  assert.equal(frameAt(crown, crown.crown).celebrating, true);
  const delayed = sequence('coin', decided, 'quick', false, 9000);
  assert.equal(delayed.toss, 9000);
  assert.equal(frameAt(delayed, 9000).progress, 1);
  const later = sequence('crown', decided, 'normal', true, 20000);
  assert.equal(later.toss, undefined);
  assert.equal(later.won, undefined);
  assert.equal(later.crown, 20000);
});

it('shortens only dramatic 0–0 counts and keeps the selected pause and toss duration', () => {
  const [pending] = fixtures.partial.results;
  const [decided] = fixtures.revealed.results;
  const tied = {
    ...decided,
    first: { votes: 6 },
    second: { votes: 6 },
  };
  const full = sequence('replay', tied, 'dramatic', false, 0);
  assert.equal(full.scored, pacing.dramatic.count);
  const zero = sequence('replay', decided, 'dramatic', false, 0);
  assert.equal(zero.scored, pacing.normal.count);
  assert.equal(zero.toss - zero.scored, pacing.dramatic.pause);
  assert.equal(zero.won - zero.toss, full.won - full.toss);
  const hold = sequence('reveal', pending, 'dramatic', false, 0);
  assert.equal(hold.end, zero.scored);
  assert.equal(hold.toss, undefined);
  assert.deepEqual(sequence('coin', decided, 'dramatic', false, 500, hold), zero);
});

it('aligns the flight and decreasing hops to Coin.wav and always faces the saved entrant', () => {
  for (const second of [false, true]) {
    const rest = second ? 180 : 0;
    for (const ms of [235, 2005, 2160, 2330, 2465]) {
      assert.equal(coinPose(ms, second).lift, 0);
    }
    assert.equal(coinPose(1120, second).lift, 286);
    assert.equal(coinPose(2082.5, second).lift, 27);
    assert.equal(coinPose(2245, second).lift, 12);
    assert.equal(coinPose(2397.5, second).lift, 4);
    assert.ok(Math.abs(coinPose(2004.99, second).pitch - 2160 - rest - 16) < 0.1);
    assert.deepEqual(coinPose(2465, second), {
      pitch: rest,
      lift: 0,
      drift: 0,
      bank: 0,
    });
    assert.equal(coinPose(10000, second).pitch, rest);
  }
});

it('fits long credits against the actual 84px champion heading and restores the default size for a short name', (t) => {
  globalThis.getComputedStyle = () => ({ fontSize: '84px' });
  t.after(() => delete globalThis.getComputedStyle);
  const title = { clientWidth: 740, scrollWidth: 1968, style: {} };
  fitName(title);
  assert.equal(title.style.fontSize, '31.5px');
  title.scrollWidth = 740;
  fitName(title);
  assert.equal(title.style.fontSize, '');
});

import assert from 'node:assert/strict';
// eslint-disable-next-line test/no-import-node-test -- Uses the built-in Node runner.
import { it } from 'node:test';
import { createTournamentSync, isTournamentEvent, tournamentImageUrl } from '../../src/services/tournament.service.ts';
import fixtures from './fixtures.json' with { type: 'json' };
import { sendLiveCommand } from './live.mjs';

const { open, partial, revealed, event } = fixtures;
const ready = { ...open, revision: 0, phase: 'ready' };
const closed = { ...open, revision: 2, phase: 'closed' };

function hint(action, revision) {
  return {
    action,
    revision,
    round: 1,
    year: open.year,
    sentAt: Date.now(),
  };
}

function scenario(...states) {
  const updates = [];
  const sync = createTournamentSync('unused', value => updates.push(value), async () => {
    const next = states.shift();
    if (next === undefined) {
      throw new Error('offline');
    }
    return next;
  });
  return {
    sync,
    updates,
    actions: () => updates.flatMap(u => u.transition
      ? [u.transition.action]
      : []),
  };
}

it('mid-round startup, visibility and reconnect are silent, adjacent transitions fire once', async () => {
  const { sync, updates, actions } = scenario(ready, open, open, closed, closed);
  await sync.resync();
  await sync.notify(hint('open', 1));
  await sync.notify(hint('open', 1));
  await sync.resync();
  await sync.notify(hint('close', 2));
  await sync.notify(hint('open', 1));
  await sync.resync();
  assert.deepEqual(actions(), ['open', 'close']);
  assert.equal(updates.length, 5);
  assert.deepEqual(updates.at(-1).snapshot, closed);
});

it('unchanged reads keep object identity and a new edition starts silently', async () => {
  const next = { ...ready, year: open.year + 1 };
  const { sync, updates, actions } = scenario(open, structuredClone(open), next);
  await sync.resync();
  await sync.poll();
  assert.equal(updates[0].snapshot, updates[1].snapshot);
  await sync.notify({
    ...hint('publish', 0),
    year: next.year,
  });
  await sync.notify(hint('close', 2));
  assert.equal(updates.length, 3);
  assert.deepEqual(updates.at(-1).snapshot, next);
  assert.deepEqual(actions(), []);
});

it('missing close, interrupted tie and off-stream bulk reveal reconcile without cues', async () => {
  const { sync, updates, actions } = scenario(open, partial, revealed);
  await sync.resync();
  await sync.notify({
    ...hint('reveal', 3),
    matchId: event.matchId,
  });
  assert.deepEqual(updates.at(-1).snapshot, partial);
  sync.invalidate();
  await sync.resync();
  await sync.notify(hint('reveal-all', 4));
  assert.deepEqual(updates.at(-1).snapshot, revealed);
  assert.deepEqual(actions(), []);
});

it('a live coin requires a new, fresh and confirmed decision for the same match', async () => {
  const { sync, actions } = scenario(partial, revealed);
  await sync.resync();
  await sync.notify({
    ...event,
    sentAt: Date.now(),
  });
  await sync.notify({
    ...event,
    sentAt: Date.now(),
  });
  assert.deepEqual(actions(), ['coin']);
  for (const bad of [
    { ...event, sentAt: 1 },
    {
      ...event,
      matchId: open.matches[0].first.entryId,
      sentAt: Date.now(),
    },
  ]) {
    const silent = scenario(partial, revealed);
    await silent.sync.resync();
    await silent.sync.notify(bad);
    assert.deepEqual(silent.actions(), []);
  }
});

it('poll recovers a lost last event and network failure suppresses stale claims', async () => {
  const { sync, updates, actions } = scenario(open, closed, undefined, partial, open, revealed);
  await sync.resync();
  await sync.poll();
  assert.deepEqual(updates.at(-1).snapshot, closed);
  await sync.poll();
  assert.deepEqual(updates.at(-1), { snapshot: null, available: false });
  await sync.notify({
    ...hint('reveal', 3),
    matchId: event.matchId,
  });
  await sync.poll();
  assert.equal(updates.at(-1).available, false);
  await sync.poll();
  assert.deepEqual(updates.at(-1).snapshot, revealed);
  assert.deepEqual(actions(), []);
});

it('a bot disconnect lets startup and periodic snapshot reads finish silently', async () => {
  const startup = Promise.withResolvers();
  const poll = Promise.withResolvers();
  const { sync, updates, actions } = scenario(startup.promise, poll.promise);
  const initial = sync.resync();
  sync.disconnect();
  startup.resolve(open);
  await initial;
  assert.equal(updates.at(-1)?.snapshot, open);
  const recovery = sync.poll();
  sync.disconnect();
  assert.equal(updates.at(-1).available, true);
  poll.resolve(closed);
  await recovery;
  assert.equal(updates.at(-1).snapshot, closed);
  assert.deepEqual(actions(), []);
});

it('a disconnect during close hides stale voting until the same read completes silently', async () => {
  const late = Promise.withResolvers();
  const { sync, updates, actions } = scenario(open, late.promise, closed);
  await sync.resync();
  const close = sync.notify(hint('close', 2));
  sync.disconnect();
  assert.deepEqual(updates.at(-1), { snapshot: null, available: false });
  late.resolve(closed);
  await close;
  assert.equal(updates.at(-1).snapshot, closed);
  assert.equal(updates.at(-1).available, true);
  await sync.resync();
  assert.deepEqual(actions(), []);
});

it('superseding a read or unmounting still cancels it', async () => {
  const slow = Promise.withResolvers();
  const late = Promise.withResolvers();
  const { sync, updates, actions } = scenario(ready, slow.promise, open, late.promise);
  await sync.resync();
  const poll = sync.poll();
  await sync.notify(hint('open', 1));
  slow.resolve(ready);
  await poll;
  const close = sync.notify(hint('close', 2));
  sync.invalidate();
  late.resolve(closed);
  await close;
  assert.deepEqual(updates.at(-1).snapshot, open);
  assert.deepEqual(actions(), ['open']);
});

it('reject malformed events and keep publication out of the reader', async () => {
  for (const bad of [
    null,
    {},
    { ...event, turnout: 5 },
    { ...event, matchId: null },
    { ...event, action: 'replay' },
  ]) {
    assert.equal(isTournamentEvent(bad), false);
  }
  assert.equal(tournamentImageUrl('/api/', 2026, 'id'), '/api/v1/tournaments/2026/images/id');
  const config = {
    base: 'https://unused.invalid',
    token: '0'.repeat(64),
  };
  await assert.rejects(sendLiveCommand({ ...event, action: 'reveal-all' }, config), /pinned/);
  await assert.rejects(sendLiveCommand({ ...event, matchId: '../other' }, config), /pinned/);
  await assert.rejects(sendLiveCommand(event, { ...config, base: 'http://remote.invalid' }), /HTTPS/);
});

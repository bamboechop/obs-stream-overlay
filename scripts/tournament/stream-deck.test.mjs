import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { EventEmitter, once } from 'node:events';
// eslint-disable-next-line test/no-import-node-test -- Uses the built-in Node runner.
import { it } from 'node:test';
import { createControlReceiver } from '../../src/services/tournament-controls.ts';
import { createVotingReminders } from '../../src/services/voting-reminder.service.ts';
import fixtures from './fixtures.json' with { type: 'json' };
import { createBridge } from './stream-deck/bridge.mjs';
import inventory from './stream-deck/buttons.json' with { type: 'json' };
import { commands, createControls } from './stream-deck/controls.mjs';
import { requestSettings } from './stream-deck/pair.mjs';

it('fits every button and icon on the three 5×3 pages, reserving Back and separating publication', () => {
  const keys = inventory.buttons.map(item => item.id);
  const icons = inventory.buttons.flatMap(item => Object.values(item.states)).filter(Boolean);
  assert.equal(new Set(icons).size, 36);
  assert.equal(new Set(keys).size, 33);
  for (const page of Object.values(inventory.layout)) {
    assert.equal(page.length, 3);
    assert.ok(page.every(row => row.length === 5));
    assert.equal(page[0][0], 'back');
  }
  assert.deepEqual(new Set(Object.values(inventory.layout).flat(2).filter(Boolean)), new Set(keys));
  assert.deepEqual(inventory.layout.turnier[2].slice(3), ['reveal', 'coin']);
  assert.equal(commands.length, 26);
  assert.throws(() => requestSettings('x', 'advance'));
});

it('authenticates each loopback POST independently and acknowledges only accepted input', async (t) => {
  const key = 'a'.repeat(64);
  const calls = [];
  const server = createBridge(key, (id) => {
    calls.push(id);
    return id === 'intro'
      ? 'accepted'
      : 'ignored';
  });
  t.after(() => server.close());
  await once(server.listen(0, '127.0.0.1'), 'listening');
  const settings = requestSettings(key, 'intro');
  const url = new URL(settings.request_url);
  url.port = server.address().port;
  const headers = { 'Origin': 'null', 'X-Deck-Key': settings.request_headers.split(': ')[1] };
  const options = { method: settings.request_method, headers };
  const response = await fetch(url, {
    method: 'OPTIONS',
    headers: { Origin: 'null' },
  });
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-origin'), 'null');
  for (const request of [
    { method: 'GET', headers },
    { method: 'POST' },
    {
      ...options,
      headers: { ...headers, Origin: 'https://other.invalid' },
    },
    { ...options, body: 'other-target' },
  ]) {
    assert.equal((await fetch(url, request)).status, 403);
  }
  assert.equal((await fetch(new URL('/reveal', url), options)).status, 403);
  assert.equal((await fetch(new URL('/advance', url), options)).status, 403);
  assert.deepEqual(calls, []);
  assert.equal((await fetch(url, options)).status, 200);
  const replay = requestSettings(key, 'replay');
  headers['X-Deck-Key'] = replay.request_headers.split(': ')[1];
  assert.equal((await fetch(new URL('/replay', url), options)).status, 409);
  assert.deepEqual(calls, ['intro', 'replay']);
});

it('drops duplicate and stale one-shots, reports busy or hidden reminders and preserves the legacy trigger', (t) => {
  const cues = [];
  const timers = createVotingReminders((frame, audible) => {
    if (audible) {
      cues.push(frame.kind);
    }
  });
  timers.update(fixtures.open);
  t.after(() => timers.update(null));
  const receive = createControlReceiver('Toasty Voting Reminder', undefined, timers.remind);
  const event = {
    action: 'tournament.remind',
    requestId: randomUUID(),
    sentAt: Date.now(),
  };
  assert.equal(receive(event, false, false).accepted, false);
  assert.equal(receive(event, true, true), undefined);
  assert.equal(receive({
    ...event,
    sentAt: Date.now() - 3000,
    requestId: randomUUID(),
  }, true, true), undefined);
  assert.equal(receive({
    ...event,
    requestId: randomUUID(),
  }, true, true).accepted, true);
  assert.equal(receive({
    ...event,
    requestId: randomUUID(),
  }, true, true).accepted, false);
  assert.deepEqual(cues, ['reminder']);
  timers.update(null);
  timers.update(fixtures.open);
  receive({ action: event.action }, true, true);
  assert.deepEqual(cues, ['reminder', 'reminder']);
});

function setup(t, publish, timeout) {
  const obs = new EventEmitter();
  const held = {
    year: 2026,
    round: 1,
    matchId: fixtures.event.matchId,
    holdId: randomUUID(),
    decision: 'hidden',
  };
  const requests = [];
  const respond = (request, values = {}) => {
    requests.push(request.command);
    obs.emit('CustomEvent', {
      action: 'tournament.receipt',
      source: 'Turnier',
      requestId: request.requestId,
      accepted: true,
      held: { ...held },
      ...values,
    });
  };
  obs.call = async (_, { eventData }) => respond(eventData);
  const deck = createControls(obs, publish, timeout);
  t.after(deck.close);
  return {
    obs,
    held,
    respond,
    requests,
    ...deck,
  };
}

it('does not trust a transport acknowledgement, mismatched receipt, expired hold or disconnected OBS', async (t) => {
  const { obs, press, close, held, respond } = setup(t, assert.fail, 25);
  await press('intro');
  held.matchId = randomUUID();
  assert.equal(await press('reveal'), 'select-match');
  await press('matchup');
  held.holdId = randomUUID();
  assert.equal(await press('reveal'), 'select-match');
  await press('intro');
  let old;
  obs.call = async (_, { eventData }) => {
    old = eventData;
    respond(eventData, { source: 'Toasty Voting Reminder' });
    respond(eventData, {
      requestId: randomUUID(),
    });
  };
  assert.equal(await press('reveal'), 'select-match');
  respond(old);
  assert.equal(await press('reveal'), 'select-match');
  assert.equal(await press('matchup'), 'no-receipt');
  const waiting = press('intro');
  close();
  assert.equal(await waiting, 'no-receipt');
  respond(old);
  assert.equal(await press('reveal'), 'unavailable');
});

it('pins before async work, serializes simultaneous keys and consumes rejected and unknown requests', async (t) => {
  for (const status of ['rejected', 'unknown']) {
    const writes = [];
    const { press, held, requests } = setup(t, async (target) => {
      writes.push(target);
      assert.ok(Object.isFrozen(target));
      return { status };
    });
    assert.equal(await press('matchup'), 'accepted');
    const pending = press('reveal');
    const competitors = ['next', 'coin', 'reveal'].map(press);
    held.matchId = randomUUID();
    assert.deepEqual(await Promise.all(competitors), Array.from({ length: 3 }).fill('unavailable'));
    assert.equal(await pending, status);
    assert.deepEqual(requests, ['matchup', 'inspect', 'refresh']);
    assert.equal(await press('reveal'), 'select-match');
    assert.equal(await press('coin'), 'select-match');
    assert.deepEqual(writes, [
      {
        year: 2026,
        round: 1,
        matchId: fixtures.event.matchId,
        action: 'reveal',
      },
    ]);
  }
});

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
// eslint-disable-next-line test/no-import-node-test -- Uses the built-in Node runner.
import { it } from 'node:test';
import { createControlReceiver } from '../../src/services/tournament-controls.ts';
import { createVotingReminders } from '../../src/services/voting-reminder.service.ts';
import fixtures from './fixtures.json' with { type: 'json' };
import { fixtureObs, fixtureOwner } from './stream-deck-fixture.mjs';
import { createBridge } from './stream-deck/bridge.mjs';
import inventory from './stream-deck/buttons.json' with { type: 'json' };
import { commands, createControls, indicators, paceKeys } from './stream-deck/controls.mjs';
import { requestSettings } from './stream-deck/pair.mjs';

it('fits two 5×3 pages and reserves the empty slot and selected pacing states', () => {
  const keys = inventory.buttons.map(item => item.id);
  const icons = inventory.buttons.flatMap(item => Object.values(item.states)).filter(Boolean);
  assert.equal(new Set(icons).size, 34);
  assert.equal(new Set(keys).size, 28);
  assert.deepEqual(Object.keys(inventory.layout), ['turnier', 'views']);
  assert.equal(inventory.layout.views[1][4], null);
  assert.deepEqual(paceKeys, ['quick', 'normal', 'dramatic']);
  for (const page of Object.values(inventory.layout)) {
    assert.equal(page.length, 3);
    assert.ok(page.every(row => row.length === 5));
    assert.equal(page[0][0], 'back');
  }
  assert.deepEqual(new Set(Object.values(inventory.layout).flat(2).filter(Boolean)), new Set(keys));
  assert.deepEqual(inventory.layout.turnier[2].slice(3), ['reveal', 'coin']);
  assert.equal(commands.length, 23);
  assert.equal(commands.some(id => id.startsWith('pan')), false);
  assert.equal(commands.includes('reminders'), true);
  assert.throws(() => requestSettings('x', 'advance'));
});

it('ships the complete 144px PNG inventory and maps indicator states to the right artwork', () => {
  const files = inventory.buttons.flatMap(item => Object.values(item.states)).filter(Boolean);
  const images = new Map();
  for (const file of files) {
    const png = readFileSync(new URL(`./stream-deck/icons/${file}`, import.meta.url));
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', file);
    assert.equal(png.readUInt32BE(16), 144, file);
    assert.equal(png.readUInt32BE(20), 144, file);
    images.set(file, `data:image/png;base64,${png.toString('base64')}`);
  }
  assert.equal(new Set(images.values()).size, 34);
  for (const command of commands) {
    const settings = requestSettings('x', command);
    if (indicators.includes(command)) {
      assert.equal(settings.poll_status, true);
      assert.equal(settings.poll_status_frequency, 1);
      assert.equal(settings.poll_status_parse, false);
      const auto = command === 'reminders';
      assert.equal(settings.image_matched, images.get(`${command}-${auto ? 'on' : 'active'}.png`));
      assert.equal(settings.image_unmatched, images.get(`${command}-${auto ? 'off' : 'inactive'}.png`));
    } else {
      assert.equal(settings.poll_status_url, undefined);
      assert.equal(settings.response_parse, undefined);
    }
  }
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
  const receive = createControlReceiver('Toasty Voting Reminder', { reminders: timers });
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

it('uses independent, read-only polls for pace and Auto without blocking presses', async (t) => {
  const key = 'b'.repeat(64);
  const obs = fixtureObs();
  const reminders = createVotingReminders(() => {});
  reminders.update(fixtures.open);
  t.after(() => reminders.update(null));
  const reminder = createControlReceiver('Toasty Voting Reminder', { reminders });
  let pace = 'normal';
  const presentation = createControlReceiver('Turnier', {
    pace: () => pace,
    present(command) {
      assert.ok(paceKeys.includes(command));
      pace = command;
      return { accepted: true };
    },
  }, fixtureOwner());
  const actions = [];
  function dispatch(receive, eventData) {
    actions.push(eventData.action);
    const reply = receive(eventData, true, true);
    assert.ok(reply);
    assert.equal(receive(eventData, true, true), undefined);
    obs.emit('CustomEvent', reply);
  }
  obs.on('browser', event => dispatch(presentation, event));
  obs.on('CustomEvent', (event) => {
    if (event.action !== 'tournament.receipt') {
      dispatch(reminder, event);
    }
  });
  const deck = createControls(obs, assert.fail);
  t.after(deck.close);
  const server = createBridge(key, deck.press, deck.selected);
  t.after(() => server.close());
  await once(server.listen(0, '127.0.0.1'), 'listening');
  async function request(command, poll = true, override) {
    const settings = requestSettings(key, command);
    const url = new URL(poll ? settings.poll_status_url : settings.request_url);
    url.port = server.address().port;
    const method = override ?? (poll ? settings.poll_status_method : settings.request_method);
    const response = await fetch(url, {
      method,
      headers: { 'X-Deck-Key': settings.request_headers.split(': ')[1] },
    });
    if (override) {
      assert.equal(response.status, 403);
      return;
    }
    assert.equal(response.status, 200);
    if (indicators.includes(command)) {
      assert.equal(settings.response_parse_field, 'state');
      return (await response.json()).state === settings.response_parse_value;
    }
  }
  await request('reminders', true, 'POST');
  await request('reminders', false, 'GET');
  assert.equal(await request('reminders'), true);
  assert.equal(await request('quick'), false);
  assert.equal(await request('normal'), true);
  assert.deepEqual(actions, Array.from({ length: 3 }).fill('tournament.status'));
  assert.equal(await request('reminders', false), false);
  assert.equal(await request('reminders'), false);
  await request('remind', false);
  assert.equal(reminders.automatic, false);
  assert.equal(await request('dramatic', false), true);
  assert.deepEqual(await Promise.all(paceKeys.map(deck.selected)), [false, false, true]);
  pace = 'quick';
  assert.deepEqual(await Promise.all(paceKeys.map(deck.selected)), [true, false, false]);
  assert.equal(await request('reminders', false), true);
});

function setup(t, publish, timeout) {
  const obs = fixtureObs();
  const owner = fixtureOwner();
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
      ...owner,
      requestId: request.requestId,
      accepted: true,
      held: { ...held },
      ...values,
    });
  };
  obs.on('browser', respond);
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

it('keeps a pending pace poll separate from a hold and its publication check', async (t) => {
  const writes = [];
  const { obs, press, selected, respond, close } = setup(t, async (target) => {
    writes.push(target.action);
    return { status: 'published' };
  });
  assert.equal(await press('intro'), 'accepted');
  const pending = [];
  obs.off('browser', respond);
  obs.on('browser', event => event.command === 'confirm'
    ? respond(event)
    : pending.push(event));
  const readings = Promise.all(paceKeys.map(selected));
  const reveal = press('reveal');
  assert.deepEqual(pending.map(event => event.command), ['pace', 'inspect']);
  respond(pending[0], { pace: 'normal' });
  assert.deepEqual(await readings, [false, true, false]);
  assert.deepEqual(writes, []);
  respond(pending[1]);
  assert.equal(await reveal, 'published');
  assert.deepEqual(writes, ['reveal']);
  const disconnected = selected('normal');
  close();
  assert.equal(await disconnected, undefined);
});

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
  obs.off('browser', respond);
  obs.on('browser', (eventData) => {
    old = eventData;
    respond(eventData, { source: 'Toasty Voting Reminder' });
    respond(eventData, {
      requestId: randomUUID(),
    });
  });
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

for (const action of ['reveal', 'coin']) {
  it(`refuses ${action} on changed, inactive or ambiguous OBS inputs even if only one answers`, async (t) => {
    for (const change of [
      obs => obs.inputs.push({ inputName: 'Copy', inputUuid: 'input-3', url: 'https://overlay.test/tournament/?second' }),
      obs => obs.inputs.splice(0, 1),
      obs => obs.inputs[0].inputUuid = 'replacement',
      obs => obs.inputs[0].inputName = 'Preview',
      obs => obs.inputs[0].url = 'https://different.test/tournament',
      obs => obs.scene = 'Stream',
      obs => obs.active = false,
      obs => obs.live = false,
    ]) {
      const { obs, press, held } = setup(t, assert.fail);
      if (action === 'coin') {
        held.decision = 'pending-coin';
      }
      assert.equal(await press('intro'), 'accepted');
      change(obs);
      assert.equal(await press(action), 'select-match');
      assert.equal(await press(action), 'select-match');
    }
  });
}

it('aborts on navigation during OBS verification before calling the writer', async (t) => {
  const { press, held } = setup(t, assert.fail);
  assert.equal(await press('matchup'), 'accepted');
  const pending = press('reveal');
  held.matchId = randomUUID();
  assert.equal(await pending, 'select-match');
});

it('pins before async work, serializes simultaneous keys and consumes rejected and unknown requests', async (t) => {
  for (const status of ['rejected', 'unknown']) {
    const writes = [];
    const { press, requests } = setup(t, async (target) => {
      writes.push(target);
      assert.ok(Object.isFrozen(target));
      return { status };
    });
    assert.equal(await press('matchup'), 'accepted');
    const pending = press('reveal');
    const competitors = ['next', 'coin', 'reveal'].map(press);
    assert.deepEqual(await Promise.all(competitors), Array.from({ length: 3 }).fill('unavailable'));
    assert.equal(await pending, status);
    assert.deepEqual(requests, [
      'matchup',
      'inspect',
      'confirm',
      'refresh',
    ]);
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

import assert from 'node:assert/strict';
// eslint-disable-next-line test/no-import-node-test -- Uses the built-in Node runner.
import { after, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createRenderer, h, nextTick, ref, shallowRef } from 'vue';
import { useNavigation } from '../../src/components/tournament/navigation.ts';
import { createControlReceiver } from '../../src/services/tournament-controls.ts';
import fixtures from './fixtures.json' with { type: 'json' };
import { fixtureObs, fixtureOwner } from './stream-deck-fixture.mjs';
import { createControls } from './stream-deck/controls.mjs';

after(() => {
  delete globalThis.window;
  delete globalThis.requestAnimationFrame;
  delete globalThis.cancelAnimationFrame;
});

// Mount the real controller. Stub the OBS stream status, event bus and sound
// device so a test can never connect to a broadcaster or play through speakers.
async function mountPresentation(t, initial) {
  const mock = '\0tournament-io';
  const vite = await createServer({
    root: fileURLToPath(new URL('../../', import.meta.url)),
    configFile: false,
    envDir: false,
    plugins: [
      {
        name: 'stub-tournament-io',
        enforce: 'pre',
        resolveId(id) {
          if (id === './sound' || id.startsWith('@/composables/')) {
            return mock;
          }
        },
        load(id) {
          if (id === mock) {
            return `
            import { ref } from 'vue';
            export const live = ref(true), plays = [], active = new Set(), events = {};
            export const useTournamentObs = (_, controls) => {
              events.controls = controls;
              return live;
            };
            export const useEventStreamComposable = () => ({
              on(name, cb) { events[name] = cb; return () => delete events[name] }
            });
            export const createSoundtrack = () => ({
              resume() {}, close() {},
              play(cue) { plays.push(cue); active.add(cue) },
              stop() { active.clear() }
            });
          `;
          }
        },
      },
    ],
    server: {
      middlewareMode: true,
      ws: false,
      hmr: false,
      watch: null,
    },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { usePresentation, useSceneReady } = await vite.ssrLoadModule('/src/components/tournament/presentation.ts');
  const { live, plays, active, events } = await vite.ssrLoadModule(mock);
  const snapshot = shallowRef(initial);
  let nav;
  let ready;
  const shown = ref(true);
  const sourceActive = ref(true);
  let deliver;
  let controller;
  const tournament = {
    snapshot,
    updates: ref(0),
    resync: async () => {
      tournament.updates.value++;
    },
    onTransition(callback) {
      deliver = callback;
      return () => {};
    },
  };
  if (!globalThis.window) {
    globalThis.window = new EventTarget();
    globalThis.requestAnimationFrame = () => 1;
    globalThis.cancelAnimationFrame = () => {};
  }
  const app = createRenderer({
    insert() {},
    remove() {},
    createElement: () => ({}),
  }).createApp({
    setup() {
      ready = useSceneReady(tournament, shown, sourceActive);
      nav = useNavigation(snapshot, ready);
      controller = usePresentation(tournament, nav, ready, sourceActive);
      return () => h('div');
    },
  });
  t.after(() => app.unmount());
  app.mount({});
  const press = key => controller.key({
    key,
    preventDefault() {},
  });
  events['eventstream.open']();
  return {
    press,
    ready,
    tournament,
    controller,
    nav,
    snapshot,
    deliver,
    shown,
    sourceActive,
    live,
    plays,
    active,
    events,
  };
}

it('runs an AFE-free final through Deck receipts, live transitions and an offline bulk replay', async (t) => {
  const { open, partial, revealed, event } = fixtures;
  const { events, nav, snapshot, deliver, controller, plays, shown, live, press: key } = await mountPresentation(t, {
    ...open,
    revision: 2,
    phase: 'closed',
  });
  const receive = createControlReceiver('Turnier', events.controls, fixtureOwner());
  const writes = [];
  const obs = fixtureObs();
  obs.on('browser', event => obs.emit('CustomEvent', receive(event, shown.value, live.value)));
  const deck = createControls(obs, async (target) => {
    writes.push(target);
    return {
      status: 'published',
      snapshot: target.action === 'coin'
        ? revealed
        : partial,
    };
  });
  t.after(deck.close);
  const press = deck.press;
  assert.equal(await deck.selected('normal'), true);
  key('1');
  assert.equal(await deck.selected('quick'), true);
  assert.equal(await press('reveal'), 'select-match');
  for (const input of [
    'final',
    'quick',
    'normal',
    'dramatic',
    'intro',
    'recap',
  ]) {
    assert.equal(await press(input), 'accepted');
  }
  assert.equal(controller.recap.value, true);
  assert.equal(await deck.selected('dramatic'), true);
  assert.equal(await press('matchup'), 'accepted');
  assert.equal(controller.recap.value, false);
  assert.equal(await press('coin'), 'not-tied');
  assert.equal(await press('replay'), 'ignored');
  assert.equal(await press('matchup'), 'accepted');
  assert.equal(await deck.selected('dramatic'), true);
  assert.equal(await press('reveal'), 'published');
  assert.equal(await press('reveal'), 'already-published');
  assert.deepEqual(plays, ['opening']); // No second delivery path via the HTTP acknowledgement.
  snapshot.value = partial;
  deliver({ ...event, action: 'reveal', revision: 3 }, partial);
  await nextTick();
  assert.equal(await press('quick'), 'ignored');
  assert.equal(await deck.selected('dramatic'), true);
  assert.equal(await press('reveal'), 'already-published');
  assert.equal(await press('coin'), 'published');
  snapshot.value = revealed;
  deliver(event, revealed);
  await nextTick();
  assert.deepEqual(plays, ['opening', 'coin', 'result']);
  assert.equal(await press('coin'), 'select-match');
  assert.equal(nav.selected.value.id, event.matchId);
  assert.deepEqual(writes, ['reveal', 'coin'].map(action => ({
    action,
    year: open.year,
    round: 1,
    matchId: event.matchId,
  })));
  live.value = false;
  snapshot.value = { ...revealed, revision: 5 };
  await nextTick();
  live.value = true;
  assert.equal(await press('matchup'), 'accepted');
  assert.equal(await press('reveal'), 'already-published');
  assert.equal(await press('coin'), 'already-published');
  assert.equal(await press('intro'), 'accepted');
  assert.equal(await press('replay'), 'accepted');
  assert.equal(await press('replay'), 'ignored');
  assert.deepEqual(plays.slice(3), ['opening', 'coin', 'result']);
  assert.equal(writes.length, 2);
});

for (const action of ['reveal', 'coin']) {
  it(`only permits ${action} for the unique OBS receiver, even when a preview selects another match`, async (t) => {
    const first = { ...fixtures.open.matches[0], side: 'left' };
    const second = {
      ...first,
      side: 'right',
      id: crypto.randomUUID(),
      position: 1,
    };
    const state = {
      ...fixtures.open,
      phase: action === 'coin'
        ? 'partial'
        : 'closed',
      matches: [first, second],
      results: action === 'coin'
        ? [first, second].map(match => ({ ...fixtures.partial.results[0], matchId: match.id }))
        : [],
    };
    const preview = await mountPresentation(t, state);
    const program = await mountPresentation(t, state);
    preview.press('Enter');
    program.press('ArrowRight');
    assert.equal(preview.nav.selected.value.id, first.id);
    assert.equal(program.nav.selected.value.id, second.id);

    // Unknown source activity still allows a preview to render. Entering
    // Program later cannot retroactively arm an earlier introduction.
    program.sourceActive.value = undefined;
    assert.equal(program.events.controls.present('intro').held, undefined);
    program.sourceActive.value = true;
    assert.equal(program.events.controls.present('inspect').held, undefined);

    const obs = fixtureObs();
    const writes = [];
    const deck = createControls(obs, async (target) => {
      writes.push(target);
      return { status: 'published' };
    }, 100);
    t.after(deck.close);
    const local = createControlReceiver('Turnier', preview.events.controls);
    const connect = () => createControlReceiver('Turnier', program.events.controls, fixtureOwner());
    let receive = connect();
    const competitor = createControlReceiver('Turnier', preview.events.controls, fixtureOwner());
    let other;
    let firstReply;
    function deliver(reply) {
      if (reply) {
        obs.emit('CustomEvent', reply);
      }
    }
    obs.on('browser', (event) => {
      // Even if forwarded to an ordinary preview, there is no receiver identity.
      assert.equal(local(event, true, true), undefined);
      if (other === 'early') {
        deliver(competitor(event, true, true));
      }
      deliver(receive(event, true, true));
      if (other === 'late' || (other === 'confirm' && event.command === 'confirm')) {
        deliver(competitor(event, true, true));
      }
      if (event.command === 'intro') {
        firstReply = event;
      }
    });

    for (other of ['early', 'late']) {
      assert.equal(await deck.press('intro'), 'no-receipt');
      assert.equal(await deck.press(action), 'select-match');
    }
    other = undefined;
    assert.equal(await deck.press('intro'), 'accepted');
    deliver(competitor(firstReply, true, true));
    assert.equal(await deck.press(action), 'select-match');
    for (const timing of ['late', 'confirm']) {
      assert.equal(await deck.press('intro'), 'accepted');
      other = timing;
      assert.equal(await deck.press(action), 'select-match');
      other = undefined;
    }

    for (const interrupt of [
      () => program.press('ArrowLeft'),
      () => {
        program.sourceActive.value = false;
        program.sourceActive.value = true;
      },
      () => {
        program.events['eventstream.disconnected']();
        program.events['eventstream.open']();
      },
      () => {
        // Same displayed matchup and hold, different OBS connection.
        receive = connect();
      },
    ]) {
      assert.equal(await deck.press('matchup'), 'accepted');
      interrupt();
      assert.equal(await deck.press(action), 'select-match');
      if (program.nav.selected.value.id === first.id) {
        program.press('ArrowRight');
      }
    }
    assert.deepEqual(writes, []);
    assert.equal(await deck.press('matchup'), 'accepted');
    assert.equal(await deck.press(action), 'published');
    assert.deepEqual(writes, [
      {
        year: state.year,
        round: 1,
        matchId: second.id,
        action,
      },
    ]);
  });
}

it('keeps stepped contests silent and unarmed until explicit Deck selection', async (t) => {
  const { open, partial, revealed, event } = fixtures;
  const first = { ...open.matches[0], side: 'left' };
  const second = {
    ...first,
    id: crypto.randomUUID(),
    side: 'right',
    position: 1,
  };
  const state = {
    ...open,
    matches: [first, second],
    phase: 'closed',
    revision: 2,
  };
  const { events, controller, nav, snapshot, deliver, plays, press } = await mountPresentation(t, state);
  const send = events.controls.present;
  assert.equal(send('matchup').held.matchId, first.id);
  assert.equal(send('next').accepted, true);
  assert.equal(nav.view.value, 'title');
  assert.equal(send('inspect').held, undefined);
  assert.equal(send('replay').accepted, false);
  assert.equal(send('intro').held.matchId, second.id);
  assert.equal(send('intro').held.matchId, second.id);
  assert.equal(controller.anonymous.value, true);
  press('ArrowLeft');
  assert.equal(nav.view.value, 'title');
  assert.equal(send('confirm').held, undefined);

  // Other organizers can publish the selected result while its title is up.
  snapshot.value = { ...partial, matches: state.matches };
  deliver({ ...event, action: 'reveal', revision: 3 }, snapshot.value);
  await nextTick();
  assert.equal(nav.view.value, 'title');
  assert.equal(send('inspect').accepted, false);
  assert.equal(controller.frame.value, undefined);
  snapshot.value = { ...revealed, matches: state.matches };
  deliver(event, snapshot.value);
  await nextTick();
  assert.equal(nav.view.value, 'title');
  assert.equal(controller.frame.value, undefined);
  assert.deepEqual(plays, ['opening']);
  press('Enter');
  assert.equal(nav.view.value, 'match');
  assert.equal(send('inspect').accepted, false);
  assert.equal(send('matchup').held.decision, 'coin');
  assert.equal(controller.frame.value, undefined);
  assert.deepEqual(plays, ['opening']);
  send('next');
  send('previous');
  assert.equal(nav.view.value, 'title');
  assert.equal(send('replay').accepted, true);
  assert.equal(controller.frame.value.progress, 0);
  assert.equal(controller.frame.value.won, false);
  assert.equal(send('inspect').accepted, false);
  assert.deepEqual(plays, ['opening', 'coin', 'result']);
});

it('invalidates live holds on navigation, hidden sources, outages and reconnects', async (t) => {
  const state = { ...fixtures.open, phase: 'closed', revision: 2 };
  const { events, press, shown, live, snapshot } = await mountPresentation(t, state);
  const send = events.controls.present;
  for (const interrupt of [
    () => {
      press('t');
      press('Enter');
    },
    () => {
      shown.value = false;
      shown.value = true;
    },
    () => {
      live.value = false;
      live.value = true;
    },
    () => {
      snapshot.value = null;
      snapshot.value = state;
    },
    () => {
      events['eventstream.disconnected']();
      events['eventstream.open']();
    },
  ]) {
    assert.ok(send('matchup').held);
    assert.ok(send('inspect').held);
    interrupt();
    assert.equal(send('inspect').accepted, false);
  }
  for (const command of [
    'reveal',
    'coin',
    'advance',
    'open',
    'close',
    'crown',
  ]) {
    assert.equal(send(command).accepted, false);
  }
});

it('pins live cues and replay to a held match and drops cancelled or silently recovered shows', async (t) => {
  const { partial, revealed, event } = fixtures;
  const { press, controller, nav, snapshot, deliver, shown, live, plays, active, events } = await mountPresentation(t, partial);
  press('Enter');
  press('p');
  assert.deepEqual(plays, []); // An unresolved tie has no saved toss.
  snapshot.value = revealed;
  deliver(event, revealed);
  await nextTick();
  assert.deepEqual(plays, ['coin', 'result']);
  assert.equal(controller.frame.value.won, false);
  press('p');
  assert.equal(plays.length, 2);
  shown.value = false;
  assert.equal(active.size, 0);
  assert.equal(controller.frame.value, undefined);
  shown.value = true;
  press('o');
  press('o');
  assert.equal(controller.anonymous.value, true);
  press('p');
  press('p');
  assert.equal(controller.anonymous.value, false);
  assert.deepEqual(plays.slice(2), ['opening', 'coin', 'result']);
  assert.equal(snapshot.value, revealed);
  assert.equal(nav.selected.value.id, event.matchId);
  events['eventstream.disconnected']();
  events['eventstream.open']();
  assert.equal(active.size, 0);
  press('p');
  assert.equal(active.size, 2);
  press('Escape');
  assert.equal(active.size, 0);
  press('Enter');
  live.value = false;
  deliver(event, revealed);
  live.value = true;
  assert.equal(active.size, 0);
  press('p');
  snapshot.value = { ...revealed, revision: 7 };
  await nextTick();
  assert.equal(controller.frame.value, undefined);
  assert.equal(active.size, 0);
});

it('Duell exposes a silently recovered result without replaying it or skipping the final recap exit', async (t) => {
  const { events, controller, snapshot, plays, shown } = await mountPresentation(t, {
    ...fixtures.open,
    phase: 'closed',
    revision: 2,
  });
  const send = events.controls.present;
  assert.ok(send('intro').held);
  events['eventstream.disconnected']();
  snapshot.value = null;
  await nextTick();
  snapshot.value = fixtures.partial;
  events['eventstream.open']();
  await nextTick();
  assert.equal(controller.anonymous.value, true);
  assert.equal(send('matchup').held.decision, 'pending-coin');
  assert.equal(controller.anonymous.value, false);
  assert.equal(controller.opening.value, false);
  assert.equal(controller.frame.value, undefined);
  assert.deepEqual(plays, ['opening']);

  snapshot.value = fixtures.revealed;
  await nextTick();
  assert.equal(send('recap').accepted, true);
  shown.value = false;
  shown.value = true;
  assert.equal(send('matchup').accepted, true);
  assert.equal(controller.recap.value, false);
  assert.equal(controller.anonymous.value, true);
  assert.equal(send('matchup').held.decision, 'coin');
  assert.equal(controller.anonymous.value, false);
  assert.equal(controller.frame.value, undefined);
  assert.deepEqual(plays, ['opening', 'opening']);
});

it('holds an unrevealed Duell anonymously across silent publication until a deliberate action', async (t) => {
  const { open, revealed } = fixtures;
  const { controller, events, shown, snapshot, plays } = await mountPresentation(t, { ...open, phase: 'closed' });
  const send = events.controls.present;
  assert.equal(send('matchup').held.decision, 'hidden');
  shown.value = false;
  snapshot.value = revealed;
  shown.value = true;
  await nextTick();
  assert.equal(controller.anonymous.value, true);
  assert.equal(send('inspect').accepted, false);
  assert.equal(send('intro').held.decision, 'coin');
  assert.equal(send('intro').held.decision, 'coin');
  assert.deepEqual(plays, ['opening']);
  assert.equal(send('matchup').held.decision, 'coin');
  assert.equal(controller.anonymous.value, false);
  assert.equal(controller.frame.value, undefined);
  assert.deepEqual(plays, ['opening']);
});

it('allows a confirmed decision to end a recovered hold', async (t) => {
  const { press, controller, snapshot, deliver, shown, plays } = await mountPresentation(t, fixtures.partial);
  press('o');
  shown.value = false;
  shown.value = true;
  assert.equal(controller.anonymous.value, true);
  snapshot.value = fixtures.revealed;
  deliver(fixtures.event, fixtures.revealed);
  await nextTick();
  assert.equal(controller.anonymous.value, false);
  assert.deepEqual(plays, ['opening', 'coin', 'result']);
});

for (const key of ['o', 'j']) {
  it(`keeps the explicit ${key.toUpperCase()} hold anonymous through interruptions until presenter input`, async (t) => {
    const { revealed } = fixtures;
    const state = {
      ...revealed,
      phase: 'crowned',
      champion: { ...revealed.results[0].eliminated, entryId: revealed.results[0].winnerEntryId, username: 'Keks' },
    };
    const { press, controller, snapshot, shown, live, plays, active, events } = await mountPresentation(t, state);
    function assertHeld() {
      assert.equal(controller.anonymous.value, true);
      assert.equal(controller.opening.value, false);
      assert.equal(controller.recap.value, key === 'j');
      assert.equal(controller.frame.value, undefined);
      assert.equal(active.size, 0);
      assert.deepEqual(plays, ['opening']);
    }

    press(key);
    events['eventstream.disconnected']();
    assertHeld();
    events['eventstream.open']();
    assertHeld();
    shown.value = false;
    live.value = false;
    shown.value = true;
    live.value = true;
    await nextTick();
    assertHeld();

    snapshot.value = null;
    await nextTick();
    snapshot.value = { ...state, revision: state.revision + 1 };
    await nextTick();
    assertHeld();
    if (key === 'j') {
      press('Enter');
      assert.equal(controller.recap.value, false);
      assert.equal(controller.anonymous.value, true);
    }
    press('p');
    assert.equal(controller.anonymous.value, false);
    assert.deepEqual(plays, [
      'opening',
      'coin',
      'result',
      'champion',
    ]);
  });
}

for (const action of ['reveal', 'reveal-all']) {
  for (const interrupted of [false, true]) {
    it(`protects the default tree after hidden ${action} with ${interrupted ? 'interrupted' : 'normal'} delivery`, async (t) => {
      const { open, revealed } = fixtures;
      const closed = { ...open, revision: 2, phase: 'closed' };
      const { nav, events, shown, snapshot, ready, tournament, deliver, plays } = await mountPresentation(t, closed);
      const result = action === 'reveal-all'
        ? revealed.results[0] // A bulk decision can settle 0–0 in one revision.
        : {
            ...revealed.results[0],
            decision: 'votes',
            first: { votes: 1, percentage: 100 },
            second: { votes: 0, percentage: 0 },
          };
      const published = {
        ...revealed,
        revision: 3,
        results: [result],
      };
      assert.equal(nav.view.value, 'tree');
      shown.value = false;
      if (interrupted) {
        events['eventstream.disconnected']();
        // The first indication of publication is the read on scene return.
        tournament.resync = async () => {
          snapshot.value = published;
          tournament.updates.value++;
        };
      } else {
        snapshot.value = published;
        tournament.updates.value++;
        deliver({
          action,
          year: published.year,
          round: published.currentRound,
          revision: published.revision,
          sentAt: Date.now(),
          ...(action === 'reveal'
            ? { matchId: result.matchId }
            : {}),
        }, published);
      }
      assert.equal(ready.value, false);
      shown.value = true;
      assert.equal(ready.value, true);
      assert.equal(nav.view.value, 'title');
      assert.equal(nav.selected.value.id, result.matchId);
      assert.equal(events.controls.present('inspect').accepted, false);
      assert.deepEqual(plays, []);
    });
  }
}

it('waits for a delivered snapshot on scene entry, even across a failed or superseded read', async (t) => {
  const { open } = fixtures;
  const semi = { ...open.matches[0], id: 'semi', side: 'left' };
  const final = { ...open.matches[0], round: 2 };
  const initial = {
    ...open,
    matches: [semi, final],
    phase: 'closed',
  };
  const { controller, events, shown, ready, nav, tournament, plays } = await mountPresentation(t, initial);
  const send = events.controls.present;
  assert.equal(send('intro').held.matchId, semi.id);
  // A resync promise may finish before the request that superseded it.
  tournament.resync = async () => {};
  shown.value = false;
  shown.value = true;
  await nextTick();
  assert.equal(ready.value, false);
  assert.equal(send('inspect').accepted, false);
  assert.equal(send('matchup').accepted, false);
  tournament.snapshot.value = null;
  tournament.updates.value++;
  assert.equal(send('intro').accepted, false);
  tournament.snapshot.value = { ...initial, currentRound: 2, revision: 6 };
  tournament.updates.value++;
  assert.equal(ready.value, true);
  assert.equal(nav.view.value, 'title');
  assert.equal(nav.selected.value.id, final.id);
  assert.equal(controller.anonymous.value, false);
  assert.equal(send('inspect').accepted, false);
  assert.deepEqual(plays, ['opening']);
});

it('resets tree, focus and matchup on an off-scene advance, and recap on a new edition', async (t) => {
  const { open } = fixtures;
  const first = { ...open.matches[0], id: 'left', side: 'left' };
  const second = {
    ...first,
    id: 'right',
    side: 'right',
    position: 1,
  };
  const final = { ...open.matches[0], round: 2 };
  const initial = {
    ...open,
    matches: [first, second, final],
    phase: 'closed',
  };
  for (const command of ['tree', 'focus', 'matchup']) {
    const { nav, events, plays, controller, snapshot, ready, sourceActive } = await mountPresentation(t, initial);
    const send = events.controls.present;
    send('next');
    send(command);
    send('dramatic');
    sourceActive.value = false;
    snapshot.value = { ...initial, currentRound: 2, revision: 7 };
    assert.equal(ready.value, false);
    sourceActive.value = true;
    assert.equal(ready.value, true);
    assert.equal(nav.view.value, 'title');
    assert.equal(nav.selected.value.id, final.id);
    assert.equal(events.controls.pace(), 'dramatic');
    assert.equal(send('inspect').accepted, false);
    assert.deepEqual(plays, []);
    assert.equal(send('recap').accepted, true);
    sourceActive.value = false;
    snapshot.value = { ...initial, year: open.year + 1 };
    sourceActive.value = true;
    assert.equal(controller.recap.value, false);
    assert.equal(nav.view.value, 'title');
    assert.equal(nav.selected.value.id, first.id);
    assert.equal(send('inspect').accepted, false);
    assert.deepEqual(plays, ['opening']);
  }
});

it('keeps the same selection across bulk recovery and respects explicit public views', async (t) => {
  const { revealed, open } = fixtures;
  const { nav, events, controller, shown, snapshot, plays } = await mountPresentation(t, revealed);
  const send = events.controls.present;
  assert.equal(nav.view.value, 'title');
  for (const command of ['tree', 'focus', 'round-current']) {
    assert.equal(send(command).accepted, true);
    shown.value = false;
    shown.value = true;
    assert.equal(nav.view.value, command === 'round-current'
      ? 'round'
      : command);
  }
  assert.equal(send('intro').held.decision, 'coin');
  shown.value = false;
  events['eventstream.disconnected']();
  snapshot.value = { ...revealed, revision: 5 };
  events['eventstream.open']();
  shown.value = true;
  assert.equal(nav.view.value, 'match');
  assert.equal(nav.selected.value.id, open.matches[0].id);
  assert.equal(controller.anonymous.value, true);
  assert.equal(controller.opening.value, false);
  assert.equal(send('inspect').accepted, false);
  assert.deepEqual(plays, ['opening']);
  shown.value = false;
  snapshot.value = {
    ...open,
    revision: 6,
    matches: [
      { ...open.matches[0], id: 'replacement' },
    ],
  };
  shown.value = true;
  assert.equal(nav.view.value, 'title');
  assert.equal(nav.selected.value.id, 'replacement');
  assert.equal(controller.anonymous.value, false);
});

it('ends an anonymous hold on a different match, leaving the view or changing edition', async (t) => {
  const { revealed } = fixtures;
  const first = { ...revealed.matches[0], side: 'left' };
  const second = {
    ...first,
    id: 'other',
    position: 1,
    side: 'right',
  };
  const state = {
    ...revealed,
    matches: [first, second],
  };
  const { press, controller, snapshot, nav, plays } = await mountPresentation(t, state);
  press('o');
  press('ArrowRight');
  assert.equal(nav.selected.value.id, second.id);
  assert.equal(controller.anonymous.value, false);
  press('o');
  press('Escape');
  assert.equal(controller.anonymous.value, false);
  press('Enter');
  // The second contest is still unpublished. Re-entering it silently
  // must leave Intro available again, independent of the previous hold.
  assert.equal(controller.anonymous.value, true);
  assert.equal(controller.opening.value, false);
  press('o');
  assert.deepEqual(plays, ['opening', 'opening', 'opening']);
  snapshot.value = null;
  await nextTick();
  snapshot.value = { ...state, year: state.year + 1 };
  await nextTick();
  assert.equal(controller.anonymous.value, false);
  assert.equal(nav.view.value, 'tree');
});

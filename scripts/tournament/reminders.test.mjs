import assert from 'node:assert/strict';
// eslint-disable-next-line test/no-import-node-test -- Uses the built-in Node runner.
import { it } from 'node:test';
import { fileURLToPath } from 'node:url';
import OBSWebSocket from 'obs-websocket-js';
import { createServer } from 'vite';
import { createRenderer, h, watch } from 'vue';
import { createTournamentSync } from '../../src/services/tournament.service.ts';
import { createVotingReminders } from '../../src/services/voting-reminder.service.ts';
import fixtures from './fixtures.json' with { type: 'json' };

const final = fixtures.open;
const match = final.matches[0];
const open = {
  ...final,
  matches: [
    { ...match, bye: true },
    ...Array.from({ length: 5 }, (_, i) => ({
      ...match,
      id: String(i),
      side: 'left',
      first: { entryId: `a${i}` },
      second: { entryId: `b${i}` },
    })),
    {
      ...match,
      side: 'right',
      first: { entryId: null },
    },
    { ...match, round: 2 },
  ],
};

function setup(t, random = 0) {
  t.mock.timers.enable({
    apis: ['Date', 'setTimeout', 'setInterval'],
    now: 1_000_000,
  });
  const frames = [];
  const sounds = [];
  const reminders = createVotingReminders((frame, cue) => {
    frames.push(frame);
    if (cue) {
      sounds.push(cue);
    }
  }, () => random);
  return {
    reminders,
    tick: ms => t.mock.timers.tick(ms),
    current: () => frames.at(-1),
    slides: () => frames.flatMap(frame => frame?.slide && !frame.leaving
      ? [frame.slide.id]
      : []),
    cues: () => sounds.length,
    sounds,
  };
}

it('only the OBS reminder source answers Auto, status and manual commands alongside a browser preview', async (t) => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const vite = await createServer({
    root,
    configFile: false,
    envDir: false,
    resolve: {
      alias: { '@': `${root}src` },
    },
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { useTournamentObs } = await vite.ssrLoadModule('/src/composables/tournament-obs.composable.ts');
  const sockets = [];
  const replies = [];
  t.mock.method(OBSWebSocket.prototype, 'connect', async function () {
    sockets.push(this);
  });
  t.mock.method(OBSWebSocket.prototype, 'call', async (method, data) => {
    if (method === 'BroadcastCustomEvent') {
      replies.push(data.eventData);
    }
    return { outputActive: true, videoActive: true };
  });
  const renderer = createRenderer({
    insert() {},
    remove() {},
    createElement: () => ({}),
  });
  const cues = [];
  function mount(name, obsstudio) {
    globalThis.window = { obsstudio, clearTimeout };
    window.top = window;
    const reminders = createVotingReminders((_, cue) => {
      if (cue) {
        cues.push(name);
      }
    });
    const app = renderer.createApp({
      setup() {
        const live = useTournamentObs('Toasty Voting Reminder', { reminders });
        watch(live, active => reminders.update(active ? open : null));
        return () => h('div');
      },
    });
    app.mount({});
    t.after(() => app.unmount());
    t.after(() => reminders.update(null));
    return reminders;
  }
  const preview = mount('preview');
  const source = mount('source', {});
  t.after(() => delete globalThis.window);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(sockets.length, 1);
  function send(action, command) {
    const event = {
      action,
      command,
      sentAt: Date.now(),
      requestId: crypto.randomUUID(),
    };
    for (const socket of sockets) {
      socket.emit('CustomEvent', event);
    }
  }
  send('tournament.auto', 'reminders');
  send('tournament.status', 'automatic');
  send('tournament.remind', 'remind');
  assert.equal(preview.automatic, true);
  assert.equal(source.automatic, false);
  assert.deepEqual(replies.map(reply => reply.automatic ?? reply.accepted), [false, false, true]);
  assert.deepEqual(cues, ['source']);
});

it('disables automatic reminders only, preserving manual prompts and announcements', (t) => {
  const { reminders, current, tick, cues } = setup(t);
  reminders.update(open);
  assert.equal(reminders.automatic, true);
  assert.equal(reminders.remind(), true);
  assert.equal(reminders.toggleAutomatic(), false);
  assert.equal(current().kind, 'reminder');
  tick(20_000);
  tick(2_000_000);
  assert.equal(current(), null);
  assert.equal(cues(), 1);
  reminders.ad(Date.now(), 30);
  assert.equal(current(), null);
  assert.equal(reminders.remind(), false);
  tick(40_000);
  reminders.blockUntil(Date.now() + 500);
  assert.equal(reminders.remind(), false);
  tick(500);
  assert.equal(reminders.remind(), true);
  assert.equal(cues(), 2);
  reminders.ad(Date.now(), 30);
  assert.equal(current(), null);
  reminders.update(null);
  reminders.update(open);
  tick(40_000);
  assert.equal(reminders.automatic, false);
  reminders.announce('open');
  assert.equal(current().kind, 'open');
  reminders.update({ ...open, phase: 'closed' });
  reminders.announce('close');
  assert.equal(current().kind, 'close');
  assert.equal(cues(), 3);
  assert.equal(reminders.remind(), false);
});

it('cancels a periodic or ad appearance and starts a fresh interval on re-enable', (t) => {
  const { reminders, current, tick, cues } = setup(t);
  reminders.update(open);
  tick(1_200_000);
  assert.equal(current().kind, 'reminder');
  reminders.toggleAutomatic();
  assert.equal(current(), null);
  reminders.toggleAutomatic();
  reminders.ad(Date.now(), 60);
  assert.equal(current().kind, 'reminder');
  reminders.toggleAutomatic();
  assert.equal(current(), null);
  reminders.toggleAutomatic();
  assert.equal(reminders.remind(), false);
  tick(1_199_999);
  assert.equal(current(), null);
  tick(1);
  assert.equal(cues(), 3);
});

it('restores Auto on source reload without changing the saved rotation', (t) => {
  const store = new Map();
  globalThis.window = {
    localStorage: {
      getItem: key => store.get(key),
      setItem: (key, value) => store.set(key, value),
    },
  };
  t.after(() => {
    delete globalThis.window;
  });
  const source = createVotingReminders(() => {});
  source.toggleAutomatic();
  assert.equal(createVotingReminders(() => {}).automatic, false);
  source.toggleAutomatic();
  assert.equal(createVotingReminders(() => {}).automatic, true);
});

it('waits 20–30 minutes, rotates only playable matches and resets from dismissal', (t) => {
  const { reminders, current, tick, cues, slides } = setup(t, 0.75);
  const delay = 27.5 * 60_000;
  reminders.update(open);
  tick(delay - 1);
  assert.equal(current(), null);
  tick(1);
  assert.equal(current().round, 'Halbfinale');
  assert.equal(reminders.remind(), false);
  for (let i = 1; i <= 3; i++) {
    tick(5000);
    assert.equal(current().slide.first, `a${i}`);
  }
  tick(5000);
  assert.equal(current(), null);
  assert.equal(cues(), 1);
  tick(delay - 5000);
  assert.equal(reminders.remind(), true);
  tick(5000);
  assert.deepEqual(slides(), ['0', '1', '2', '3', '4', '0']);
  tick(15_000);
  tick(delay - 1);
  assert.equal(cues(), 2);
  tick(1);
  assert.equal(cues(), 3);
});

it('alternates the real final with the prize, even for a two-entry field', (t) => {
  const { reminders, tick, slides, cues } = setup(t);
  reminders.update(final);
  reminders.remind();
  tick(18_000);
  assert.deepEqual(slides(), [match.id, 'prize', match.id, 'prize']);
  assert.equal(cues(), 1);
});

it('counts back from the public final for both small and preliminary draws', (t) => {
  const { reminders, current } = setup(t);
  const stages = [
    'Vorrunde',
    'Sechzehntelfinale',
    'Achtelfinale',
    'Viertelfinale',
    'Halbfinale',
    'Finale',
  ];
  for (const size of [8, 52]) {
    const rounds = Math.ceil(Math.log2(size));
    const names = stages.slice(-rounds);
    const matches = names.flatMap((_, i) => Array.from({ length: 2 ** (rounds - i - 1) }, (_, position) => ({
      ...match,
      id: `${i}-${position}`,
      round: i + 1,
      position,
      bye: i === 0 && position < 2 ** rounds - size,
      side: i + 1 === rounds
        ? 'final'
        : 'left',
    })));
    for (const [i, name] of names.entries()) {
      reminders.update({ ...open, currentRound: i + 1, matches });
      assert.equal(reminders.remind(), true);
      assert.equal(current().round, name);
    }
  }
});

it('slides out only at normal expiry, keeping the final pairing and original deadline', (t) => {
  const { reminders, current, tick, sounds } = setup(t);
  reminders.update(open);
  reminders.announce('open');
  tick(7500);
  assert.equal(current().leaving, true);
  tick(500);
  assert.equal(current(), null);
  reminders.remind();
  tick(19_499);
  const last = current();
  assert.equal(last.slide.id, '3');
  tick(1);
  assert.deepEqual(current(), { ...last, leaving: true });
  assert.equal(reminders.remind(), false);
  tick(500);
  assert.equal(current(), null);
  reminders.remind();
  assert.equal(current().slide.id, '4');
  reminders.update({ ...open, phase: 'closed' });
  assert.equal(current(), null);
  reminders.announce('close');
  tick(7500);
  assert.equal(current().leaving, true);
  reminders.blockUntil(Date.now() + 2500);
  assert.equal(current(), null);
  assert.deepEqual(sounds, ['voting', 'voting', 'closing']);
});

it('reverses an exit for an ad takeover and cancels both timers on suppression', (t) => {
  const { reminders, current, tick, sounds } = setup(t);
  reminders.update(open);
  reminders.remind();
  tick(19_750);
  const slide = current().slide;
  assert.equal(current().leaving, true);
  reminders.ad(Date.now(), 30);
  assert.equal(current().slide, slide);
  assert.ok(!current().leaving);
  tick(250);
  assert.equal(current().slide.id, '4');
  tick(39_250);
  assert.equal(current().leaving, true);
  reminders.update(null);
  assert.equal(current(), null);
  reminders.update({ ...open, phase: 'closed' });
  reminders.announce('close');
  tick(500);
  assert.equal(current().kind, 'close');
  assert.deepEqual(sounds, ['voting', 'closing']);
});

it('preserves the next pairing across a silent recovery and resets for the next round', (t) => {
  const { reminders, current, tick, slides, cues } = setup(t);
  reminders.update(open);
  reminders.remind();
  tick(20_000);
  reminders.update(null);
  reminders.update({ ...open });
  assert.equal(current(), null);
  reminders.remind();
  assert.deepEqual(slides(), ['0', '1', '2', '3', '4']);
  reminders.update({ ...open, currentRound: 2 });
  assert.equal(current(), null);
  tick(20 * 60_000);
  assert.equal(current().slide.id, match.id);
  assert.equal(cues(), 3);
});

it('resumes the next pairing on a fresh source only for the same year and round', (t) => {
  const saved = new Map();
  globalThis.window = {
    localStorage: {
      getItem: key => saved.get(key) ?? null,
      setItem: (key, value) => saved.set(key, value),
    },
  };
  t.after(() => {
    delete globalThis.window;
  });
  const { reminders, tick } = setup(t);
  reminders.update(open);
  reminders.remind();
  tick(20_000);
  reminders.update(null);

  function restart(state) {
    let frame;
    const fresh = createVotingReminders((value) => {
      frame = value;
    });
    fresh.update(state);
    assert.equal(frame, null);
    fresh.remind();
    const id = frame.slide.id;
    fresh.update(null);
    return id;
  }
  assert.equal(restart(open), '4');
  assert.equal(restart(open), '0');
  assert.equal(restart({ ...open, year: open.year + 1 }), '0');
  assert.equal(restart({ ...open, currentRound: 2 }), match.id);
  assert.equal(restart(open), '1');
  assert.equal(saved.size, 3);
  for (const key of saved.keys()) {
    saved.set(key, 'invalid');
  }
  assert.equal(restart(open), '0');
});

it('ignores expired breaks and does not repeat an ad on re-enable', (t) => {
  const { reminders, current, tick, cues } = setup(t);
  reminders.update(open);
  reminders.ad(Date.now() - 65_000, 60);
  assert.equal(current(), null);
  const start = Date.now();
  reminders.ad(start, 60);
  tick(15_000);
  reminders.update(null);
  reminders.update(open);
  reminders.ad(start, 60);
  assert.equal(current(), null);
  assert.equal(reminders.remind(), false);
  tick(55_000);
  assert.equal(reminders.remind(), true);
  assert.equal(cues(), 2);
});

it('uses the original ad deadline plus ten seconds and absorbs overlapping triggers', (t) => {
  const { reminders, current, tick, sounds, slides } = setup(t);
  reminders.update(open);
  const start = Date.now() - 3000;
  reminders.ad(start, 30);
  tick(10_000);
  reminders.ad(start, 30);
  assert.equal(reminders.remind(), false);
  tick(26_999);
  assert.ok(current());
  tick(1);
  assert.equal(current(), null);
  assert.deepEqual(sounds, ['voting']);
  reminders.remind();
  tick(100);
  const before = current();
  const shown = slides();
  reminders.ad(Date.now(), 60);
  assert.equal(current(), before);
  // No render (including a silent frame) may interrupt the playing cue or reset rotation.
  assert.deepEqual(slides(), shown);
  tick(4900);
  assert.notEqual(current().slide.id, before.slide.id);
  tick(65_099);
  assert.ok(current());
  tick(1);
  assert.equal(current(), null);
  assert.deepEqual(sounds, ['voting', 'voting']);
});

it('drops hidden, busy and offline prompts and stops the timer and cue on closure', (t) => {
  const { reminders, current, tick, cues } = setup(t);
  reminders.update(open);
  reminders.remind();
  reminders.blockUntil(Date.now() + 10_000);
  assert.equal(current(), null);
  assert.equal(reminders.remind(), false);
  tick(11_000);
  assert.equal(current(), null);
  reminders.update(null);
  reminders.ad(Date.now(), 45);
  reminders.update(open);
  assert.equal(reminders.remind(), false);
  tick(60_000);
  assert.equal(current(), null);
  reminders.remind();
  reminders.update({ ...open, phase: 'closed' });
  assert.equal(current(), null);
  tick(2_000_000);
  assert.equal(reminders.remind(), false);
  assert.equal(cues(), 2);
});

it('drops blocked ad and closing cues even after the obstruction clears', (t) => {
  const { reminders, current, tick, sounds } = setup(t);
  reminders.update(open);
  reminders.blockUntil(Date.now() + 2500);
  const start = Date.now();
  reminders.ad(start, 30);
  tick(2500);
  reminders.ad(start, 30);
  assert.equal(current(), null);
  assert.equal(reminders.remind(), false);
  reminders.blockUntil(Date.now() + 2500);
  reminders.update({ ...open, phase: 'closed' });
  reminders.announce('close');
  tick(2500);
  assert.equal(current(), null);
  assert.deepEqual(sounds, []);
});

it('only announces confirmed adjacent live events, discarding duplicates and reconnects', async (t) => {
  const { reminders, current, tick, sounds } = setup(t);
  let snapshot = { ...open, phase: 'ready', revision: 0 };
  const sync = createTournamentSync('', ({ snapshot, transition }) => {
    reminders.update(snapshot);
    if (transition) {
      reminders.announce(transition.action);
    }
  }, async () => snapshot);
  const notify = action => sync.notify({
    year: open.year,
    round: 1,
    revision: snapshot.revision,
    action,
    sentAt: Date.now(),
  });
  await sync.resync();
  snapshot = open;
  await notify('open');
  assert.equal(current().kind, 'open');
  assert.deepEqual(sounds, []);
  tick(8000);
  await notify('open');
  assert.equal(current(), null);
  reminders.remind();
  snapshot = { ...open, phase: 'closed', revision: 2 };
  await notify('close');
  assert.deepEqual(current(), { kind: 'close', round: 'Halbfinale', year: open.year });
  assert.deepEqual(sounds, ['voting', 'closing']);
  tick(8000);
  await notify('close');
  assert.equal(current(), null);
  sync.disconnect();
  reminders.update(null);
  await sync.resync();
  await notify('close');
  assert.equal(current(), null);
  sync.disconnect();
  snapshot = { ...open, revision: 4, currentRound: 2 };
  await sync.resync();
  await notify('open');
  assert.equal(current(), null);
  assert.deepEqual(sounds, ['voting', 'closing']);
});

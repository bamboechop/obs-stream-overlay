import assert from 'node:assert/strict';
// eslint-disable-next-line test/no-import-node-test -- Uses the built-in Node runner.
import { it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createRenderer, h, nextTick, ref, shallowRef } from 'vue';
import { useNavigation } from '../../src/components/tournament/navigation.ts';
import fixtures from './fixtures.json' with { type: 'json' };

// Mount the real controller. Stub the OBS stream status, event bus and sound
// device so a test can never connect to a broadcaster or play through speakers.
it('pins live cues and replay to a held match and drops cancelled or silently recovered shows', async (t) => {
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
            export const useTournamentObs = () => live;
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
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { usePresentation } = await vite.ssrLoadModule('/src/components/tournament/presentation.ts');
  const { live, plays, active, events } = await vite.ssrLoadModule(mock);
  const { partial, revealed, event } = fixtures;
  const snapshot = shallowRef(partial);
  const nav = useNavigation(snapshot);
  const shown = ref(true);
  let deliver;
  let controller;
  const tournament = {
    snapshot,
    resync: async () => {},
    onTransition(callback) {
      deliver = callback;
      return () => {};
    },
  };
  globalThis.window = new EventTarget();
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  const app = createRenderer({
    insert() {},
    remove() {},
    createElement: () => ({}),
  }).createApp({
    setup() {
      controller = usePresentation(tournament, nav, shown);
      return () => h('div');
    },
  });
  t.after(() => {
    app.unmount();
    delete globalThis.window;
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });
  app.mount({});
  const press = key => controller.key({
    key,
    preventDefault() {},
  });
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
  assert.equal(controller.intro.value, true);
  press('p');
  press('p');
  assert.equal(controller.intro.value, false);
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

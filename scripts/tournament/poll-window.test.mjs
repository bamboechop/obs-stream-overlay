import assert from 'node:assert/strict';
// eslint-disable-next-line test/no-import-node-test -- Uses the built-in Node runner.
import { it } from 'node:test';
import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { createServer } from 'vite';
import { createRenderer, h, ssrContextKey } from 'vue';

// Run PollWindow's actual setup and SSE handlers without a DOM or OBS.
async function mountPoll(t) {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const vite = await createServer({
    root,
    configFile: false,
    envDir: false,
    plugins: [
      vue(),
    ],
    resolve: {
      alias: { '@': `${root}src` },
    },
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { default: PollWindow } = await vite.ssrLoadModule('/src/components/poll/PollWindow.vue');
  const sounds = [];
  let heartbeats = 0;
  let source;
  const globals = {
    window: globalThis,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    EventSource: class extends EventTarget {
      constructor() {
        super();
        source = this;
      }

      close() {}
    },
    BroadcastChannel: class {
      postMessage() {
        heartbeats++;
      }

      close() {}
    },
    Audio: class {
      constructor(url) {
        this.url = url;
      }

      load() {}

      async play() {
        sounds.push(this.url);
      }
    },
  };
  const originals = Object.getOwnPropertyDescriptors(globalThis);
  Object.assign(globalThis, globals);
  t.mock.timers.enable({
    apis: ['Date', 'setTimeout', 'setInterval'],
    now: 1_000_000,
  });
  const app = createRenderer({
    insert() {},
    remove() {},
    createElement: () => ({}),
  }).createApp({
    ...PollWindow,
    render: () => h('div'),
  });
  app.provide(ssrContextKey, {
    modules: new Set(),
  });
  t.after(() => {
    app.unmount();
    t.mock.timers.reset();
    for (const key of Object.keys(globals)) {
      if (originals[key]) {
        Object.defineProperty(globalThis, key, originals[key]);
      } else {
        delete globalThis[key];
      }
    }
  });
  app.mount({});
  return {
    sounds,
    tick: ms => t.mock.timers.tick(ms),
    beats: () => heartbeats,
    send(event, data) {
      source.dispatchEvent(new MessageEvent(`channel.poll.${event}`, {
        data: JSON.stringify(data),
      }));
    },
  };
}

function poll(id = 'first') {
  return {
    id,
    choices: [],
    ends_at: new Date(Date.now() + 15_000).toISOString(),
  };
}

it('releases occupancy silently when poll.end is missed, including a progress-only start', async (t) => {
  const { send, tick, beats, sounds } = await mountPoll(t);
  for (const event of ['begin', 'progress']) {
    const data = poll(event);
    send(event, data);
    tick(12_000);
    send('progress', data);
    const during = beats();
    tick(8000);
    assert.ok(beats() > during);
    const after = beats();
    tick(5000);
    assert.equal(beats(), after);
  }
  assert.deepEqual(sounds, ['/audio/poll-start.mp3']);
});

it('gives delayed results their full hold and never clears a newer poll with an old timer', async (t) => {
  const { send, tick, beats, sounds } = await mountPoll(t);
  const first = poll();
  send('begin', first);
  tick(18_000);
  send('end', { ...first, status: 'completed' });
  send('progress', first);
  tick(3000);
  const duringResults = beats();
  tick(1500);
  assert.ok(beats() > duringResults);
  send('begin', poll('second'));
  send('end', { ...first, status: 'completed' });
  tick(1000);
  const duringSecond = beats();
  tick(2000);
  assert.ok(beats() > duringSecond);
  assert.deepEqual(sounds, ['/audio/poll-start.mp3', '/audio/poll-end.mp3', '/audio/poll-start.mp3']);
});

it('clears normal results five seconds after an early end', async (t) => {
  const { send, tick, beats, sounds } = await mountPoll(t);
  const data = poll();
  send('begin', data);
  tick(2000);
  send('end', { id: data.id, choices: [], status: 'terminated' });
  tick(5000);
  const after = beats();
  tick(3000);
  assert.equal(beats(), after);
  assert.deepEqual(sounds, ['/audio/poll-start.mp3', '/audio/poll-end.mp3']);
});

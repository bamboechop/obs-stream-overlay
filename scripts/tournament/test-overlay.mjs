import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createRenderer, h } from 'vue';

// Exercise the real composables, lifecycle and EventSource without a browser or OBS.
export async function mountOverlay(base, bot) {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const vite = await createServer({
    root,
    configFile: false,
    envDir: false,
    define: {
      'import.meta.env.VITE_DIE_TOASTEREI_BASE_URL': JSON.stringify(base),
      'import.meta.env.VITE_BAMBBOT_API_URL': JSON.stringify(bot),
    },
    resolve: {
      alias: { '@': `${root}src` },
    },
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  const original = globalThis.document;
  globalThis.document = new EventTarget();
  let app;
  async function close() {
    app?.unmount();
    await vite.close();
    if (original === undefined) {
      delete globalThis.document;
    } else {
      globalThis.document = original;
    }
  }
  try {
    const { provideTournament } = await vite.ssrLoadModule('/src/composables/tournament.composable.ts');
    const { useEventStreamComposable } = await vite.ssrLoadModule('/src/composables/event-stream.composable.ts');
    const stream = { opens: 0, disconnects: 0 };
    const renderer = createRenderer({
      insert() {},
      remove() {},
      createElement: () => ({}),
      parentNode: () => null,
      nextSibling: () => null,
    });
    let channel;
    const transitions = [];
    app = renderer.createApp({
      setup() {
        channel = provideTournament();
        const { on } = useEventStreamComposable();
        on('eventstream.open', () => stream.opens++);
        on('eventstream.disconnected', () => stream.disconnects++);
        channel.onTransition(event => transitions.push(event));
        return () => h('div');
      },
    });
    app.mount({});
    return { channel, transitions, stream, close };
  } catch (error) {
    await close();
    throw error;
  }
}

import assert from 'node:assert/strict';
// eslint-disable-next-line test/no-import-node-test -- Uses the built-in Node runner.
import { it } from 'node:test';
import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { createServer } from 'vite';
import { createRenderer, h, ssrContextKey } from 'vue';
import { createMemoryHistory, createRouter, routerKey } from 'vue-router';

it('skips desktop OBS and Twitch startup only for read-only tournament sources', async (t) => {
  const vite = await createServer({
    root: fileURLToPath(new URL('../../', import.meta.url)),
    configFile: false,
    envDir: false,
    plugins: [
      vue(),
      {
        name: 'stub-desktop-and-views',
        resolveId(id) {
          if (id.startsWith('@/views/')) {
            return '\0view';
          }
          if (id === '@/composables/obs.composable') {
            return '\0desktop';
          }
        },
        load(id) {
          if (id === '\0view') {
            return 'export default {}';
          }
          if (id === '\0desktop') {
            return 'export const starts = []; export function useObsComposable() { starts.push(window.location.pathname); }';
          }
        },
      },
    ],
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());

  const { default: App } = await vite.ssrLoadModule('/src/App.vue');
  const { routes } = await vite.ssrLoadModule('/src/router/routes.ts');
  const { starts } = await vite.ssrLoadModule('\0desktop');
  const router = createRouter({
    history: createMemoryHistory(),
    routes,
  });
  const renderer = createRenderer({
    insert() {},
    remove() {},
    createElement: () => ({}),
  });

  // App mounts before the initial lazy route has necessarily resolved.
  t.after(() => delete globalThis.window);
  for (const pathname of ['/tournament', '/tournament-reminder', '/poll']) {
    globalThis.window = {
      location: { pathname },
    };
    const app = renderer.createApp({
      ...App,
      render: () => h('div'),
    });
    app.provide(routerKey, router);
    app.provide(ssrContextKey, {
      modules: new Set(),
    });
    app.mount({});
    app.unmount();
  }
  assert.deepEqual(starts, ['/poll']);
});

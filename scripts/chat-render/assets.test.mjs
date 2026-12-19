/* eslint-disable test/no-import-node-test -- Uses the built-in Node runner, without Vitest. */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { it } from 'node:test';
import { assetUrls, loadImages, validateConfig } from './assets.mjs';
import { renderMiddleware } from './plugin.mjs';

const config = {
  durationSeconds: 20,
  maxWidth: 673,
  fps: 60,
  message: {
    msgType: 'chat',
    userId: '123',
    text: 'GG',
    userBadges: {},
    availableBadges: {},
    avatarUrl: null,
  },
  emoteAssets: [],
};

async function listen(t, handler) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}`;
}

it('accepts a text-only snapshot and rejects invalid output settings and untrusted sources', () => {
  validateConfig(config);
  for (const exportScale of [1, 2, 3, 4]) {
    validateConfig({ ...config, exportScale });
  }
  for (const exportScale of [0, -1, 1.5, 5, '2', null]) {
    assert.throws(() => validateConfig({ ...config, exportScale }), /export scale/);
  }
  assert.equal(assetUrls(config).size, 0);
  assert.throws(() => validateConfig({ ...config, durationSeconds: 0 }), /duration/);
  assert.throws(() => validateConfig({ ...config, maxWidth: 1921 }), /width/);
  assert.throws(() => assetUrls({
    ...config,
    emoteAssets: [
      { url: 'https://other.test/emoticons/v2/example' },
    ],
  }), /Unexpected Twitch/);
  assert.throws(() => assetUrls({
    ...config,
    message: { ...config.message, avatarUrl: 'https://avatars.test/api/avatars/456.png' },
  }, 'https://avatars.test/api'), /Unexpected avatar/);
});

it('fetches versioned avatar bytes once and rejects redirects, missing images and invalid data', async (t) => {
  const image = await readFile('public/toastys/raid-bot.png');
  const hits = [];
  const base = await listen(t, (req, res) => {
    hits.push(req.url);
    if (req.url.endsWith('v=1')) {
      res.end(image);
    } else if (req.url.endsWith('v=2')) {
      res.writeHead(302, { Location: '/unexpected' }).end();
    } else if (req.url.endsWith('v=3')) {
      res.end('not an image');
    } else {
      res.writeHead(404).end();
    }
  });
  const url = `${base}/api/avatars/123.png?v=`;
  const load = version => loadImages({
    ...config,
    message: { ...config.message, avatarUrl: url + version },
  }, `${base}/api/`, new AbortController().signal);
  const images = await load(1);
  assert.deepEqual(images.get(`${url}1`).body, image);
  assert.deepEqual(hits, ['/api/avatars/123.png?v=1']);
  await assert.rejects(load(2), /toasty avatar/);
  assert.ok(!hits.includes('/unexpected'));
  await assert.rejects(load(3), /Expected PNG/);
  await assert.rejects(load(4), /HTTP 404/);
});

it('only starts renders on the local origin and releases a cancelled job', { timeout: 10000 }, async (t) => {
  const cancelled = Promise.withResolvers();
  const render = renderMiddleware('https://avatars.test', async (_, signal) => {
    signal.addEventListener('abort', () => cancelled.resolve());
    await cancelled.promise;
    signal.throwIfAborted();
    throw new Error('Unavailable');
  });
  const base = await listen(t, render);
  const post = (origin, signal) => fetch(`${base}/__chat-render`, {
    method: 'POST',
    headers: { origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...config,
      message: { ...config.message, avatarUrl: 'https://avatars.test/avatars/123.png' },
    }),
    signal,
  });
  assert.equal((await post('https://other.test')).status, 403);
  const controller = new AbortController();
  assert.equal((await post(base, controller.signal)).status, 200);
  assert.equal((await post(base)).status, 409);
  controller.abort();
  await cancelled.promise;
  const retry = await post(base);
  assert.equal(retry.status, 200);
  assert.match(await retry.text(), /Unavailable/);
});

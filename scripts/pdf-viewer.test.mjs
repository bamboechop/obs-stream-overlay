/* eslint-disable test/no-import-node-test -- Uses the built-in Node runner, without Vitest. */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { effectScope, ref } from 'vue';
import { usePdfViewer } from '../src/composables/pdf-viewer.composable.ts';

function setup(t, respond, path = '/pdfs/test%20file.pdf') {
  t.mock.timers.enable({
    apis: ['setTimeout'],
  });
  const fetch = t.mock.method(globalThis, 'fetch', respond);
  const warn = t.mock.method(console, 'warn', () => {});
  const error = t.mock.method(console, 'error', () => {});
  const url = ref(path);
  const scope = effectScope();
  t.after(() => scope.stop());
  const viewer = scope.run(() => usePdfViewer(url));
  const tick = async (ms) => {
    t.mock.timers.tick(ms);
    await setImmediate();
  };
  return {
    ...viewer,
    url,
    scope,
    fetch,
    warn,
    error,
    tick,
  };
}

it('recovers from a network failure and an HTTP error, then stops retrying', async (t) => {
  let calls = 0;
  const { pdf, fetch, tick, exhausted } = setup(t, async (path) => {
    assert.equal(path, '/pdfs/test file.pdf');
    if (++calls === 1) {
      throw new TypeError('Failed to fetch');
    }
    return calls === 2
      ? new Response(null, { status: 503 })
      : new Response('PDF');
  });
  await setImmediate();
  await tick(999);
  assert.equal(fetch.mock.callCount(), 1);
  await tick(1);
  assert.equal(fetch.mock.callCount(), 2);
  await tick(2000);
  assert.equal(new TextDecoder().decode(pdf.value.data), 'PDF');
  assert.equal(exhausted.value, false);
  await tick(10000);
  assert.equal(fetch.mock.callCount(), 3);
});

it('bounds retries across loading and rendering failures, ignoring duplicate events', async (t) => {
  const { pdf, fetch, tick, exhausted, warn, error } = setup(t, async () => new Response('PDF'));
  await setImmediate();
  const first = pdf.value;
  first.onLoadingFailed(new Error('load'));
  first.onRenderingFailed(new Error('duplicate'));
  assert.equal(pdf.value, undefined);
  await tick(1000);
  assert.notEqual(pdf.value.data, first.data);
  pdf.value.onRenderingFailed(new Error('render'));
  await tick(2000);
  pdf.value.onLoadingFailed(new Error('load'));
  await tick(4000);
  pdf.value.onRenderingFailed(new Error('render'));
  await tick(10000);
  assert.equal(exhausted.value, true);
  assert.equal(pdf.value, undefined);
  assert.equal(fetch.mock.callCount(), 4);
  assert.equal(warn.mock.callCount(), 3);
  assert.equal(error.mock.callCount(), 1);
  assert.match(warn.mock.calls[0].arguments[0], /loading failed.*1000 ms/);
  assert.match(error.mock.calls[0].arguments[0], /rendering failed after 4 attempts/);
});

it('cancels retries on source changes and unmount, and skips an empty URL', async (t) => {
  const { url, pdf, tick, fetch, scope } = setup(t, async () => new Response('PDF'), '');
  assert.equal(fetch.mock.callCount(), 0);
  url.value = 'first.pdf';
  await setImmediate();
  pdf.value.onLoadingFailed(new Error('old'));
  url.value = 'second.pdf';
  await setImmediate();
  await tick(1000);
  assert.equal(fetch.mock.callCount(), 2);
  pdf.value.onRenderingFailed(new Error('new'));
  scope.stop();
  await tick(10000);
  assert.equal(fetch.mock.callCount(), 2);
});

it('aborts in-flight downloads and ignores a late result from an old document', async (t) => {
  const old = Promise.withResolvers();
  const { url, pdf, fetch, scope } = setup(t, async path => path === 'old.pdf'
    ? old.promise
    : new Response('new'), 'old.pdf');
  url.value = 'new.pdf';
  await setImmediate();
  assert.equal(fetch.mock.calls[0].arguments[1].signal.aborted, true);
  old.resolve(new Response('old'));
  await setImmediate();
  assert.equal(new TextDecoder().decode(pdf.value.data), 'new');
  scope.stop();
  assert.equal(fetch.mock.calls[1].arguments[1].signal.aborted, true);
});

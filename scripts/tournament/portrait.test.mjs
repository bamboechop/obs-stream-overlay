import assert from 'node:assert/strict';
// eslint-disable-next-line test/no-import-node-test -- Uses the built-in Node runner.
import { it } from 'node:test';
import { effectScope, nextTick, ref } from 'vue';
import { usePortrait } from '../../src/components/tournament/portrait.ts';

function mount(t) {
  t.mock.timers.enable({
    apis: ['setTimeout'],
  });
  const scope = effectScope();
  t.after(() => scope.stop());
  const url = ref('2026/first');
  const recovery = ref(0);
  const state = scope.run(() => usePortrait(url, recovery));
  return {
    ...state,
    url,
    recovery,
    scope,
    tick: ms => t.mock.timers.tick(ms),
  };
}

it('never carries an old portrait or a late success/error into the next selection', async (t) => {
  const { url, ready, request, poster, tick } = mount(t);
  const first = request.value;
  first.loaded();
  assert.equal(ready.value, true);
  url.value = '2026/second';
  await nextTick();
  assert.equal(ready.value, false);
  const second = request.value;
  tick(200);
  url.value = '2027/first';
  await nextTick();
  const current = request.value;
  first.loaded();
  second.failed();
  second.loaded();
  assert.equal(ready.value, false);
  assert.equal(request.value, current);
  tick(299);
  assert.equal(poster.value, false);
  tick(1);
  assert.equal(poster.value, true);
  current.loaded();
  assert.equal(ready.value, true);
  assert.equal(poster.value, false);
  tick(60000);
  assert.equal(request.value, current);
});

it('bounds retries, keeps the poster through recovery and leaves healthy images alone', async (t) => {
  const { request, ready, poster, recovery, tick } = mount(t);
  request.value.failed();
  tick(299);
  assert.equal(poster.value, false);
  tick(1);
  assert.equal(poster.value, true);
  for (const delay of [700, 2000, 4000]) {
    tick(delay - 1);
    assert.equal(request.value, undefined);
    tick(1);
    assert.equal(poster.value, true);
    request.value.failed();
  }
  tick(120000);
  assert.equal(request.value, undefined);
  recovery.value++;
  await nextTick();
  const retry = request.value;
  assert.equal(retry.id, 5);
  retry.loaded();
  recovery.value++;
  await nextTick();
  assert.equal(request.value, retry);
  assert.equal(ready.value, true);
  assert.equal(poster.value, false);
});

it('times out a hung attempt, ignores late callbacks and cancels all work on disposal', async (t) => {
  const { scope, request, ready, url, tick } = mount(t);
  const stale = request.value;
  tick(10000);
  assert.equal(request.value, undefined);
  tick(1000);
  const next = request.value;
  stale.loaded();
  stale.failed();
  assert.equal(request.value, next);
  assert.equal(ready.value, false);
  next.failed();
  url.value = null;
  await nextTick();
  tick(10000);
  assert.equal(request.value, undefined);
  url.value = '2027/last';
  await nextTick();
  const last = request.value;
  scope.stop();
  last.loaded();
  tick(60000);
  assert.equal(request.value, undefined);
  assert.equal(ready.value, false);
});

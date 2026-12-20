/* eslint-disable test/no-import-node-test -- Uses the built-in Node runner, without Vitest. */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { it } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { OBSWebSocketError } from 'obs-websocket-js';
import { syncObsStartup } from '../src/services/obs-startup.service.ts';

function setup(t, getStatus, syncScene = async () => {}) {
  t.mock.timers.enable({
    apis: ['Date', 'setTimeout'],
  });
  const obs = new EventEmitter();
  const controller = new AbortController();
  const states = [];
  obs.call = t.mock.fn(async (request) => {
    assert.equal(request, 'GetStreamStatus');
    return getStatus();
  });
  const done = syncObsStartup(obs, syncScene, active => states.push(active), controller.signal);
  return { obs, controller, states, done };
}

it('waits 500 ms after a not-ready status or scene query and recovers midstream', async (t) => {
  let statusReady = false;
  let sceneReady = false;
  const { obs, states, done } = setup(t, () => {
    if (!statusReady) {
      throw new OBSWebSocketError(207, 'Not ready');
    }
    return { outputActive: true };
  }, async () => {
    if (!sceneReady) {
      throw new OBSWebSocketError(207, 'Not ready');
    }
  });
  await setImmediate();
  statusReady = true;
  t.mock.timers.tick(499);
  await setImmediate();
  assert.equal(obs.call.mock.callCount(), 1);
  t.mock.timers.tick(1);
  await setImmediate();
  assert.equal(obs.call.mock.callCount(), 2);
  assert.deepEqual(states, []);
  sceneReady = true;
  t.mock.timers.tick(500);
  await done;
  assert.deepEqual(states, [true]);
  obs.emit('StreamStateChanged', { outputActive: false });
  assert.deepEqual(states, [true, false]);
});

it('preserves a newer stream event when the initial response arrives late', async (t) => {
  const { obs, states, done } = setup(t, () => ({ outputActive: false }));
  obs.emit('StreamStateChanged', { outputActive: true });
  await done;
  assert.deepEqual(states, [true]);
});

it('stops after ten seconds when OBS stays unready', async (t) => {
  const error = new OBSWebSocketError(207, 'Not ready');
  const { obs, done } = setup(t, () => {
    throw error;
  });
  const failed = assert.rejects(done, error);
  for (let i = 0; i < 20; i++) {
    await setImmediate();
    t.mock.timers.tick(500);
  }
  await failed;
  assert.equal(obs.call.mock.callCount(), 21);
});

it('propagates other errors immediately', async (t) => {
  const error = new OBSWebSocketError(600, 'Missing resource');
  const { obs, done } = setup(t, () => {
    throw error;
  });
  await assert.rejects(done, error);
  assert.equal(obs.call.mock.callCount(), 1);
});

it('does not retry or publish state after unmount', async (t) => {
  const { obs, controller, states, done } = setup(t, () => {
    throw new OBSWebSocketError(207, 'Not ready');
  });
  await setImmediate();
  controller.abort();
  t.mock.timers.tick(500);
  await done;
  obs.emit('StreamStateChanged', { outputActive: true });
  assert.equal(obs.call.mock.callCount(), 1);
  assert.deepEqual(states, []);
});

it('initializes an offline scene immediately and keeps listening for go-live', async (t) => {
  const syncScene = t.mock.fn(async () => {});
  const { obs, states, done } = setup(t, () => ({ outputActive: false }), syncScene);
  await done;
  assert.equal(obs.call.mock.callCount(), 1);
  assert.equal(syncScene.mock.callCount(), 1);
  assert.deepEqual(states, [false]);
  obs.emit('StreamStateChanged', { outputActive: true });
  assert.deepEqual(states, [false, true]);
});

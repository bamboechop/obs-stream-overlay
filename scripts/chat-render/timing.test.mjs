/* eslint-disable test/no-import-node-test -- Uses the built-in Node runner, without Vitest. */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { loopAtFrame } from './timing.mjs';

function animation(timeBase, durations, repetitions) {
  let pts = 0;
  const frames = durations.map((duration) => {
    const frame = { pts, duration };
    pts += duration;
    return frame;
  });
  return loopAtFrame({
    streams: [
      { time_base: timeBase },
    ],
    frames,
  }, repetitions);
}

it('holds the last frame after a finite number of repeats', () => {
  const once = animation('1/60', [2, 1], 0);
  const twice = animation('1/60', [2, 1], 1);
  assert.deepEqual([0, 2, 3, 5, 6, 90].map(once), [0, 1, 1, 1, 1, 1]);
  assert.deepEqual([0, 2, 3, 5, 6, 90].map(twice), [0, 1, 0, 1, 1, 1]);
});

it('holds the APNG to each boundary, including the final frame, then loops', () => {
  const at = animation('1/100000', [
    500000,
    25000,
    150000,
    75000,
    350000,
    25000,
    250000,
    25000,
  ]);
  const transitions = [0, 300, 315, 405, 450, 660, 675, 825];
  for (const [i, start] of transitions.entries()) {
    assert.equal(at(start), i);
    assert.equal(at(start + 840), i);
    assert.equal(at(start + 839), (i + 7) % 8);
  }
});

it('seeks the GIF without rounding 60 ms to a fixed number of output frames', () => {
  const at = animation('1/100', [
    ...Array.from({ length: 17 }).fill(6),
    50,
  ]);
  assert.deepEqual([0, 3, 4, 7, 8, 10, 11, 61, 62, 91, 92].map(at), [0, 0, 1, 1, 2, 2, 3, 16, 17, 17, 0]);
  // Five 1.52 s loops occupy exactly 456 output frames.
  for (let frame = 455; frame >= 0; frame--) {
    assert.equal(at(frame + 456), at(frame));
  }
});

it('rejects missing durations and gaps instead of inventing a frame rate', () => {
  assert.throws(() => animation('1/100', [6, 0]));
  assert.throws(() => loopAtFrame({
    streams: [
      { time_base: '1/100' },
    ],
    frames: [
      { pts: 1, duration: 6 },
    ],
  }));
});

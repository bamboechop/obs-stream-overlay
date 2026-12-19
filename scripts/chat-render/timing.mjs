export const fps = 60;

// Keep both clocks in integer units until the CSS animation needs milliseconds.
// Each decoded frame owns [pts, pts + duration), including the final hold.
export function loopAtFrame({ streams, frames }) {
  const [num, den] = streams[0].time_base.split('/').map(Number);
  let ticks = 0;
  const ends = frames.map(({ pts, duration }) => {
    if (pts !== ticks || !Number.isInteger(duration) || duration <= 0) {
      throw new Error('Expected contiguous animation frames with positive durations');
    }
    ticks += duration;
    return ticks * num * fps;
  });
  if (!ends.length || !Number.isSafeInteger(ends.at(-1)) || ends.at(-1) <= 0) {
    throw new Error('Invalid animation length');
  }
  return (frame) => {
    const position = (frame * den) % ends.at(-1);
    return ends.findIndex(end => position < end);
  };
}

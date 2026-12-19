import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { pipeline } from 'node:stream/promises';
import { chromium } from 'playwright-core';
import { buildFixture, openFixture } from './fixture.mjs';
import { fps } from './timing.mjs';

function run(command, args, input) {
  try {
    return execFileSync(command, ['-v', 'error', ...args], {
      input,
      windowsHide: true,
      maxBuffer: 16 * 1024 * 1024,
      timeout: 30000,
    });
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error(`Install ${command} on PATH and restart the local server.`);
    }
    throw new Error(`${command} failed. ${error.stderr?.toString().slice(-300) || error.message}`);
  }
}

function verify(movie, first, frameCount, width, height) {
  const { streams: [stream] } = JSON.parse(run('ffprobe', ['-show_streams', '-of', 'json', movie]));
  if (stream.profile !== '4444' || stream.r_frame_rate !== `${fps}/1` || Number(stream.nb_frames) !== frameCount
    || stream.width !== width || stream.height !== height) {
    throw new Error('Unexpected MOV dimensions, duration or codec. Check the FFmpeg installation.');
  }
  const alpha = (file, input) => run('ffmpeg', [
    '-i',
    file,
    '-frames:v',
    '1',
    '-vf',
    'alphaextract',
    '-pix_fmt',
    'gray',
    '-f',
    'rawvideo',
    '-',
  ], input);
  const source = alpha('pipe:0', first);
  const decoded = alpha(movie);
  if (!decoded.includes(0) || !decoded.some(a => a > 0 && a < 255)
    || decoded.length !== source.length || !decoded.every((a, i) => Math.abs(a - source[i]) <= 2)) {
    throw new Error('The MOV failed the transparency check. Verify FFmpeg supports ProRes 4444 alpha.');
  }
  return {
    width,
    height,
    frameCount,
    alphaLevels: new Set(decoded).size,
  };
}

async function encode(movie, frames, signal) {
  const encoder = spawn('ffmpeg', [
    '-nostdin',
    '-v',
    'error',
    '-n',
    '-f',
    'image2pipe',
    '-framerate',
    String(fps),
    '-c:v',
    'png',
    '-i',
    'pipe:0',
    '-vf',
    'scale=out_color_matrix=bt709,format=yuva444p10le',
    '-c:v',
    'prores_ks',
    '-profile:v',
    '4444',
    '-alpha_bits',
    '16',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    movie,
  ], {
    windowsHide: true,
    signal,
    stdio: ['pipe', 'ignore', 'pipe'],
  });
  let log = '';
  encoder.stderr.on('data', chunk => log = (log + chunk).slice(-500));
  const finished = once(encoder, 'close');
  try {
    const [[code]] = await Promise.all([
      finished,
      pipeline(frames, encoder.stdin, { signal }),
    ]);
    if (code !== 0) {
      throw new Error('FFmpeg could not finish the movie.');
    }
  } catch (error) {
    encoder.kill();
    await finished.catch(() => {});
    throw log
      ? new Error(`FFmpeg failed. ${log}`)
      : error;
  }
}

// The proof supplies its own intercepted Helix data and extra seek checks.
// Editor renders only need a prepared snapshot and in-memory image responses.
export async function renderMovie(movie, {
  config,
  images,
  example,
  check,
  scale = config?.exportScale ?? 1,
  signal = new AbortController().signal,
  progress = () => {},
}) {
  progress('Preparing renderer');
  run('ffmpeg', ['-version']);
  run('ffprobe', ['-version']);
  const assets = await buildFixture();
  for (const [url, response] of images) {
    assets.set(url, response);
  }
  signal.throwIfAborted();
  const browser = await chromium.launch({
    args: ['--disable-gpu', '--disable-partial-raster'],
  });
  const abort = () => browser.close().catch(() => {});
  signal.addEventListener('abort', abort, { once: true });
  try {
    signal.throwIfAborted();
    const page = await browser.newPage({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: scale,
    });
    await openFixture(page, assets);
    progress('Decoding images and measuring the message');
    const snapshot = example
      ? await example(page)
      : config;
    const frameCount = snapshot.durationSeconds * fps;
    const clip = await page.evaluate(data => window.prepareCapture(data), snapshot);
    // Measure and round in CSS pixels once. Chromium rasterizes the same
    // rectangle at device density, including text and translucent edges.
    const width = clip.width * scale;
    const height = clip.height * scale;
    if (width * height > 3840 * 2160) {
      throw new Error('Output exceeds 8.3 megapixels per frame. Reduce export scale or remove badges.');
    }
    let png;
    async function render(frame) {
      signal.throwIfAborted();
      const changed = await page.evaluate(index => window.seek(index), frame);
      // Reuse the PNG during holds. The encoder still receives all 60 samples per second.
      if (changed || !png) {
        png = await page.screenshot({ clip, omitBackground: true, scale: 'device' });
      }
      return png;
    }
    const first = await render(0);
    const checkFrame = await check?.(render, first);
    async function* frames() {
      for (let frame = 0; frame < frameCount; frame++) {
        const image = await render(frame);
        checkFrame?.(frame, image);
        if (frame % 12 === 0) {
          progress('Rendering', frame, frameCount);
        }
        yield image;
      }
    }
    await encode(movie, frames(), signal);
    progress('Checking duration and transparency', frameCount, frameCount);
    return verify(movie, first, frameCount, width, height);
  } finally {
    signal.removeEventListener('abort', abort);
    await browser.close();
  }
}

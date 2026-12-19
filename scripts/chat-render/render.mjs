import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { buildFixture, helix, openFixture, origin, response } from './fixture.mjs';
import { fps, loopAtFrame } from './timing.mjs';

const output = resolve('artifacts/chat-render');
const frameCount = 21 * fps;
mkdirSync(output, { recursive: true });
const work = mkdtempSync(join(output, 'frames-'));

function ffmpeg(...args) {
  execFileSync('ffmpeg', [
    '-nostdin',
    '-v',
    'error',
    '-y',
    ...args,
  ], { stdio: 'inherit' });
}

function decode(file, name, assets) {
  const probe = JSON.parse(execFileSync('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'stream=time_base:frame=pts,duration',
    '-of',
    'json',
    file,
  ]));
  // Decode one pass including disposal/blending, with no CFR conversion.
  ffmpeg('-ignore_loop', '1', '-i', file, '-fps_mode', 'passthrough', '-start_number', '0', join(work, `${name}-%d.png`));
  const at = loopAtFrame(probe);
  const urls = probe.frames.map((_, i) => {
    const path = `${name}-${i}.png`;
    const url = `${origin}/${path}`;
    assets.set(url, {
      path: join(work, path),
    });
    return url;
  });
  return frame => urls[at(frame)];
}

async function prepare(page) {
  const assets = await buildFixture();
  const avatar = decode('public/toastys/raid-bot.png', 'avatar', assets);
  const emote = decode('public/emotes/bamboe1Raid.gif', 'emote', assets);
  const user = { id: 'raid-bot', login: 'raidtoasty', display_name: 'RaidToasty' };
  const raid = {
    id: 'raid',
    name: 'bamboe1Raid',
    format: ['static', 'animated'],
  };
  assets.set(`${helix}/users?login=raidtoasty`, response(user));
  assets.set(`${helix}/chat/color?user_id=raid-bot`, response({ color: '#62E4CD' }));
  assets.set(`${helix}/chat/emotes?broadcaster_id=42`, response(raid));
  for (const path of ['emotes/global', 'badges/global', 'badges?broadcaster_id=42']) {
    assets.set(`${helix}/chat/${path}`, response());
  }
  assets.set(`${origin}/v1/avatars/raid-bot/metadata`, {
    json: { avatarVersion: '1' },
  });
  assets.set(`${origin}/avatars/raid-bot.png?v=1`, assets.get(avatar(0)));
  assets.set('https://static-cdn.jtvnw.net/emoticons/v2/raid/default/dark/2.0', assets.get(emote(0)));
  page.on('pageerror', error => console.error(error));
  await openFixture(page, assets);
  await page.evaluate(async () => {
    const user = await window.chat.resolveChatUser('RaidToasty');
    const catalog = await window.chat.loadChatCatalog();
    const text = 'Ich hab schon „GG“ in den Chat getippt bamboe1Raid und dann kommst du mit einem Lebenspunkt um die Ecke, weichst der letzten Granate aus und schaffst es noch zum Ausgang. Bitte sag mir, dass das jemand geclippt hat!';
    const { message, warnings } = await window.chat.prepareChatMessage(user, catalog, text);
    if (warnings.length) {
      throw new Error(warnings.join(' '));
    }
    await window.mountFixture(message);
  });
  await page.waitForFunction(() => document.querySelector('.chat-message > img')?.style.opacity === '1');
  const clip = await page.evaluate(async () => {
    const card = document.querySelector('.chat-message');
    const [avatar, emote] = card.querySelectorAll('img');
    await Promise.all([
      avatar.decode(),
      emote.decode(),
      document.fonts.ready,
    ]);
    const scroll = card.getAnimations({ subtree: true }).find(a => a.animationName === 'message-content-scroll-up');
    if (!scroll || emote.alt !== 'bamboe1Raid') {
      throw new Error('Expected the scrolling chat message with a parsed Twitch emote');
    }
    scroll.pause();
    await scroll.ready;
    const text = scroll.effect.target;
    const kernel = document.querySelector('#subpixel feConvolveMatrix');
    window.seek = async ({ time, avatarUrl, emoteUrl }) => {
      scroll.currentTime = time;
      // Chromium can re-rasterize a composited transform differently after
      // an idle seek. Paint at an integral device pixel and interpolate the
      // remaining upward shift between adjacent rows, using the CSS position.
      const y = new DOMMatrix(getComputedStyle(text).transform).m42 * devicePixelRatio;
      const fraction = Math.ceil(y) - y;
      text.style.translate = `0 ${fraction / devicePixelRatio}px`;
      kernel.setAttribute('kernelMatrix', `${fraction} ${1 - fraction}`);
      if (avatar.src !== avatarUrl) {
        avatar.src = avatarUrl;
      }
      if (emote.src !== emoteUrl) {
        emote.src = emoteUrl;
      }
      await Promise.all([
        avatar.decode(),
        emote.decode(),
      ]);
    };
    const box = card.getBoundingClientRect();
    const image = avatar.getBoundingClientRect();
    const x = Math.floor(Math.min(box.x, image.x));
    const y = Math.floor(Math.min(box.y, image.y));
    return {
      x,
      y,
      width: Math.ceil(box.right) - x,
      height: Math.ceil(box.bottom) - y,
    };
  });
  console.info('CSS bounds', clip);
  return async (frame) => {
    await page.evaluate(state => window.seek(state), {
      time: frame * 1000 / fps,
      avatarUrl: avatar(frame),
      emoteUrl: emote(frame),
    });
    return page.screenshot({ clip, omitBackground: true });
  };
}

async function capture() {
  const browser = await chromium.launch({
    args: ['--disable-gpu', '--disable-partial-raster'],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 800, height: 100 },
      deviceScaleFactor: 2,
    });
    const render = await prepare(page);
    // Revisit a moving frame after a backward seek and a wall-clock delay.
    const opening = await render(0);
    const sample = await render(363);
    await render(1200);
    await new Promise(resolve => setTimeout(resolve, 4000));
    assert.ok(opening.equals(await render(0)), 'Opening pixels changed after a delay');
    assert.ok(sample.equals(await render(363)), 'Seeking changed pixels at the same timestamp');
    // Both images hold across frames 301–302. Only the subpixel scroll moves.
    assert.ok(!(await render(301)).equals(await render(302)), 'Scroll rounded to whole pixels');
    for (let frame = 0; frame < frameCount; frame++) {
      const png = await render(frame);
      if (frame === 92) {
        assert.ok(opening.equals(png), 'The GIF did not return to its opening frame');
      }
      if (frame === 363) {
        assert.ok(sample.equals(png), 'Sequential and out-of-order captures differ');
      }
      writeFileSync(join(work, `frame-${frame}.png`), png);
      if (frame % (5 * fps) === 0) {
        console.info(`Captured frame ${frame}/${frameCount}`);
      }
    }
  } finally {
    await browser.close();
  }
}

function verify(movie) {
  const { streams: [stream] } = JSON.parse(execFileSync('ffprobe', [
    '-v',
    'error',
    '-show_streams',
    '-of',
    'json',
    movie,
  ]));
  assert.equal(stream.profile, '4444');
  assert.equal(stream.r_frame_rate, `${fps}/1`);
  assert.equal(Number(stream.nb_frames), frameCount);
  const alpha = file => execFileSync('ffmpeg', [
    '-v',
    'error',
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
  ]);
  const source = alpha(join(work, 'frame-0.png'));
  const decoded = alpha(movie);
  assert.equal(decoded.length, source.length);
  assert.ok(decoded.includes(0) && decoded.includes(255), 'Expected transparent and opaque pixels');
  assert.ok(new Set(decoded).size > 32, 'Expected intermediate alpha values at antialiased edges');
  assert.ok(decoded.every((a, i) => Math.abs(a - source[i]) <= 2), 'Alpha changed during encoding');
  console.info(`Verified ${stream.width}×${stream.height} ${stream.pix_fmt}, ${new Set(decoded).size} alpha levels`);
}

try {
  await capture();
  const movie = join(output, 'chat.mov');
  ffmpeg(
    '-framerate',
    String(fps),
    '-i',
    join(work, 'frame-%d.png'),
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
  );
  verify(movie);
  console.info(movie);
} finally {
  rmSync(work, { recursive: true, force: true });
}

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { it } from 'node:test';
import { chromium } from 'playwright-core';
import { buildFixture, helix, openFixture, origin } from './fixture.mjs';
import { emote, mockAssets } from './mock-assets.mjs';
import { renderMiddleware } from './plugin.mjs';

it('downloads repeatable transparent MOVs with the same animation timing at 1× and 2×', { timeout: 600000 }, async (t) => {
  const assets = mockAssets(await buildFixture(true));
  assets.get(`${helix}/chat/emotes?broadcaster_id=42`).json.data.push({
    id: 'clap',
    name: 'bamboe1Clap',
    format: ['animated'],
    scale: ['3.0'],
    theme_mode: ['dark'],
  });
  assets.set(emote('clap'), { path: 'public/emotes/bamboe1Clap.gif' });
  let fail = true;
  const requests = [];
  const render = renderMiddleware(origin, async (url) => {
    if (fail && url === emote('raid')) {
      throw new Error('Image offline');
    }
    requests.push(url);
    return readFile(assets.get(url).path);
  });
  const server = createServer(render);
  t.after(() => render.dispose());
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  await openFixture(page, assets, '/chat-editor', base);
  await page.route(`${base}/__chat-render**`, route => route.continue());
  await page.getByLabel('Twitch username').fill('toasty');
  await page.getByLabel('Maximum width').fill('480');
  await page.getByLabel('Duration').fill('16');
  await page.getByLabel('Message', { exact: true }).fill('😂 haha wie lustig LUL wasn save bamboe1Derp bamboe1Raid bamboe1Clap und dann kommst du mit einem Lebenspunkt um die Ecke und schaffst es noch zum Ausgang! bamboe1Raid bamboe1Clap');
  for (const name of [/Gold/, /Bread/]) {
    await page.getByRole('button', { name }).click();
  }
  await page.getByLabel('Pause text scroll').waitFor();
  const crops = await page.locator('.chat-message').evaluate((card) => {
    const bounds = card.parentElement.getBoundingClientRect();
    return ['> img', 'img[alt="bamboe1Raid"]', 'img[alt="bamboe1Clap"]'].map((selector) => {
      const box = card.querySelector(`:scope ${selector}`).getBoundingClientRect();
      return [
        box.width,
        box.height,
        box.x - bounds.x,
        box.y - bounds.y,
      ].map(Math.round);
    });
  });
  await page.getByLabel('Text scroll', { exact: true }).fill('10');
  assert.equal(await page.locator('.chat-message span img').count(), 6);
  await page.getByText('Render video').click();
  await page.getByText(/Image offline/).waitFor();
  const link = page.getByText('Download MOV');
  assert.equal(await link.count(), 0);
  fail = false;

  async function download(action) {
    requests.length = 0;
    await page.getByText(action).click();
    await link.or(page.getByText('Retry render')).first().waitFor({ timeout: 180000 });
    assert.ok(await link.isVisible(), await page.locator('main').textContent());
    assert.equal(requests.length, 7);
    assert.equal(new Set(requests).size, 7);
    const pending = page.waitForEvent('download');
    await link.click();
    return pending;
  }

  const first = await download('Retry render');
  await mkdir('artifacts/chat-render', { recursive: true });
  const path = resolve('artifacts/chat-render', first.suggestedFilename());
  await first.saveAs(path);
  function checkAnimation(file, scale) {
    // Both GIFs move during the text hold. Check the first Raid loop,
    // the APNG transition and the start of scrolling in a text-only crop.
    const text = [110, 36, 110, 31];
    for (const [index, bounds] of [...crops, text].entries()) {
      const crop = bounds.map(value => value * scale).join(':');
      const hashes = execFileSync('ffmpeg', [
        '-v',
        'error',
        '-i',
        file,
        '-frames:v',
        '303',
        '-vf',
        `crop=${crop}`,
        '-f',
        'framemd5',
        '-',
      ], { encoding: 'utf8' }).trim().split('\n').filter(line => !line.startsWith('#')).map(line => line.split(',').at(-1));
      if (index === 0) {
        assert.equal(hashes[0], hashes[299]);
        assert.notEqual(hashes[299], hashes[300]);
      } else if (index === 3) {
        assert.equal(hashes[0], hashes[300]);
        assert.notEqual(hashes[300], hashes[301]);
        assert.notEqual(hashes[301], hashes[302]);
      } else {
        assert.ok(new Set(hashes.slice(0, 60)).size > 1, `Frozen emote in ${crop}`);
        if (index === 1) {
          assert.equal(hashes[0], hashes[3]);
          assert.notEqual(hashes[3], hashes[4]);
          assert.equal(hashes[0], hashes[92]);
        }
      }
    }
  }
  await page.getByText('Video ready · 480 × 68 px').waitFor();
  checkAnimation(path, 1);
  const hash = file => execFileSync('ffmpeg', [
    '-v',
    'error',
    '-i',
    file,
    '-pix_fmt',
    'rgba',
    '-f',
    'hash',
    '-',
  ], { encoding: 'utf8' });
  const expected = hash(path);
  console.info(path, expected);
  const second = await download('Render again');
  assert.notEqual(first.suggestedFilename(), second.suggestedFilename());
  assert.equal(hash(await second.path()), expected);
  await page.getByLabel('Export scale').selectOption('2');
  assert.equal(await link.count(), 0);
  await page.getByText('MOV 960 × 136 px').waitFor();
  const dense = await download('Render video');
  await page.getByText('Video ready · 960 × 136 px').waitFor();
  const densePath = resolve('artifacts/chat-render', dense.suggestedFilename());
  await dense.saveAs(densePath);
  console.info(densePath);
  checkAnimation(densePath, 2);
  await page.getByLabel('Message', { exact: true }).fill('new text');
  assert.equal(await link.count(), 0);
});

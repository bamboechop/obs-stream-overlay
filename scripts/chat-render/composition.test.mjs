/* eslint-disable test/no-import-node-test -- Uses the built-in Node runner, without Vitest. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, it } from 'node:test';
import { chromium } from 'playwright-core';
import { buildFixture, helix, openFixture, origin, response } from './fixture.mjs';
import { avatar, badge, emote, mockAssets } from './mock-assets.mjs';

let browser;
let fixture;
before(async () => {
  fixture = await buildFixture(true);
  browser = await chromium.launch();
});
after(async () => browser?.close());

async function setup(t, configure = () => {}, path, deviceScaleFactor = 1) {
  const assets = mockAssets(fixture);
  configure(assets);
  const page = await browser.newPage({ deviceScaleFactor });
  t.after(() => page.close());
  const requests = [];
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('websocket', socket => errors.push(socket.url()));
  t.after(() => assert.deepEqual(errors, []));
  page.on('request', request => requests.push(request));
  await openFixture(page, assets, path);
  return { page, requests };
}

it('resolves a typed login with the existing auth and shares ordered assets with the Vue renderer', async (t) => {
  const { page, requests } = await setup(t);
  const text = '😂 haha wie lustig LUL\nwasn save bamboe1Derp  bamboe1Raid\tLUL LULZ aLUL lul /LUL';
  const result = await page.evaluate(async (text) => {
    const { resolveChatUser, loadChatCatalog, searchBadges, prepareChatMessage } = window.chat;
    const user = await resolveChatUser('  @ToAsTy ');
    const catalog = await loadChatCatalog();
    await loadChatCatalog();
    const found = searchBadges(catalog, '  GLOBAL supporter gOlD ');
    const selected = [
      'channel:subscriber:1',
      found[0].key,
      'global:subscriber:1',
      found[0].key,
    ];
    const prepared = await prepareChatMessage(user, catalog, text, selected);
    await window.mountFixture(JSON.parse(JSON.stringify(prepared.message)), 673, prepared.emoteAssets);
    return { user, found, prepared };
  }, text);
  assert.deepEqual(result.user, {
    userId: '123',
    userName: 'toasty',
    displayName: 'Toasty',
    color: '#AABBCC',
    avatarUrl: avatar,
  });
  assert.equal(result.found.length, 1);
  assert.deepEqual(result.prepared.warnings, []);
  assert.deepEqual(result.prepared.emoteAssets.map(asset => asset.animated), [false, false, true]);
  assert.equal(await page.locator('.chat-message > img').getAttribute('src'), avatar);
  assert.deepEqual(await page.locator('header img').evaluateAll(images => images.map(img => img.alt)), [
    'Bread supporter',
    'Gold supporter',
    'Silver supporter',
  ]);
  const rendered = await page.locator('.word-wrap-break-word').evaluate(async (span) => {
    const images = [
      ...span.querySelectorAll('img'),
    ];
    await Promise.all(images.map(img => img.decode()));
    return {
      text: [...span.childNodes].map(node => node.alt ?? node.textContent).join(''),
      urls: images.map(img => img.src),
    };
  });
  assert.equal(rendered.text, text);
  assert.deepEqual(rendered.urls, [
    emote('25'),
    emote('derp'),
    emote('raid'),
    emote('25'),
  ]);
  const api = requests.filter(req => req.url().startsWith(helix));
  assert.equal(api.length, 6);
  assert.ok(api.every(req => req.headers().authorization === 'Bearer fixture' && req.headers()['client-id'] === 'fixture'));
  assert.equal(requests.filter(req => req.url().endsWith('/metadata')).length, 1);
});

it('uses the largest supported variant and rejects a still returned for an animated emote', async (t) => {
  const url = 'https://static-cdn.jtvnw.net/emoticons/v2/raid/animated/light/2.0';
  const { page } = await setup(t, (assets) => {
    const raid = assets.get(`${helix}/chat/emotes?broadcaster_id=42`).json.data[1];
    raid.scale = ['2.0', '1.0'];
    raid.theme_mode = ['light'];
    assets.set(url, { path: 'public/emotes/bamboe1Derp.png' });
  });
  await assert.rejects(page.evaluate(async () => {
    const user = await window.chat.resolveChatUser('toasty');
    const catalog = await window.chat.loadChatCatalog();
    const prepared = await window.chat.prepareChatMessage(user, catalog, 'bamboe1Raid');
    return window.prepareCapture({ ...prepared, maxWidth: 480 });
  }), /Expected an animated emote/);
});

it('captures the same wrapped lines, images and scroll positions at every device density', async (t) => {
  let baseline;
  for (const scale of [1, 2, 3, 4]) {
    const { page } = await setup(t, undefined, undefined, scale);
    const { clip, layout } = await page.evaluate(async () => {
      const user = await window.chat.resolveChatUser('toasty');
      const catalog = await window.chat.loadChatCatalog();
      const text = 'hello LUL bamboe1Raid wrapped words '.repeat(6);
      const prepared = await window.chat.prepareChatMessage(user, catalog, text, ['global:subscriber:1']);
      const clip = await window.prepareCapture({ ...prepared, maxWidth: 481 });
      const content = document.querySelector('.word-wrap-break-word');
      const lines = document.createRange();
      lines.selectNodeContents(content);
      const boxes = [
        ...lines.getClientRects(),
        ...Array.from(document.images, img => img.getBoundingClientRect()),
      ];
      const positions = [];
      for (const frame of [0, 300, 301, 600, 900, 1200]) {
        await window.seek(frame);
        positions.push(new DOMMatrix(getComputedStyle(content).transform).m42);
      }
      return {
        clip,
        layout: {
          boxes: boxes.map(box => box.toJSON()),
          positions,
        },
      };
    });
    assert.deepEqual(clip, { x: 0, y: 0, width: 481, height: 68 });
    assert.ok(layout.positions[2] < 0);
    baseline ??= layout;
    assert.deepEqual(layout, baseline);
    const png = await page.screenshot({ clip, omitBackground: true });
    assert.equal(png.readUInt32BE(16), 481 * scale);
    assert.equal(png.readUInt32BE(20), 68 * scale);
    await page.close();
  }
});

it('distinguishes unknown logins from failed lookups and falls back on missing color and avatar', async (t) => {
  const { page } = await setup(t, (assets) => {
    assets.set(`${helix}/users?login=unknown`, response());
    assets.set(`${helix}/chat/color?user_id=123`, response({ color: '' }));
    assets.delete(avatar);
    assets.set(`${origin}/avatars/default.png`, { path: 'public/emotes/bamboe1Derp.png' });
  });
  assert.equal(await page.evaluate(() => window.chat.resolveChatUser('')), undefined);
  assert.equal(await page.evaluate(() => window.chat.resolveChatUser('unknown')), undefined);
  await assert.rejects(page.evaluate(() => window.chat.resolveChatUser('offline')));
  const user = await page.evaluate(() => window.chat.resolveChatUser('toasty'));
  assert.equal(user.color, '#007896');
  assert.equal(user.avatarUrl, `${origin}/avatars/default.png`);
});

it('reuses previews during edits, retries broken images and only shows the requested versions', async (t) => {
  const { page, requests } = await setup(t, assets => assets.delete(emote('raid')));
  const first = await page.evaluate(async () => {
    const user = await window.chat.resolveChatUser('toasty');
    const catalog = await window.chat.loadChatCatalog();
    window.compose = keys => window.chat.prepareChatMessage(user, catalog, 'LUL bamboe1Raid', keys);
    return window.compose();
  });
  assert.deepEqual(first.message.userBadges, {});
  assert.deepEqual(first.message.emotes, {
    25: ['0-2'],
  });
  assert.equal(first.warnings.length, 1);
  await page.route(emote('raid'), route => route.fulfill({ path: 'public/emotes/bamboe1Raid.gif' }));
  const results = await page.evaluate(async () => {
    const keys = ['global:subscriber:1', 'channel:subscriber:1'];
    const before = await window.compose(keys);
    const after = await window.compose(keys.reverse());
    return [before, after];
  });
  assert.deepEqual(results[0].warnings, []);
  assert.equal(results[0].emoteAssets.length, 2);
  assert.deepEqual(Object.keys(results[0].message.userBadges), ['global:subscriber:1', 'channel:subscriber:1']);
  assert.deepEqual(Object.keys(results[1].message.userBadges), ['channel:subscriber:1', 'global:subscriber:1']);
  assert.equal(requests.filter(req => req.url() === emote('25')).length, 1);
  assert.equal(requests.filter(req => req.url() === emote('raid')).length, 2);
  assert.equal(requests.filter(req => req.url() === badge('2', 'Gold').image_url_4x).length, 0);
});

it('still resolves the avatar for live chat messages without a prepared URL', async (t) => {
  const { page, requests } = await setup(t);
  await page.evaluate(() => window.mountFixture({
    availableBadges: {},
    channel: 'bamboechop',
    color: '#007896',
    displayName: 'Toasty',
    msgType: 'chat',
    show: true,
    text: 'Live message',
    userId: '123',
    userImage: '',
    viewerCount: 0,
  }));
  await page.waitForFunction(url => document.querySelector('.chat-message > img')?.src === url, avatar);
  assert.equal(requests.filter(req => req.url().endsWith('/metadata')).length, 1);
});

it('keeps working sources and original text when catalogs or images fail', async (t) => {
  const { page } = await setup(t, (assets) => {
    assets.delete(`${helix}/chat/color?user_id=123`);
    assets.delete(`${origin}/v1/avatars/123/metadata`);
    assets.delete(`${helix}/chat/emotes/global`);
    assets.delete(`${helix}/chat/badges?broadcaster_id=42`);
    assets.delete(badge('2', 'Gold').image_url_4x);
    assets.delete(emote('raid'));
  });
  const result = await page.evaluate(async () => {
    const user = await window.chat.resolveChatUser('toasty');
    const catalog = await window.chat.loadChatCatalog();
    const prepared = await window.chat.prepareChatMessage(user, catalog, 'LUL bamboe1Raid bamboe1Derp', [
      'global:subscriber:2',
      'channel:subscriber:1',
      'global:subscriber:1',
    ]);
    await window.mountFixture(prepared.message, 673, prepared.emoteAssets);
    return prepared;
  });
  assert.equal(result.message.avatarUrl, null);
  assert.equal(result.message.color, '#007896');
  assert.deepEqual(result.message.userBadges, { 'global:subscriber:1': '1' });
  assert.equal(result.warnings.length, 6);
  assert.equal(await page.locator('.chat-message > img').getAttribute('src'), null);
  assert.equal(await page.locator('.word-wrap-break-word').textContent(), 'LUL bamboe1Raid ');
  assert.equal(await page.locator('.word-wrap-break-word img').getAttribute('src'), emote('derp'));
});

it('edits a single message, pages and orders badge versions, and saves the ready configuration', async (t) => {
  const { page } = await setup(t, (assets) => {
    const background = '/modern/game-backgrounds/trackmania.jpg';
    assets.set(origin + background, { path: `public${background}` });
    assets.get(`${helix}/chat/badges/global`).json.data.push({
      set_id: 'bits',
      versions: Array.from({ length: 300 }, (_, i) => badge(String(i), 'Silver')),
    });
  }, '/chat-editor');
  page.setDefaultTimeout(5000);
  await page.getByLabel('Twitch username').fill('@ToAsTy');
  await page.getByLabel('Message', { exact: true }).fill('😂 haha wie lustig LUL wasn save bamboe1Derp bamboe1Raid');
  await page.getByText('Ready to render').waitFor();
  await page.getByText('1–6 of 303 badges').waitFor();
  await page.getByLabel('Next badges').click();
  await page.getByText('7–12 of 303 badges').waitFor();
  await page.getByLabel('Search badges').fill('subscriber gold');
  await page.getByRole('button', { name: /Gold/ }).click();
  await page.getByLabel('Search badges').fill('');
  await page.getByLabel('Badge source').selectOption('channel');
  await page.getByRole('button', { name: /Bread/ }).click();
  await page.getByLabel('Move channel:subscriber:1 up').click();
  await page.getByLabel('Badge source').selectOption('');
  await page.getByLabel('Maximum width').fill('320');
  await page.getByLabel('Duration').fill('12');
  await page.getByLabel('Pause text scroll').waitFor();
  const card = page.locator('.chat-message');
  await page.getByLabel('Gameplay background').click();
  await page.getByLabel('Custom background color').fill('#ffff00');
  assert.equal(await card.evaluate(el => getComputedStyle(el.closest('ul').parentElement).backgroundColor), 'rgb(255, 255, 0)');
  assert.equal((await card.boundingBox()).width, 305);
  assert.equal(await card.locator('header img').first().getAttribute('alt'), 'Bread supporter');
  assert.equal(await card.locator('span img').count(), 3);
  assert.equal(await card.locator('> img').getAttribute('src'), avatar);
  await page.getByLabel('Text scroll', { exact: true }).fill('10');
  await page.getByLabel('Play text scroll').waitFor();
  const scale = page.getByLabel('Export scale');
  assert.equal(await scale.inputValue(), '1');
  await page.getByText('MOV 320 × 68 px').waitFor();
  await scale.selectOption('4');
  await page.getByText('MOV 1280 × 272 px').waitFor();
  assert.equal((await card.boundingBox()).width, 305);
  assert.ok(await card.locator('.word-wrap-break-word').evaluate(el => new DOMMatrix(getComputedStyle(el).transform).m42 < 0));
  await page.getByLabel('Play text scroll').click();
  const save = page.getByRole('button', { name: 'Save render config' });
  const pending = page.waitForEvent('download');
  await save.click();
  const download = await pending;
  const config = JSON.parse(await readFile(await download.path(), 'utf8'));
  assert.equal(config.maxWidth, 320);
  assert.equal(config.exportScale, 4);
  assert.equal(config.durationSeconds, 12);
  assert.equal(config.fps, 60);
  assert.equal(config.message.avatarUrl, avatar);
  assert.ok(!JSON.stringify(config).includes('#ffff00'));
  assert.deepEqual(Object.keys(config.message.userBadges), ['channel:subscriber:1', 'global:subscriber:2']);
  assert.deepEqual(config.emoteAssets.map(asset => asset.animated), [false, false, true]);
  await page.getByLabel('Remove channel:subscriber:1').click();
  await page.getByLabel('Maximum width').fill('940');
  await page.getByText('Ready to render').waitFor();
  assert.equal(await card.locator('header img').count(), 1);
  assert.equal(await card.evaluate(el => el.getAnimations({ subtree: true }).length), 0);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.locator('main').evaluate(el => el.scrollTo(0, el.scrollHeight));
  assert.equal(await page.locator('main').evaluate(el => el.scrollWidth <= el.clientWidth), true);
  await page.getByLabel('Duration').fill('0');
  assert.ok(await save.isDisabled());
  await page.getByLabel('Duration').fill('20');
  await page.getByLabel('Maximum width').fill('');
  assert.ok(await save.isDisabled());
});

it('truncates long badge names and campaign keys inside the sidebar', async (t) => {
  const campaign = 'campaign-37084588-4ba9dbc9-49d3-4629-8434-816221ad45ee';
  const title = 'Lebkuchen 2026 · A very long holiday campaign badge name';
  const { page } = await setup(t, (assets) => {
    const [set] = assets.get(`${helix}/chat/badges?broadcaster_id=42`).json.data;
    set.set_id = campaign;
    set.versions[0].title = title;
  }, '/chat-editor');
  const option = page.getByRole('button', { name: title });
  await option.click();
  const order = page.getByLabel('Badge order');
  const remove = order.getByRole('button', { name: /Remove/ });
  const labels = [
    option.getByText(title),
    order.getByText(title),
    order.getByText(`channel:${campaign}:1`),
  ];
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 800 });
    const sidebar = await page.locator('.panel').filter({ has: order }).boundingBox();
    const control = await remove.boundingBox();
    assert.ok(control.x + control.width <= sidebar.x + sidebar.width, `Remove spills out at ${width}px`);
    for (const label of labels) {
      assert.ok(await label.evaluate(el => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis'));
    }
  }
  await remove.click();
  assert.equal(await order.count(), 0);
});

it('keeps the overlay geometry independent of preview size and wraps unbroken text', async (t) => {
  const { page } = await setup(t, undefined, '/chat-editor');
  page.setDefaultTimeout(5000);
  await page.getByLabel('Twitch username').fill('toasty');
  const message = page.getByLabel('Message', { exact: true });
  await message.fill('x'.repeat(240));
  await page.getByLabel('Pause text scroll').waitFor();
  const card = page.locator('.chat-message');
  const layout = () => card.evaluate((el) => {
    const text = el.querySelector('.word-wrap-break-word');
    return [
      el.offsetWidth,
      el.offsetHeight,
      text.clientWidth,
      text.scrollWidth,
    ];
  });
  assert.deepEqual(await layout(), [658, 68, 600, 600]);
  await page.getByLabel('Maximum width').fill('900');
  assert.deepEqual(await layout(), [885, 68, 827, 827]);
  await page.setViewportSize({ width: 390, height: 840 });
  await page.waitForFunction(() => document.querySelector('.chat-message').getBoundingClientRect().width < 390);
  assert.deepEqual(await layout(), [885, 68, 827, 827]);
  await message.fill('LUL');
  await card.locator('img[alt="LUL"]').waitFor();
  assert.ok((await layout())[0] < 200);
  assert.equal(await page.getByLabel('Pause text scroll').count(), 0);
  await message.fill('  ');
  assert.equal(await card.count(), 0);
  assert.ok(await page.getByText('Save render config').isDisabled());
});

it('debounces Twitch username lookups across typing pauses and cancels on clear', async (t) => {
  const { page, requests } = await setup(t, undefined, '/chat-editor');
  page.setDefaultTimeout(5000);
  const username = page.getByLabel('Twitch username');
  await username.clear();
  await page.clock.install({
    time: new Date('2026-01-01T12:00:00Z'),
  });
  await page.clock.pauseAt(new Date('2026-01-01T12:00:01Z'));
  const lookups = () => requests.map(request => request.url()).filter(url => url.startsWith(`${helix}/users?login=`));
  const before = lookups();

  await username.fill('cancel');
  await page.clock.runFor(500);
  await username.clear();
  await page.clock.runFor(1000);
  for (const char of '@ToAsTy') {
    await username.press(char);
    await page.clock.runFor(500);
  }
  assert.deepEqual(lookups(), before);
  assert.ok(await page.getByText('Waiting for typing to stop…').isVisible());
  await page.clock.resume();
  await page.getByText('Ready to render').waitFor();
  assert.deepEqual(lookups(), [...before, `${helix}/users?login=toasty`]);
});

it('discards late lookups, distinguishes unknown users and surfaces image failures', { timeout: 15000 }, async (t) => {
  const { page } = await setup(t, (assets) => {
    assets.set(`${helix}/users?login=unknown`, response());
    assets.delete(emote('raid'));
  }, '/chat-editor');
  page.setDefaultTimeout(5000);
  const username = page.getByLabel('Twitch username');
  const slow = `${helix}/users?login=slow`;
  const pending = Promise.withResolvers();
  await page.route(slow, route => pending.resolve(route));
  await username.fill('slow');
  const route = await pending.promise;
  await username.fill('toasty');
  await page.getByLabel('Message', { exact: true }).fill('bamboe1Raid');
  await page.getByText('Could not load bamboe1Raid. Keeping its text.').waitFor();
  assert.equal(await page.locator('.word-wrap-break-word').textContent(), 'bamboe1Raid');
  await route.fulfill({
    ...response(),
    headers: { 'Access-Control-Allow-Origin': origin },
  });
  await page.getByLabel('Message', { exact: true }).fill('now bamboe1Raid');
  await page.locator('.chat-message').getByText('now bamboe1Raid').waitFor();
  await page.route(emote('raid'), route => route.fulfill({ path: 'public/emotes/bamboe1Raid.gif' }));
  await page.getByText('Retry').click();
  await page.locator('.chat-message img[alt="bamboe1Raid"]').waitFor();
  assert.equal(await page.getByRole('alert').count(), 0);
  await username.fill('unknown');
  await page.getByRole('alert').getByText(/not found/).waitFor();
  assert.ok(await page.getByText('Save render config').isDisabled());
  assert.equal(await page.locator('.chat-message').count(), 0);
});

it('blocks saving during an image check and ignores its result after another edit', { timeout: 15000 }, async (t) => {
  const { page } = await setup(t, undefined, '/chat-editor');
  const pending = Promise.withResolvers();
  await page.route(emote('raid'), route => pending.resolve(route));
  await page.getByLabel('Twitch username').fill('toasty');
  await page.getByText('Ready to render').waitFor();
  const message = page.getByLabel('Message', { exact: true });
  await message.fill('bamboe1Raid');
  const route = await pending.promise;
  assert.ok(await page.getByText('Save render config').isDisabled());
  await message.fill('new text');
  await page.getByText('Ready to render').waitFor();
  await route.abort();
  await page.waitForLoadState('networkidle');
  assert.equal(await page.locator('.word-wrap-break-word').textContent(), 'new text');
  assert.equal(await page.getByRole('alert').count(), 0);
});

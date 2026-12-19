/* eslint-disable test/no-import-node-test -- Uses the built-in Node runner, without Vitest. */
import assert from 'node:assert/strict';
import { after, before, it } from 'node:test';
import { chromium } from 'playwright-core';
import { buildFixture, helix, openFixture, origin, response } from './fixture.mjs';

let browser;
let fixture;
const avatar = `${origin}/avatars/123.png?v=7`;
const emote = id => `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/2.0`;

function badge(id, name) {
  return {
    id,
    title: name,
    description: `${name} supporter`,
    image_url_1x: `${origin}/${name}.png`,
  };
}

before(async () => {
  fixture = await buildFixture();
  browser = await chromium.launch();
});
after(async () => browser?.close());

async function setup(t, configure = () => {}) {
  const assets = new Map(fixture);
  assets.set(`${helix}/users?login=toasty`, response({ id: '123', login: 'toasty', display_name: 'Toasty' }));
  assets.set(`${helix}/chat/color?user_id=123`, response({ color: '#AABBCC' }));
  assets.set(`${origin}/v1/avatars/123/metadata`, {
    json: { avatarVersion: '7' },
  });
  assets.set(avatar, { path: 'public/toastys/raid-bot.png' });
  assets.set(`${helix}/chat/badges/global`, response({
    set_id: 'subscriber',
    versions: [
      badge('1', 'Silver'),
      badge('2', 'Gold'),
    ],
  }));
  assets.set(`${helix}/chat/badges?broadcaster_id=42`, response({
    set_id: 'subscriber',
    versions: [
      badge('1', 'Bread'),
    ],
  }));
  for (const name of ['Silver', 'Gold', 'Bread']) {
    assets.set(`${origin}/${name}.png`, { path: 'public/emotes/bamboe1Butter.png' });
  }
  assets.set(`${helix}/chat/emotes/global`, response(
    {
      id: '25',
      name: 'LUL',
      format: ['static'],
    },
    {
      id: 'old',
      name: 'bamboe1Derp',
      format: ['static'],
    },
  ));
  assets.set(`${helix}/chat/emotes?broadcaster_id=42`, response(
    {
      id: 'derp',
      name: 'bamboe1Derp',
      format: ['static'],
    },
    {
      id: 'raid',
      name: 'bamboe1Raid',
      format: ['static', 'animated'],
    },
  ));
  assets.set(emote('25'), { path: 'public/emotes/bamboe1KEKW.png' });
  assets.set(emote('derp'), { path: 'public/emotes/bamboe1Derp.png' });
  assets.set(emote('raid'), { path: 'public/emotes/bamboe1Raid.gif' });
  configure(assets);
  const page = await browser.newPage();
  t.after(() => page.close());
  const requests = [];
  page.on('request', request => requests.push(request));
  await openFixture(page, assets);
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
    await window.mountFixture(JSON.parse(JSON.stringify(prepared.message)));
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
  assert.equal(requests.filter(req => req.url().endsWith('Gold.png')).length, 0);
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
    assets.delete(`${origin}/Gold.png`);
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
    await window.mountFixture(prepared.message);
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

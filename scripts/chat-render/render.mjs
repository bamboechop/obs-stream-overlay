import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { helix, origin, response } from './fixture.mjs';
import { emote, emoteResponse } from './mock-assets.mjs';
import { renderMovie } from './movie.mjs';
import { fps } from './timing.mjs';

const output = resolve('artifacts/chat-render');
mkdirSync(output, { recursive: true });

const images = new Map([
  [
    `${helix}/users?login=raidtoasty`,
    response({ id: 'raid-bot', login: 'raidtoasty', display_name: 'RaidToasty' }),
  ],
  [
    `${helix}/chat/color?user_id=raid-bot`,
    response({ color: '#62E4CD' }),
  ],
  [
    `${helix}/chat/emotes?broadcaster_id=42`,
    emoteResponse({
      id: 'raid',
      name: 'bamboe1Raid',
      format: ['static', 'animated'],
    }),
  ],
  [
    `${origin}/v1/avatars/raid-bot/metadata`,
    {
      json: { avatarVersion: '1' },
    },
  ],
  [
    `${origin}/avatars/raid-bot.png?v=1`,
    { path: 'public/toastys/raid-bot.png' },
  ],
  [
    emote('raid'),
    { path: 'public/emotes/bamboe1Raid.gif' },
  ],
]);
for (const path of ['emotes/global', 'badges/global', 'badges?broadcaster_id=42']) {
  images.set(`${helix}/chat/${path}`, response());
}

async function example(page) {
  return page.evaluate(async () => {
    const user = await window.chat.resolveChatUser('RaidToasty');
    const catalog = await window.chat.loadChatCatalog();
    const text = 'Ich hab schon „GG“ in den Chat getippt bamboe1Raid und dann kommst du mit einem Lebenspunkt um die Ecke, weichst der letzten Granate aus und schaffst es noch zum Ausgang. Bitte sag mir, dass das jemand geclippt hat!';
    const prepared = await window.chat.prepareChatMessage(user, catalog, text);
    if (prepared.warnings.length) {
      throw new Error(prepared.warnings.join(' '));
    }
    return { ...prepared, maxWidth: 673, durationSeconds: 21 };
  });
}

async function check(render, opening) {
  const sample = await render(363);
  await render(1200);
  await new Promise(resolve => setTimeout(resolve, 4000));
  assert.ok(opening.equals(await render(0)), 'Opening pixels changed after a delay');
  assert.ok(sample.equals(await render(363)), 'Seeking changed pixels at the same timestamp');
  assert.ok(!(await render(301)).equals(await render(302)), 'Scroll rounded to whole pixels');
  return (frame, png) => {
    if (frame === 92) {
      assert.ok(opening.equals(png), 'The GIF did not return to its opening frame');
    }
    if (frame === 363) {
      assert.ok(sample.equals(png), 'Sequential and out-of-order captures differ');
    }
  };
}

const movie = resolve(output, `chat-${Date.now()}.mov`);
const result = await renderMovie(movie, {
  images,
  example,
  check,
  scale: 2,
  progress(stage, frame, total) {
    if (frame === undefined || frame % (5 * fps) === 0) {
      console.info(stage, total
        ? `${frame}/${total}`
        : '');
    }
  },
});
console.info(movie, result);

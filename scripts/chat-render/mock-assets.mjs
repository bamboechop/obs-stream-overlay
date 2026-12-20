import { helix, origin, response } from './fixture.mjs';

export const avatar = `${origin}/avatars/123.png?v=7`;
export function emote(id) {
  return `https://static-cdn.jtvnw.net/emoticons/v2/${id}/${['raid', 'clap'].includes(id)
    ? 'animated'
    : 'static'}/dark/3.0`;
}

export function emoteResponse(...items) {
  const result = response(...items.map(item => ({
    scale: ['1.0', '3.0', '2.0'],
    theme_mode: ['light', 'dark'],
    ...item,
  })));
  result.json.template = 'https://static-cdn.jtvnw.net/emoticons/v2/{{id}}/{{format}}/{{theme_mode}}/{{scale}}';
  return result;
}

export function badge(id, name) {
  return {
    id,
    title: name,
    description: `${name} supporter`,
    image_url_1x: `https://static-cdn.jtvnw.net/badges/v1/${name}/1`,
    image_url_4x: `https://static-cdn.jtvnw.net/badges/v1/${name}/3`,
  };
}

export function mockAssets(fixture) {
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
    assets.set(badge('1', name).image_url_4x, { path: 'public/emotes/bamboe1Butter.png' });
  }
  assets.set(`${helix}/chat/emotes/global`, emoteResponse(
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
  assets.set(`${helix}/chat/emotes?broadcaster_id=42`, emoteResponse(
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
  return assets;
}

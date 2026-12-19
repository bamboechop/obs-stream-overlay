import { build } from 'vite';

export const origin = 'https://chat.test';
export const helix = 'https://api.twitch.tv/helix';

export function response(...data) {
  return {
    json: { data },
  };
}

// Build with the application's Vue and Tailwind config but no local .env.
// Playwright intercepts every request, including the mock Helix responses.
export async function buildFixture(includeEditor = false) {
  const input = ['scripts/chat-render/index.html'];
  if (includeEditor) {
    input.push('index.html');
  }
  const { output } = await build({
    envDir: false,
    define: {
      'import.meta.env.VITE_DIE_TOASTEREI_BASE_URL': JSON.stringify(origin),
      'import.meta.env.VITE_TWITCH_CLIENT_ID': JSON.stringify('fixture'),
      'import.meta.env.VITE_TWITCH_BROADCASTER_ID': JSON.stringify('42'),
      'import.meta.env.VITE_TWITCH_BROADCASTER_NAME': JSON.stringify('bamboechop'),
    },
    build: {
      write: false,
      copyPublicDir: false,
      rolldownOptions: { input },
    },
  });
  const assets = new Map();
  for (const file of output) {
    const body = file.type === 'chunk'
      ? file.code
      : file.source;
    const type = file.fileName.split('.').at(-1);
    const contentType = { js: 'text/javascript', css: 'text/css', html: 'text/html' }[type];
    assets.set(`${origin}/${file.fileName}`, { body, contentType });
  }
  const font = '/fonts/GeistMono/GeistMono[wght].ttf';
  assets.set(origin + font, { path: `public${font}` });
  if (includeEditor) {
    assets.set(`${origin}/chat-editor`, assets.get(`${origin}/index.html`));
  }
  return assets;
}

export async function openFixture(page, assets, path = '/scripts/chat-render/index.html', base = origin) {
  await page.route('**/*', (route) => {
    const url = route.request().url().replace(base, origin);
    const response = assets.get(url) ?? assets.get(decodeURI(url));
    if (!response) {
      return route.abort();
    }
    return route.fulfill({
      ...response,
      headers: { 'Access-Control-Allow-Origin': base },
    });
  });
  await page.addInitScript(() => localStorage.setItem('twitch-token', 'fixture'));
  await page.goto(base + path);
}

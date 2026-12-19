import { Buffer } from 'node:buffer';
import { fps } from './timing.mjs';

export function validateConfig(config) {
  const { durationSeconds, maxWidth, exportScale = 1, message, emoteAssets } = config ?? {};
  if (![1, 2, 3, 4].includes(exportScale)) {
    throw new Error('Choose an export scale of 1×, 2×, 3× or 4×.');
  }
  if (config?.fps !== fps || !Number.isInteger(durationSeconds) || durationSeconds < 1 || durationSeconds > 300) {
    throw new Error('Choose a duration between 1 and 300 seconds at 60 fps.');
  }
  if (!Number.isInteger(maxWidth) || maxWidth < 160 || maxWidth > 1920) {
    throw new Error('Choose a maximum width between 160 and 1920 pixels.');
  }
  if (message?.msgType !== 'chat' || !message.text?.trim() || !message.userId || !message.userBadges
    || !message.availableBadges || !Array.isArray(emoteAssets)) {
    throw new Error('Invalid chat snapshot. Prepare the message again.');
  }
}

// The browser sends public asset URLs, never a token. Only fetch the same
// avatar path and Twitch CDN endpoints used by the composition service.
export function assetUrls({ message, emoteAssets }, avatarBase) {
  const urls = new Map();
  if (message.avatarUrl) {
    const base = new URL('avatars/', `${avatarBase.replace(/\/$/u, '')}/`);
    const url = new URL(message.avatarUrl);
    const plain = new URL(url);
    plain.search = '';
    if (!['https:', 'http:'].includes(url.protocol)
      || ![new URL('default.png', base).href, new URL(`${encodeURIComponent(message.userId)}.png`, base).href].includes(plain.href)
      || [
        ...url.searchParams.keys(),
      ].some(key => key !== 'v')) {
      throw new Error('Unexpected avatar URL. Check VITE_DIE_TOASTEREI_BASE_URL and refresh the editor.');
    }
    urls.set(url.href, 'toasty avatar');
  }
  function addTwitchImage(src, folder, label) {
    const url = new URL(src);
    if (url.origin !== 'https://static-cdn.jtvnw.net' || url.username || url.password || !url.pathname.startsWith(folder)) {
      throw new Error(`Unexpected Twitch image URL for ${label}. Refresh the editor.`);
    }
    urls.set(url.href, label);
  }
  for (const [key, version] of Object.entries(message.userBadges)) {
    const badge = message.availableBadges[key]?.find(item => item.id === version);
    if (!badge) {
      throw new Error(`Missing badge ${key}. Reselect it and retry.`);
    }
    addTwitchImage(badge.imageUrl, '/badges/', key);
  }
  for (const emote of emoteAssets) {
    addTwitchImage(emote.url, '/emoticons/v2/', emote.name);
  }
  return urls;
}

async function download(url, signal) {
  const response = await fetch(url, { signal, redirect: 'error' });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 16 * 1024 * 1024) {
      throw new Error('Image exceeds 16 MiB.');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function loadImages(config, avatarBase, signal, read = download) {
  const images = new Map();
  let bytes = 0;
  for (const [url, label] of assetUrls(config, avatarBase)) {
    try {
      const body = await read(url, AbortSignal.any([
        signal,
        AbortSignal.timeout(15000),
      ]));
      bytes += body.length;
      if (bytes > 64 * 1024 * 1024) {
        throw new Error('Images exceed 64 MiB combined.');
      }
      let contentType;
      if (body.toString('ascii', 1, 4) === 'PNG') {
        contentType = 'image/png';
      } else if (body.toString('ascii', 0, 3) === 'GIF') {
        contentType = 'image/gif';
      } else if (body.toString('ascii', 8, 12) === 'WEBP') {
        contentType = 'image/webp';
      } else {
        throw new Error('Expected PNG, APNG, GIF or WebP.');
      }
      images.set(url, { body, contentType });
    } catch (error) {
      throw new Error(`Could not load ${label}. ${error.message} Check the image source and retry.`);
    }
  }
  return images;
}

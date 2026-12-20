import { fps, loopAtFrame } from './timing.mjs';

// Runs inside the isolated Chromium page. Playwright serves every URL from
// the prepared asset map. Store composited stills as local blobs so repeated
// emotes share a single decode and seeking never restarts a browser animation.
async function decodeTrack(url, images, budget) {
  const blob = await (await fetch(url)).blob();
  const decoder = new ImageDecoder({ data: await blob.arrayBuffer(), type: blob.type });
  try {
    await decoder.tracks.ready;
    const { frameCount, repetitionCount } = decoder.tracks.selectedTrack;
    const stills = [];
    const frames = [];
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    for (let index = 0; index < frameCount; index++) {
      const { image } = await decoder.decode({ frameIndex: index });
      try {
        budget.pixels -= image.displayWidth * image.displayHeight;
        if (budget.pixels < 0 || frameCount > 2000) {
          throw new Error('Image sequence too large. Reduce the number or size of animated assets.');
        }
        if (frameCount === 1) {
          return null;
        }
        frames.push({ pts: image.timestamp, duration: image.duration });
        canvas.width = image.displayWidth;
        canvas.height = image.displayHeight;
        context.drawImage(image, 0, 0);
        const png = await new Promise(resolve => canvas.toBlob(resolve));
        stills.push(URL.createObjectURL(png));
      } finally {
        image.close();
      }
    }

    const at = loopAtFrame({
      streams: [
        { time_base: '1/1000000' },
      ],
      frames,
    }, repetitionCount);
    return { images, stills, at };
  } finally {
    decoder.close();
  }
}

export async function prepareCapture({ message, maxWidth, emoteAssets }) {
  await window.mountFixture(message, maxWidth, emoteAssets);
  const card = document.querySelector('.chat-message');
  const groups = new Map();
  for (const image of card.querySelectorAll('img[src]')) {
    if (!groups.has(image.src)) {
      groups.set(image.src, []);
    }
    groups.get(image.src).push(image);
  }
  if (message.avatarUrl && !groups.has(message.avatarUrl)) {
    throw new Error('The toasty avatar failed to load. Retry the username lookup.');
  }
  if (card.querySelectorAll('header img').length !== Object.keys(message.userBadges).length) {
    throw new Error('Some badges could not be displayed. Check the badge selection.');
  }
  const tracks = [];
  const budget = { pixels: 256_000_000 };
  for (const [url, images] of groups) {
    try {
      await Promise.all(images.map(image => image.decode()));
      const track = await decodeTrack(url, images, budget);
      if (!track && emoteAssets.some(asset => asset.url === url && asset.animated)) {
        throw new Error('Expected an animated emote but received a still image.');
      }
      if (track) {
        tracks.push(track);
      }
    } catch (error) {
      throw new Error(`Cannot decode ${images[0].alt || 'toasty avatar'}. ${error.message}`);
    }
  }
  for (const asset of emoteAssets) {
    if (!groups.has(asset.url)) {
      throw new Error(`Emote ${asset.name} was not rendered. Check its code and retry.`);
    }
  }
  await document.fonts.ready;
  await new Promise(resolve => requestAnimationFrame(resolve));
  const scroll = card.getAnimations({ subtree: true }).find(a => a.animationName === 'message-content-scroll-up');
  const kernel = document.querySelector('#subpixel feConvolveMatrix');
  if (scroll) {
    scroll.pause();
    await scroll.ready;
  }

  let previousY;
  window.seek = async (frame) => {
    let y = 0;
    if (scroll) {
      scroll.currentTime = frame * 1000 / fps;
      const text = scroll.effect.target;
      // Preserve BMB-371's subpixel interpolation on slow and out-of-order seeks.
      y = new DOMMatrix(getComputedStyle(text).transform).m42 * devicePixelRatio;
      const fraction = Math.ceil(y) - y;
      text.style.translate = `0 ${fraction / devicePixelRatio}px`;
      kernel.setAttribute('kernelMatrix', `${fraction} ${1 - fraction}`);
    }
    const pending = [];
    for (const { images, at, stills } of tracks) {
      const src = stills[at(frame)];
      for (const image of images) {
        if (image.src !== src) {
          image.src = src;
          pending.push(image.decode());
        }
      }
    }
    await Promise.all(pending);
    const changed = pending.length > 0 || previousY !== y;
    previousY = y;
    return changed;
  };

  await window.seek(0);
  const bounds = document.querySelector('#fixture').getBoundingClientRect();
  const width = Math.ceil(bounds.width);
  const height = Math.ceil(bounds.height);
  if (!width || !height || width > maxWidth || height > innerHeight || card.scrollWidth > card.clientWidth + 1) {
    throw new Error('Message exceeds the render bounds. Increase the width or remove badges.');
  }
  return { x: 0, y: 0, width, height };
}

import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { loadImages, validateConfig } from './assets.mjs';
import { renderMovie } from './movie.mjs';

const endpoint = '/__chat-render';

async function readConfig(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 256 * 1024) {
      throw new Error('Message configuration exceeds 256 KiB. Shorten the message or remove badges.');
    }
    chunks.push(chunk);
  }
  const config = JSON.parse(Buffer.concat(chunks).toString());
  validateConfig(config);
  return config;
}

// This endpoint runs local tools. Never expose it to LAN clients or allow
// cross-origin pages to start work, even if Vite itself is listening on LAN.
export function renderMiddleware(avatarBase, readImage) {
  const downloads = new Map();
  let active = false;

  async function handle(req, res, next) {
    if (req.url !== endpoint && !req.url.startsWith(`${endpoint}/`)) {
      return next();
    }
    res.setHeader('Cache-Control', 'no-store');
    const { host, origin } = req.headers;
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
      || !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/u.test(host)
      || (origin && origin !== `${req.socket.encrypted ? 'https' : 'http'}://${host}`)) {
      res.writeHead(403).end('Render from the local Vite origin.');
      return;
    }
    if (req.method === 'GET') {
      const file = downloads.get(req.url);
      if (!file) {
        res.writeHead(404).end('Download expired. Render the message again.');
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'video/quicktime',
        'Content-Length': file.size,
        'Content-Disposition': `attachment; filename="${file.name}"`,
      });
      await pipeline(createReadStream(file.path), res).catch(() => res.destroy());
      return;
    }
    if (req.method !== 'POST' || req.url !== endpoint || !origin || req.headers['content-type'] !== 'application/json') {
      res.writeHead(400).end('Use the chat editor to render a message.');
      return;
    }
    if (active) {
      res.writeHead(409).end('A render is already running. Wait for it to finish or cancel it first.');
      return;
    }

    active = true;
    const controller = new AbortController();
    const { signal } = controller;
    res.on('close', () => controller.abort());
    const name = `chat-${randomUUID()}.mov`;
    const path = join(tmpdir(), name);
    const remove = () => unlink(path).catch(() => {});
    const send = data => res.write(`${JSON.stringify(data)}\n`);
    let ready = false;
    try {
      const config = await readConfig(req);
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
      send({ stage: 'Loading images' });
      const images = await loadImages(config, avatarBase, signal, readImage);
      const result = await renderMovie(path, {
        config,
        images,
        signal,
        progress: (stage, frame, total) => send({ stage, frame, total }),
      });
      const { size } = await stat(path);
      signal.throwIfAborted();
      const url = `${endpoint}/${name}`;
      const expiry = setTimeout(() => {
        downloads.delete(url);
        void remove();
      }, 30 * 60 * 1000).unref();
      downloads.set(url, { path, name, size, expiry });
      ready = true;
      send({ ...result, url, size });
    } catch (error) {
      if (!signal.aborted) {
        const message = error.message.includes('browserType.launch')
          ? 'Chromium could not start. Run npx playwright-core install chromium --only-shell and retry.'
          : error.message.slice(0, 500);
        if (res.headersSent) {
          send({ error: message });
        } else {
          res.writeHead(400).end(message);
        }
      }
    } finally {
      active = false;
      if (!ready) {
        await remove();
      }
      res.end();
    }
  }
  handle.dispose = async () => {
    await Promise.all(Array.from(downloads.values(), ({ expiry, path }) => {
      clearTimeout(expiry);
      return unlink(path).catch(() => {});
    }));
    downloads.clear();
  };
  return handle;
}

export function chatRenderPlugin() {
  function install(server) {
    const render = renderMiddleware(server.config.env.VITE_DIE_TOASTEREI_BASE_URL);
    server.middlewares.use(render);
    server.httpServer?.once('close', render.dispose);
  }
  return {
    name: 'local-chat-render',
    configureServer: install,
    configurePreviewServer: install,
  };
}

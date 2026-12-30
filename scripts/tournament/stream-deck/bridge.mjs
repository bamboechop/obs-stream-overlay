import { Buffer } from 'node:buffer';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import OBSWebSocket, { EventSubscription } from 'obs-websocket-js';
import { commands, createControls } from './controls.mjs';

export const port = 17412;
export const pairingPath = join(homedir(), '.bmb-tournament-deck.local');

// The plugin stores one local capability per button. No OBS password,
// organizer token or general-purpose request destination goes in a profile.
export function capability(key, command) {
  return createHmac('sha256', key).update(command).digest('hex');
}

export function createBridge(key, press) {
  if (!/^[a-f0-9]{64}$/.test(key) || key === process.env.TOURNAMENT_LIVE_TOKEN) {
    throw new Error('Expected an independent Stream Deck pairing key');
  }
  let busy = false;
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { origin, host } = req.headers;
    const command = req.url.slice(1);
    // API Request 0.2 is a file-based Chromium plugin. Permit its opaque
    // origin for preflight only. The POST always needs its own capability.
    if (host !== `127.0.0.1:${req.socket.localPort}` || (origin && origin !== 'null')
      || !commands.includes(command)) {
      res.writeHead(403).end();
      return;
    }
    res.setHeader('Access-Control-Allow-Origin', 'null');
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'POST');
      res.setHeader('Access-Control-Allow-Headers', 'X-Deck-Key, Content-Type');
      res.writeHead(204).end();
      return;
    }
    const supplied = Buffer.from(req.headers['x-deck-key'] ?? '');
    const expected = Buffer.from(capability(key, command));
    if (req.method !== 'POST' || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)
      || req.headers['transfer-encoding'] || Number(req.headers['content-length'] ?? 0) !== 0) {
      res.writeHead(403).end();
      return;
    }
    if (busy) {
      res.writeHead(409).end('busy');
      return;
    }
    busy = true;
    try {
      const status = await press(command);
      console.info(command, status);
      const ok = ['accepted', 'published', 'unchanged'].includes(status);
      res.writeHead(ok ? 200 : 409).end(status);
    } catch {
      console.error(command, 'Check local configuration and reselect the match');
      res.writeHead(503).end('unavailable');
    } finally {
      busy = false;
    }
  });
}

if (import.meta.main) {
  const key = readFileSync(pairingPath, 'utf8').trim();
  const password = process.env.TOURNAMENT_OBS_PASSWORD;
  if (!password) {
    throw new Error('Set TOURNAMENT_OBS_PASSWORD for the local OBS WebSocket');
  }
  let controls;
  async function connect() {
    const obs = new OBSWebSocket();
    let lost = false;
    function disconnected() {
      if (lost) {
        return;
      }
      lost = true;
      controls?.close();
      controls = undefined;
      void obs.disconnect();
      console.warn('OBS unavailable. Reconnecting in 5 s.');
      setTimeout(connect, 5000);
    }
    obs.once('ConnectionClosed', disconnected);
    try {
      await obs.connect('ws://127.0.0.1:4455', password, { eventSubscriptions: EventSubscription.General });
      if (!lost) {
        controls = createControls(obs);
        console.info('OBS connected. Use Intro or Duell to select a match.');
      }
    } catch {
      disconnected();
    }
  }
  createBridge(key, command => controls?.press(command) ?? 'offline')
    .listen(port, '127.0.0.1', connect);
}

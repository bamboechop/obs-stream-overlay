import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { capability, pairingPath, port } from './bridge.mjs';
import { commands } from './controls.mjs';

export function requestSettings(key, command) {
  if (!commands.includes(command)) {
    throw new Error('Unknown Deck command');
  }
  return {
    request_method: 'POST',
    request_url: `http://127.0.0.1:${port}/${command}`,
    request_headers: `X-Deck-Key: ${capability(key, command)}`,
    enable_success_indicator: true,
  };
}

export function pairedKey() {
  if (!existsSync(pairingPath)) {
    writeFileSync(pairingPath, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
  }
  const key = readFileSync(pairingPath, 'utf8').trim();
  if (!/^[a-f0-9]{64}$/.test(key) || key === process.env.TOURNAMENT_LIVE_TOKEN) {
    throw new Error('Check the local pairing key');
  }
  return key;
}

if (import.meta.main) {
  const key = pairedKey();
  const settings = Object.fromEntries(commands.map(command => [
    command,
    requestSettings(key, command),
  ]));
  const path = join(homedir(), '.bmb-tournament-buttons.local');
  writeFileSync(path, JSON.stringify(settings, null, 2), { flag: 'wx', mode: 0o600 });
  console.info('Private API Request settings written to', path);
}

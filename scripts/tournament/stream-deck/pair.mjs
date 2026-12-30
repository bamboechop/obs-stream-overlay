import { Buffer } from 'node:buffer';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { capability, pairingPath, port } from './bridge.mjs';
import inventory from './buttons.json' with { type: 'json' };
import { commands, indicators } from './controls.mjs';

// The plugin draws the response image onto a canvas. Embed it so the profile
// keeps working without file access to the checkout or a separate icon server.
function indicatorImage(file, label, active) {
  const path = new URL(`./icons/${file}`, import.meta.url);
  if (existsSync(path)) {
    return `data:image/png;base64,${readFileSync(path).toString('base64')}`;
  }
  const text = active ? 'AN' : 'AUS';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144">
    <rect x="4" y="4" width="136" height="136" rx="14" fill="#17191d" stroke="${active ? '#70efa8' : '#636871'}" stroke-width="8"/>
    <g text-anchor="middle" fill="white" font-family="sans-serif" font-size="26">
      <text x="72" y="65">${label}</text><text x="72" y="104" font-weight="bold">${text}</text>
    </g></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

export function requestSettings(key, command) {
  if (!commands.includes(command)) {
    throw new Error('Unknown Deck command');
  }
  const settings = {
    request_method: 'POST',
    request_url: `http://127.0.0.1:${port}/${command}`,
    request_headers: `X-Deck-Key: ${capability(key, command)}`,
    enable_success_indicator: true,
  };
  if (indicators.includes(command)) {
    const { states, label } = inventory.buttons.find(button => button.id === command);
    Object.assign(settings, {
      response_parse: true,
      response_parse_field: 'state',
      response_parse_value: 'on',
      image_matched: indicatorImage(states.active ?? states.on, label, true),
      image_unmatched: indicatorImage(states.inactive ?? states.off, label, false),
      poll_status: true,
      poll_status_url: `http://127.0.0.1:${port}/status/${command}`,
      poll_status_method: 'GET',
      poll_status_frequency: 1,
      poll_status_parse: false,
    });
  }
  return settings;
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

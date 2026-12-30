import { randomUUID } from 'node:crypto';
import { sendLiveCommand } from '../live.mjs';
import inventory from './buttons.json' with { type: 'json' };

export const paceKeys = inventory.buttons.filter(button => button.states.active).map(button => button.id);
export const indicators = [...paceKeys, 'reminders'];

// Folder navigation, scene changes and source visibility never reach the bridge.
export const commands = inventory.buttons
  .filter(button => indicators.includes(button.id) || (button.states.default && !Object.hasOwn(inventory.layout, button.id)))
  .map(button => button.id);

export function createControls(obs, publish = sendLiveCommand, timeout = 1800) {
  let held;
  const pending = new Map();
  const reads = new Map();
  let busy = false;
  let closed = false;

  function receipt(event) {
    const request = pending.get(event.requestId);
    if (request && event.action === 'tournament.receipt' && event.source === request.source) {
      request.finish(event);
    }
  }
  obs.on('CustomEvent', receipt);

  // A read-only indicator poll must never block or satisfy a key press.
  // Register before calling OBS, as the receipt can precede the RPC response.
  function ask(command) {
    const reminder = ['remind', 'reminders', 'automatic'].includes(command);
    const actions = {
      remind: 'tournament.remind',
      reminders: 'tournament.auto',
      automatic: 'tournament.status',
      pace: 'tournament.status',
    };
    const requestId = randomUUID();
    const eventData = {
      action: actions[command] ?? 'tournament.present',
      command,
      requestId,
      sentAt: Date.now(),
    };
    return new Promise((resolve) => {
      const timer = setTimeout(finish, timeout);
      function finish(event) {
        if (pending.delete(requestId)) {
          clearTimeout(timer);
          resolve(event);
        }
      }
      pending.set(requestId, {
        source: reminder ? 'Toasty Voting Reminder' : 'Turnier',
        finish,
      });
      obs.call('BroadcastCustomEvent', { eventData }).catch(() => finish());
    });
  }

  async function selected(command) {
    if (closed || !indicators.includes(command)) {
      return;
    }
    const field = command === 'reminders'
      ? 'automatic'
      : 'pace';
    if (!reads.has(field)) {
      reads.set(field, ask(field).finally(() => reads.delete(field)));
    }
    const reply = await reads.get(field);
    if (!closed && reply?.accepted === true) {
      if (field === 'automatic' && typeof reply.automatic === 'boolean') {
        return reply.automatic;
      }
      if (field === 'pace' && paceKeys.includes(reply.pace)) {
        return reply.pace === command;
      }
    }
  }

  async function live(action) {
    if (!held) {
      return 'select-match';
    }
    // The committed score may arrive before the overlay's SSE read.
    if (action === 'reveal' && held.decision !== 'hidden') {
      return 'already-published';
    }
    const { year, round, matchId, holdId } = held;
    const target = Object.freeze({ year, round, matchId, action });
    const check = await ask('inspect');
    const current = check?.held;
    if (closed || check?.accepted !== true || !current || !holdId || current.holdId !== holdId
      || current.year !== year || current.round !== round || current.matchId !== matchId) {
      held = undefined;
      return 'select-match';
    }
    const expected = action === 'reveal'
      ? 'hidden'
      : 'pending-coin';
    if (current.decision !== expected) {
      return current.decision === 'hidden'
        ? 'not-tied'
        : 'already-published';
    }

    // Consume this permission before sending. Even a lost response cannot
    // cause a retry. Only a confirmed tie can retain the hold for Coin.
    held = undefined;
    const { status, snapshot } = await publish(target);
    const result = snapshot?.results.find(item => item.matchId === matchId);
    if (!closed && status !== 'published') {
      // Re-read silently on an ambiguous or rejected POST, or when another
      // organizer already committed this result. Never simulate an SSE event.
      await ask('refresh');
    }
    if (!closed && action === 'reveal' && result?.decision === 'pending-coin') {
      held = { ...current, decision: result.decision };
    }
    return status;
  }

  async function press(command) {
    if (closed || busy || !commands.includes(command)) {
      return 'unavailable';
    }
    busy = true;
    try {
      if (command === 'coin' || command === 'reveal') {
        return await live(command);
      }
      const keepsSelection = indicators.includes(command) || command === 'remind';
      if (!keepsSelection) {
        held = undefined;
      }
      const reply = await ask(command);
      if (!reply || closed) {
        return 'no-receipt';
      }
      if (reply.accepted !== true) {
        return 'ignored';
      }
      if (command === 'intro' || command === 'matchup') {
        held = reply.held;
      }
      if (command === 'reminders') {
        if (typeof reply.automatic !== 'boolean') {
          return 'no-receipt';
        }
        return reply.automatic ? 'enabled' : 'disabled';
      }
      return 'accepted';
    } finally {
      busy = false;
    }
  }

  function close() {
    closed = true;
    held = undefined;
    for (const request of pending.values()) {
      request.finish();
    }
    obs.off('CustomEvent', receipt);
  }

  return { press, selected, close };
}

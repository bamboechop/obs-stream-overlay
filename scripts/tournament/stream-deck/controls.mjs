import { randomUUID } from 'node:crypto';
import { sendLiveCommand } from '../live.mjs';
import inventory from './buttons.json' with { type: 'json' };

// Folder navigation, scene changes and visibility never reach the bridge.
export const commands = inventory.buttons
  .filter(button => button.states.default && !Object.hasOwn(inventory.layout, button.id))
  .map(button => button.id);

export function createControls(obs, publish = sendLiveCommand, timeout = 1800) {
  let held;
  let pending;
  let busy = false;
  let closed = false;

  function receipt(event) {
    if (pending && event.action === 'tournament.receipt' && event.source === pending.source
      && event.requestId === pending.requestId) {
      pending.finish(event);
    }
  }
  obs.on('CustomEvent', receipt);

  // One short-lived request, never a queue. OBS can deliver the receipt
  // before the RPC resolves. Losing the connection cancels the waiter.
  function ask(command) {
    const reminder = command === 'remind';
    const requestId = randomUUID();
    const eventData = {
      action: reminder ? 'tournament.remind' : 'tournament.present',
      command,
      requestId,
      sentAt: Date.now(),
    };
    return new Promise((resolve) => {
      const timer = setTimeout(finish, timeout);
      function finish(event) {
        if (pending?.requestId === requestId) {
          clearTimeout(timer);
          pending = undefined;
          resolve(event);
        }
      }
      pending = {
        source: reminder ? 'Toasty Voting Reminder' : 'Turnier',
        requestId,
        finish,
      };
      obs.call('BroadcastCustomEvent', { eventData }).catch(() => finish());
    });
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
      const keepsSelection = [
        'quick',
        'normal',
        'dramatic',
        'remind',
      ].includes(command);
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
      return 'accepted';
    } finally {
      busy = false;
    }
  }

  function close() {
    closed = true;
    held = undefined;
    pending?.finish();
    obs.off('CustomEvent', receipt);
  }

  return { press, close };
}

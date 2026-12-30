import { randomUUID } from 'node:crypto';
import { sendLiveCommand } from '../live.mjs';
import inventory from './buttons.json' with { type: 'json' };

export const paceKeys = inventory.buttons.filter(button => button.states.active).map(button => button.id);
export const indicators = [...paceKeys, 'reminders'];

// Folder navigation, scene changes and source visibility never reach the bridge.
export const commands = inventory.buttons
  .filter(button => indicators.includes(button.id) || (button.states.default && !Object.hasOwn(inventory.layout, button.id)))
  .map(button => button.id);

// obs-browser delivers vendor events to every browser source. Check the
// actual OBS inventory, including slow, hidden and disconnected copies.
// No other input's URL or settings leave this function.
async function programInput(obs, origin) {
  const { inputs } = await obs.call('GetInputList', { inputKind: 'browser_source' });
  const candidates = await Promise.all(inputs.map(async (input) => {
    const { inputSettings } = await obs.call('GetInputSettings', { inputUuid: input.inputUuid });
    if (!inputSettings.is_local_file && inputSettings.url) {
      const url = new URL(inputSettings.url);
      if (/^\/tournament\/?$/i.test(url.pathname)) {
        return { ...input, origin: url.origin };
      }
    }
  }));
  const matches = candidates.filter(Boolean);
  const input = matches[0];
  if (matches.length !== 1 || input.inputName !== 'Turnier' || input.origin !== origin || !input.inputUuid) {
    return;
  }
  const [scene, source, stream] = await Promise.all([
    obs.call('GetCurrentProgramScene'),
    obs.call('GetSourceActive', { sourceUuid: input.inputUuid }),
    obs.call('GetStreamStatus'),
  ]);
  if (scene.sceneName === 'Toasty des Jahres' && source.videoActive === true && stream.outputActive === true) {
    return input.inputUuid;
  }
}

function sameSelection(selection, reply) {
  const current = reply?.held;
  return reply?.accepted === true && reply.instanceId === selection.instanceId && reply.origin === selection.origin
    && current && selection.holdId && current.holdId === selection.holdId
    && current.year === selection.year && current.round === selection.round && current.matchId === selection.matchId;
}

export function createControls(obs, publish = sendLiveCommand, timeout = 1800) {
  let held;
  const pending = new Map();
  const reads = new Map();
  let busy = false;
  let closed = false;

  function receipt(event) {
    if (event.action !== 'tournament.receipt') {
      return;
    }
    const request = pending.get(event.requestId);
    // A competing receiver can report after the original press completed.
    // Invalidate that selection even if the competitor then disappears.
    if (held && event.source === 'Turnier' && event.instanceId !== held.instanceId
      && (request?.source === 'Turnier' || event.requestId === held.requestId
        || event.requestId === held.inspectId || event.requestId === held.confirmId)) {
      held = undefined;
    }
    if (request && event.source === request.source) {
      request.receive(event);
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
    if (held && command === 'inspect') {
      held.inspectId = requestId;
    }
    if (held && command === 'confirm') {
      held.confirmId = requestId;
    }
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
      let verifying = false;
      function receive(event) {
        if (reminder) {
          finish(event);
          return;
        }
        if (!event.instanceId || typeof event.instanceId !== 'string' || verifying) {
          finish();
          return;
        }
        if (!event.held || !['intro', 'matchup', 'inspect'].includes(command)) {
          finish(event);
          return;
        }
        verifying = true;
        // A second claim during verification voids the whole request. A
        // single reply alone never proves there is only one presentation.
        programInput(obs, event.origin).then((inputUuid) => {
          finish(inputUuid
            ? { ...event, inputUuid }
            : undefined);
        }).catch(() => finish());
      }
      pending.set(requestId, {
        source: reminder ? 'Toasty Voting Reminder' : 'Turnier',
        finish,
        receive,
      });
      const request = reminder
        ? obs.call('BroadcastCustomEvent', { eventData })
        : obs.call('CallVendorRequest', {
            vendorName: 'obs-browser',
            requestType: 'emit_event',
            requestData: { event_name: 'tournamentControl', event_data: eventData },
          });
      request.catch(() => finish());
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
    const selection = held;
    const { year, round, matchId } = selection;
    const target = Object.freeze({ year, round, matchId, action });
    const check = await ask('inspect');
    // Recheck the selection after reading OBS settings. Navigation or a
    // reconnect during those reads must also invalidate the original hold.
    const confirmed = held === selection && sameSelection(selection, check) && check.inputUuid === selection.inputUuid
      ? await ask('confirm')
      : undefined;
    if (closed || held !== selection || !sameSelection(selection, confirmed) || confirmed.held.decision !== check.held.decision) {
      held = undefined;
      return 'select-match';
    }
    const current = confirmed.held;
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
      held = { ...selection, decision: result.decision };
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
      if ((command === 'intro' || command === 'matchup') && reply.held && reply.inputUuid) {
        held = {
          ...reply.held,
          requestId: reply.requestId,
          instanceId: reply.instanceId,
          origin: reply.origin,
          inputUuid: reply.inputUuid,
        };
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

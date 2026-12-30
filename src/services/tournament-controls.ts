import type { Pace } from '../components/tournament/reveal';
import type { createVotingReminders } from './voting-reminder.service';

export interface HeldMatch {
  holdId: string;
  year: number;
  round: number;
  matchId: string;
  decision: 'hidden' | 'pending-coin' | 'coin' | 'votes';
}

export interface PresentationReply {
  accepted: boolean;
  held?: HeldMatch;
}

export type SourceControls = {
  present: (command: string) => PresentationReply;
  pace: () => Pace;
} | {
  reminders: Pick<ReturnType<typeof createVotingReminders>, 'remind' | 'automatic' | 'toggleAutomatic'>;
};

// BroadcastCustomEvent confirms transport only. Return an application receipt
// after handling the input. Nothing from OBS is a publication request.
export function createControlReceiver(source: string, controls: SourceControls, owner?: { instanceId: string; origin: string }) {
  const seen = new Map<string, number>();
  return (event: Record<string, unknown>, active: boolean, live: boolean) => {
    const { action, requestId, sentAt, command } = event;
    const status = action === 'tournament.status';
    if ('reminders' in controls) {
      // Preserve the original BMB-409 one-shot event.
      if (action === 'tournament.remind' && requestId === undefined && sentAt === undefined) {
        if (live) {
          controls.reminders.remind();
        }
        return;
      }
      if (action !== 'tournament.remind' && action !== 'tournament.auto' && !(status && command === 'automatic')) {
        return;
      }
    } else {
      const readPace = status && command === 'pace';
      const present = action === 'tournament.present' && typeof command === 'string';
      if (!owner || (!readPace && !present)) {
        return;
      }
    }
    const now = Date.now();
    if (typeof requestId !== 'string' || requestId.length !== 36
      || typeof sentAt !== 'number' || !Number.isSafeInteger(sentAt) || Math.abs(now - sentAt) > 1500) {
      return;
    }
    for (const [id, expiry] of seen) {
      if (expiry < now) {
        seen.delete(id);
      }
    }
    if (seen.has(requestId)) {
      return;
    }
    seen.set(requestId, sentAt + 1500);
    const receipt = { action: 'tournament.receipt', source, requestId };
    if ('reminders' in controls) {
      const { reminders } = controls;
      if (action === 'tournament.remind') {
        return { ...receipt, accepted: live && reminders.remind() };
      }
      return {
        ...receipt,
        accepted: true,
        automatic: status
          ? reminders.automatic
          : reminders.toggleAutomatic(),
      };
    }
    if (status) {
      return {
        ...receipt,
        ...owner,
        accepted: true,
        pace: controls.pace(),
      };
    }
    const reply = active && typeof command === 'string'
      ? controls.present(command)
      : { accepted: false };
    return {
      ...receipt,
      ...owner,
      accepted: reply.accepted,
      ...(reply.held
        ? {
            held: { ...reply.held },
          }
        : {}),
    };
  };
}

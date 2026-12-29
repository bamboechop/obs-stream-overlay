import type { TournamentEvent, TournamentMatch, TournamentResult } from '@/services/tournament.service';

export const pacing = {
  quick: { count: 950, pause: 250 },
  normal: { count: 2050, pause: 550 },
  dramatic: { count: 3850, pause: 950 },
};
export type Pace = keyof typeof pacing;

export function liveAction(event: TournamentEvent, match: TournamentMatch, result: TournamentResult, crowned: boolean) {
  if (match.bye || match.round !== event.round || match.id !== result.matchId) {
    return;
  }
  if (event.action === 'crown' && match.side === 'final' && crowned) {
    return 'crown';
  }
  if (event.matchId !== match.id) {
    return;
  }
  if (event.action === 'reveal' || (event.action === 'coin' && result.decision === 'coin')) {
    return event.action;
  }
}

// All times are milliseconds on a single presentation clock. An early coin or
// crown extends the running sequence. It never restarts its score or fanfare.
export interface Sequence {
  start: number;
  scored: number;
  toss?: number;
  won?: number;
  crown?: number;
  end: number;
}

export function sequence(
  action: 'reveal' | 'coin' | 'crown' | 'replay',
  result: TournamentResult,
  pace: Pace,
  crowned: boolean,
  now: number,
  running?: Sequence,
): Sequence {
  const { decision, first, second } = result;
  const { pause } = pacing[pace];
  const count = pace === 'dramatic' && first.votes === 0 && second.votes === 0
    ? pacing.normal.count
    : pacing[pace].count;
  const counting = action === 'reveal' || action === 'replay';
  const start = counting
    ? now
    : running?.start ?? now;
  const scored = counting
    ? start + count
    : running?.scored ?? now;
  const ready = counting || running
    ? Math.max(now, scored + pause)
    : now;
  if (decision === 'pending-coin') {
    return { start, scored, end: scored };
  }
  const toss = decision === 'coin' && action !== 'crown'
    ? ready
    : running?.toss;
  const won = action === 'crown'
    ? running?.won
    : toss === undefined
      ? ready
      : toss + 2540;
  const crown = crowned
    ? Math.max(now, (won ?? -Infinity) + 2300 + pause)
    : undefined;
  const end = crown === undefined
    ? (won ?? now) + 2300
    : crown + 5500;
  return { start, scored, toss, won, crown, end };
}

export function frameAt(plan: Sequence, now: number) {
  const progress = plan.scored === plan.start
    ? 1
    : Math.max(0, Math.min(1, (now - plan.start) / (plan.scored - plan.start)));
  return {
    progress: progress * progress * (3 - 2 * progress),
    tossMs: plan.toss === undefined || now < plan.toss
      ? undefined
      : Math.min(2465, now - plan.toss),
    won: plan.won === undefined
      ? plan.crown !== undefined
      : now >= plan.won,
    celebrating: plan.crown !== undefined && now >= plan.crown,
  };
}
export type RevealFrame = ReturnType<typeof frameAt>;

// Measured transients in the 48 kHz Coin.wav. The sound never changes speed.
const launch = 235;
const impact = 2005;
const contacts = [impact, 2160, 2330, 2465];
const hops = [27, 12, 4];

export function coinPose(ms: number, second: boolean) {
  const rest = second ? 180 : 0;
  if (ms < launch) {
    const load = Math.sin(Math.PI * ms / launch);
    return {
      lift: -9 * load,
      drift: 0,
      pitch: -18 * load,
      bank: 0,
    };
  }
  if (ms < impact) {
    const t = (ms - launch) / (impact - launch);
    const arc = 4 * t * (1 - t);
    return {
      lift: 286 * arc,
      drift: 27 * Math.sin(2 * Math.PI * t),
      pitch: (6 * 360 + rest + 16) * t,
      bank: 17 * Math.sin(Math.PI * t) + 5 * Math.sin(4 * Math.PI * t),
    };
  }
  const i = contacts.findIndex(time => time > ms) - 1;
  if (i < 0) {
    return {
      lift: 0,
      drift: 0,
      pitch: rest,
      bank: 0,
    };
  }
  const t = (ms - contacts[i]) / (contacts[i + 1] - contacts[i]);
  const lift = hops[i] * 4 * t * (1 - t);
  const tilt = 16 * (1 - (i + t) / hops.length);
  return {
    lift,
    drift: lift * 0.26,
    pitch: rest + tilt * Math.cos(Math.PI * (i + t)),
    bank: -tilt * 0.32 * Math.sin(Math.PI * t),
  };
}

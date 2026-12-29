// Mirrors the public wire types in die-toasterei/packages/shared/src/tournament.ts.
interface Slot {
  entryId: string | null;
  fromMatchId: string | null;
}

interface Credit {
  entryId: string;
  username: string | null;
  week: number;
  weekEnd: string;
}

interface Score {
  votes: number;
  percentage: number | null;
}

export interface TournamentMatch {
  id: string;
  round: number;
  position: number;
  side: 'left' | 'right' | 'final';
  bye: boolean;
  first: Slot;
  second: Slot;
}

export type TournamentResult = {
  matchId: string;
  first: Score;
  second: Score;
} & (
  | { decision: 'pending-coin'; winnerEntryId: null; eliminated: null }
  | { decision: 'coin' | 'votes'; winnerEntryId: string; eliminated: Credit }
);

export interface TournamentSnapshot {
  year: number;
  revision: number;
  currentRound: number;
  phase: 'ready' | 'open' | 'closed' | 'partial' | 'revealed' | 'crowned';
  matches: TournamentMatch[];
  results: TournamentResult[];
  champion: Credit | null;
}

export interface TournamentEvent {
  year: number;
  round: number;
  revision: number;
  action: 'publish' | 'open' | 'close' | 'reveal' | 'coin' | 'reveal-all' | 'advance' | 'crown';
  sentAt: number;
  matchId?: string;
}

const actions = [
  'publish',
  'open',
  'close',
  'reveal',
  'coin',
  'reveal-all',
  'advance',
  'crown',
];
const matchIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

export function isTournamentEvent(value: unknown): value is TournamentEvent {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const { year, round, revision, action, sentAt, matchId } = value as TournamentEvent;
  if (!actions.includes(action) || !Number.isSafeInteger(year) || year < 1000 || year > 9999
    || !Number.isSafeInteger(round) || round < 1 || !Number.isSafeInteger(sentAt) || sentAt <= 0
    || !Number.isSafeInteger(revision) || revision < 0 || (action === 'publish') !== (revision === 0)) {
    return false;
  }
  // Reject unexpected fields, including confirmation lists, private ballots and scores.
  const individual = action === 'reveal' || action === 'coin';
  if (individual && (typeof matchId !== 'string' || !matchIdPattern.test(matchId))) {
    return false;
  }
  return Object.keys(value).length === (individual ? 6 : 5);
}

export interface TournamentUpdate {
  snapshot: TournamentSnapshot | null;
  available: boolean;
  // Only for this delivery. Never store or replay this field.
  transition?: TournamentEvent;
}

export function tournamentImageUrl(base: string, year: number, entryId: string) {
  return `${base.replace(/\/+$/, '')}/v1/tournaments/${year}/images/${encodeURIComponent(entryId)}`;
}

async function current(base: string, signal: AbortSignal): Promise<TournamentSnapshot | null> {
  const response = await fetch(`${base.replace(/\/+$/, '')}/v1/tournaments/current`, {
    cache: 'no-store',
    credentials: 'omit',
    signal: AbortSignal.any([
      signal,
      AbortSignal.timeout(6000),
    ]),
  });
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error('Public tournament unavailable');
  }
  const state = await response.json() as TournamentSnapshot;
  if (!state || !Number.isSafeInteger(state.year) || !Number.isSafeInteger(state.revision)
    || !Number.isSafeInteger(state.currentRound) || !Array.isArray(state.matches) || !Array.isArray(state.results)
    || ![
      'ready',
      'open',
      'closed',
      'partial',
      'revealed',
      'crowned',
    ].includes(state.phase)) {
    throw new Error('Invalid tournament snapshot');
  }
  return state;
}

function confirms(before: TournamentSnapshot, after: TournamentSnapshot, event: TournamentEvent) {
  if (before.year !== event.year || before.revision + 1 !== event.revision
    || after.year !== event.year || after.revision !== event.revision
    || before.currentRound !== event.round || Math.abs(Date.now() - event.sentAt) > 10_000) {
    return false;
  }
  switch (event.action) {
    case 'open': return before.phase === 'ready' && after.phase === 'open';
    case 'close': return before.phase === 'open' && after.phase === 'closed';
    case 'advance': return after.currentRound === event.round + 1 && after.phase === 'ready';
    case 'crown': return after.phase === 'crowned';
    case 'reveal-all': return after.phase === 'revealed';
    case 'coin':
    case 'reveal': {
      const prior = before.results.find(result => result.matchId === event.matchId);
      const published = after.results.find(result => result.matchId === event.matchId);
      return event.action === 'coin'
        ? prior?.decision === 'pending-coin' && published?.decision === 'coin'
        : !prior && !!published;
    }
    default: return false;
  }
}

function compare(a: TournamentEvent | TournamentSnapshot, b: TournamentEvent | TournamentSnapshot) {
  return a.year - b.year || a.revision - b.revision;
}

export function createTournamentSync(
  base: string,
  receive: (update: TournamentUpdate) => void,
  load = current,
) {
  let snapshot: TournamentSnapshot | null = null;
  let request: AbortController | undefined;
  let pending: TournamentEvent | undefined;
  let synchronized = false;

  function invalidate() {
    request?.abort();
    request = undefined;
    pending = undefined;
    synchronized = false;
  }

  async function refresh(hint?: TournamentEvent) {
    const before = snapshot;
    request?.abort();
    const controller = new AbortController();
    request = controller;
    pending = hint;
    let next: TournamentSnapshot | null;
    try {
      next = await load(base, controller.signal);
      if (next && before) {
        const order = compare(next, before);
        if (order < 0) {
          throw new Error('Snapshot regressed');
        }
        // Keep watchers stable across identical polls and reconnects.
        if (order === 0) {
          next = before;
        }
      }
    } catch {
      if (!controller.signal.aborted) {
        invalidate();
        receive({ snapshot: null, available: false });
      }
      return;
    }
    if (controller.signal.aborted) {
      return;
    }
    request = undefined;
    pending = undefined;
    snapshot = next;
    const transition = synchronized && hint && before && next && confirms(before, next, hint)
      ? hint
      : undefined;
    synchronized = true;
    receive({ snapshot, available: true, transition });
  }

  return {
    invalidate,
    disconnect() {
      // The bot can lose its stream while the independent snapshot request is still healthy.
      synchronized = false;
      if (pending) {
        receive({ snapshot: null, available: false });
      }
    },
    resync() {
      invalidate();
      return refresh();
    },
    poll: () => request
      ? Promise.resolve()
      : refresh(),
    notify(value: unknown) {
      if (!isTournamentEvent(value) || (snapshot && compare(value, snapshot) <= 0)
        || (pending && compare(value, pending) <= 0)) {
        return Promise.resolve();
      }
      return refresh(value);
    },
  };
}

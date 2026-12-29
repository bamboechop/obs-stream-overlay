import type { DeepReadonly } from 'vue';
import type { TournamentMatch, TournamentResult, TournamentSnapshot } from '@/services/tournament.service';

export type Snapshot = DeepReadonly<TournamentSnapshot>;
export type View = 'tree' | 'left' | 'right' | 'round' | 'focus' | 'match';
export const width = 1840;
export const height = 1060;

// Reuse the board for camera movement only. A different layout must not
// interpolate the same cards between unrelated positions.
export function layoutKey(view: View, round: number) {
  if (view === 'round') {
    return `round-${round}`;
  }
  return view === 'focus'
    ? 'tree'
    : view;
}

export function roundName(round: number, last: number) {
  return [
    'Finale',
    'Halbfinale',
    'Viertelfinale',
    'Achtelfinale',
    'Sechzehntelfinale',
  ][last - round] ?? 'Vorrunde';
}

export function matchName(match: TournamentMatch, last: number) {
  const name = roundName(match.round, last);
  if (match.side === 'final') {
    return name;
  }
  return `${name} ${last - match.round === 1
    ? ['A', 'B'][match.position]
    : match.position + 1}`;
}

export function pairings(state: Snapshot, round: number) {
  return state.matches.filter(match => match.round === round && !match.bye);
}

export function adjacent(state: Snapshot, match: TournamentMatch, direction: -1 | 1) {
  const list = pairings(state, match.round);
  return direction === 1
    ? list.find(item => item.position > match.position)
    : list.reverse().find(item => item.position < match.position);
}

export interface Box {
  match: TournamentMatch;
  x: number;
  y: number;
  w: number;
  h: number;
}

// The API numbers positions across both halves, starting at zero.
export function treeLayout(state: Snapshot, half?: 'left' | 'right'): Box[] {
  const last = state.matches.at(-1)!.round;
  const columns = half
    ? last
    : last * 2 - 1;
  const step = width / columns;

  return state.matches.filter(match => !half || match.side === half || match.side === 'final').map((match) => {
    const { round, side, position } = match;
    const rows = Math.max(1, 2 ** (last - round - 1));
    const direction = side === 'left'
      ? -1
      : 1;
    const center = half === 'left'
      ? columns - 1
      : half === 'right'
        ? 0
        : last - 1;
    const h = Math.min(height / rows - 10, step * 0.39, 200);
    return {
      match,
      x: (center + direction * (last - round) + 0.5) * step,
      y: (position % rows + 0.5) * height / rows,
      w: Math.min(step * 0.78, 450),
      h,
    };
  });
}

// Use the published edges even when one side has already advanced via a bye.
export function paths(boxes: Box[], results: ReadonlyMap<string, TournamentResult>) {
  const byId = new Map(boxes.map(box => [box.match.id, box]));
  return boxes.flatMap(to => [to.match.first, to.match.second].flatMap((slot) => {
    const from = slot.fromMatchId && byId.get(slot.fromMatchId);
    if (!from) {
      return [];
    }
    const mid = (from.x + to.x) / 2;
    return [
      {
        id: from.match.id,
        known: !!slot.entryId || !!results.get(from.match.id)?.winnerEntryId,
        d: `M${from.x} ${from.y} H${mid} V${to.y} H${to.x}`,
      },
    ];
  }));
}

export function roundLayout(state: Snapshot, round: number): Box[] {
  const matches = state.matches.filter(match => match.round === round);
  const columns = Math.min(4, Math.ceil(Math.sqrt(matches.length)));
  const rows = Math.ceil(matches.length / columns);
  const dx = Math.min(width / columns, 760);
  const dy = Math.min(height / rows, 400);
  return matches.map((match, index) => ({
    match,
    x: width / 2 + (index % columns - (columns - 1) / 2) * dx,
    y: height / 2 + (Math.floor(index / columns) - (rows - 1) / 2) * dy,
    w: dx - 26,
    h: Math.min(dy - 16, dx * 0.44),
  }));
}

export function camera(x: number, y: number, scale: number) {
  const zoom = Math.min(6, Math.max(1, scale));
  function constrain(center: number, extent: number) {
    const margin = extent / (2 * zoom);
    return Math.max(margin, Math.min(extent - margin, center));
  }
  return {
    x: constrain(x, width),
    y: constrain(y, height),
    zoom,
  };
}

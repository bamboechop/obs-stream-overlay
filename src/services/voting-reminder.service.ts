import type { TournamentSnapshot } from './tournament.service';
import { roundName } from '../components/tournament/bracket.ts';

type Snapshot = Pick<TournamentSnapshot, 'year' | 'currentRound' | 'phase'> & {
  matches: readonly TournamentSnapshot['matches'][number][];
};

type Slide = { id: string; first: string; second: string } | { id: 'prize' };
type Cue = 'voting' | 'closing';

export interface VotingNotice {
  year: number;
  round: string;
  kind: 'open' | 'close' | 'reminder';
  slide?: Slide;
  leaving?: boolean;
}

function slidesFor(state: Snapshot) {
  const slides: Slide[] = [];
  for (const match of state.matches) {
    const first = match.first.entryId;
    const second = match.second.entryId;
    if (match.round !== state.currentRound || match.bye || !first || !second) {
      continue;
    }
    slides.push({ id: match.id, first, second });
    if (match.side === 'final') {
      slides.push({ id: 'prize' });
    }
  }
  return slides;
}

export const panelMotionMs = 500;
const ordinaryDuration = 20_000;
const rotationInterval = 5000;
const entryCues: Record<VotingNotice['kind'], Cue | undefined> = {
  open: undefined,
  close: 'closing',
  reminder: 'voting',
};
const automaticKey = 'tournament-reminder:automatic';

function savedAutomatic() {
  try {
    return window.localStorage.getItem(automaticKey) !== 'off';
  } catch {
    return true;
  }
}

function savedCursor(key: string) {
  try {
    const saved = Number(window.localStorage.getItem(key));
    if (Number.isSafeInteger(saved) && saved >= 0) {
      return saved;
    }
  } catch {
    // Browser storage is optional.
  }
  return 0;
}

export function createVotingReminders(
  render: (notice: VotingNotice | null, cue?: Cue) => void,
  random = Math.random,
) {
  let state: Snapshot | null = null;
  let roundKey = '';
  let slides: Slide[] = [];
  let cursor = 0;
  let active: VotingNotice | null = null;
  let automatic = savedAutomatic();
  let automaticNotice = false;
  let blockedUntil = 0;
  let adUntil = 0;
  let periodic: ReturnType<typeof setTimeout> | undefined;
  let exit: ReturnType<typeof setTimeout> | undefined;
  let expiry: ReturnType<typeof setTimeout> | undefined;
  let rotation: ReturnType<typeof setInterval> | undefined;

  function schedule() {
    clearTimeout(periodic);
    if (automatic && !active && state?.phase === 'open' && slides.length) {
      periodic = setTimeout(() => {
        if (automatic && remind()) {
          automaticNotice = true;
        } else {
          schedule();
        }
      }, (20 + 10 * random()) * 60_000);
    }
  }

  function dismiss() {
    clearTimeout(exit);
    clearTimeout(expiry);
    clearInterval(rotation);
    active = null;
    automaticNotice = false;
    render(null);
  }

  function finish() {
    dismiss();
    schedule();
  }

  // Only natural expiry slides out. Suppression and new snapshots always
  // remove the whole panel immediately, even during the last half-second.
  function setDuration(duration: number) {
    clearTimeout(exit);
    clearTimeout(expiry);
    if (active?.leaving) {
      active = { ...active, leaving: false };
      render(active);
    }
    exit = setTimeout(() => {
      if (active) {
        active = { ...active, leaving: true };
        render(active);
      }
    }, duration - panelMotionMs);
    expiry = setTimeout(finish, duration);
  }

  function nextSlide() {
    const slide = slides[cursor];
    cursor = (cursor + 1) % slides.length;
    try {
      window.localStorage.setItem(roundKey, String(cursor));
    } catch {
      // Storage can be disabled or full. Keep rotating in memory.
    }
    return slide;
  }

  function show(kind: VotingNotice['kind'], duration: number) {
    if (!state || active || Date.now() < blockedUntil) {
      return false;
    }
    clearTimeout(periodic);
    active = {
      year: state.year,
      round: roundName(state.currentRound, Math.max(...state.matches.map(match => match.round))),
      kind,
    };
    setDuration(duration);
    if (kind === 'reminder') {
      active.slide = nextSlide();
      if (slides.length > 1) {
        rotation = setInterval(() => {
          if (active && !active.leaving) {
            active = {
              ...active,
              slide: nextSlide(),
            };
            render(active);
          }
        }, rotationInterval);
      }
    }
    render(active, entryCues[kind]);
    return true;
  }

  function remind() {
    return state?.phase === 'open' && slides.length > 0 && Date.now() >= adUntil
      && show('reminder', ordinaryDuration);
  }

  return {
    remind,
    get automatic() {
      return automatic;
    },
    toggleAutomatic() {
      automatic = !automatic;
      try {
        window.localStorage.setItem(automaticKey, automatic ? 'on' : 'off');
      } catch {
        // Keep this source's selection for the current page lifetime.
      }
      if (!automatic && automaticNotice) {
        dismiss();
      }
      schedule();
      return automatic;
    },
    // A snapshot can arm the timer, but only a confirmed BMB-415 transition can announce.
    update(next: Snapshot | null) {
      if (state === next) {
        return;
      }
      dismiss();
      state = next;
      if (state) {
        const key = `tournament-reminder:next:${state.year}:${state.currentRound}`;
        if (key !== roundKey) {
          roundKey = key;
          cursor = savedCursor(key);
        }
        slides = slidesFor(state);
        cursor %= slides.length || 1;
      }
      schedule();
    },
    announce(action: 'open' | 'close') {
      const expected = action === 'open'
        ? 'open'
        : 'closed';
      if (state?.phase === expected) {
        show(action, 8000);
      }
    },
    blockUntil(until: number) {
      blockedUntil = Math.max(blockedUntil, until);
      if (active) {
        finish();
      }
    },
    ad(startedAt: number, seconds: number) {
      const end = startedAt + seconds * 1000;
      const deadline = end + 10_000;
      const now = Date.now();
      if (!Number.isFinite(end) || seconds <= 0 || end <= now || deadline <= adUntil) {
        return;
      }
      adUntil = deadline;
      if (state?.phase !== 'open' || !slides.length) {
        return;
      }
      // Even with Auto off, a break suppresses the manual cue and prevents
      // new manual requests through the same ten-second grace period.
      if (!automatic) {
        if (active?.kind === 'reminder') {
          dismiss();
        }
        return;
      }
      // Take over the existing reminder in place, including its cue and rotation.
      if (active?.kind === 'reminder') {
        automaticNotice = true;
        setDuration(deadline - now);
      } else {
        dismiss();
        automaticNotice = show('reminder', deadline - now);
      }
    },
  };
}

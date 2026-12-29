import type { InjectionKey } from 'vue';
import type { TournamentEvent, TournamentSnapshot } from '@/services/tournament.service';
import { onBeforeUnmount, onMounted, provide, readonly, ref, shallowRef } from 'vue';
import { createTournamentSync } from '@/services/tournament.service';
import { useEventStreamComposable } from './event-stream.composable';

export const tournamentKey: InjectionKey<ReturnType<typeof provideTournament>> = Symbol('tournament');

export function provideTournament() {
  const { on } = useEventStreamComposable({ retryIndefinitely: true });
  const snapshot = shallowRef<TournamentSnapshot | null>(null);
  const available = ref(false);
  const listeners = new Set<(event: TournamentEvent, state: TournamentSnapshot) => void>();
  const base = import.meta.env.VITE_DIE_TOASTEREI_BASE_URL;
  const sync = createTournamentSync(base, (update) => {
    snapshot.value = update.snapshot;
    available.value = update.available;
    if (update.transition && update.snapshot && !document.hidden) {
      for (const listener of listeners) {
        listener(update.transition, update.snapshot);
      }
    }
  });
  const cleanups: (() => void)[] = [];
  onMounted(() => {
    if (!base) {
      return;
    }
    cleanups.push(
      on('toasterei.tournament.changed', sync.notify),
      on('eventstream.open', sync.resync),
      on('eventstream.disconnected', sync.invalidate),
    );
    document.addEventListener('visibilitychange', sync.resync);
    void sync.resync();
    const timer = setInterval(sync.poll, 15_000);
    cleanups.push(() => clearInterval(timer));
  });
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', sync.resync);
    for (const cleanup of cleanups) {
      cleanup();
    }
    listeners.clear();
    sync.invalidate();
  });
  const tournament = {
    snapshot: readonly(snapshot),
    available: readonly(available),
    resync: sync.resync,
    onTransition(callback: (event: TournamentEvent, state: TournamentSnapshot) => void) {
      listeners.add(callback);
      return () => listeners.delete(callback);
    },
  };
  provide(tournamentKey, tournament);
  return tournament;
}

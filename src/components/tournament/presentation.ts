import type { ComputedRef } from 'vue';
import type { useNavigation } from './navigation';
import type { Pace, RevealFrame, Sequence } from './reveal';
import type { provideTournament } from '@/composables/tournament.composable';
import type { TournamentResult } from '@/services/tournament.service';
import { useDocumentVisibility, useEventListener } from '@vueuse/core';
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { useEventStreamComposable } from '@/composables/event-stream.composable';
import { useTournamentObs } from '@/composables/tournament-obs.composable';
import { frameAt, liveAction, sequence } from './reveal';
import { createSoundtrack } from './sound';

export function usePresentation(
  tournament: ReturnType<typeof provideTournament>,
  navigation: ReturnType<typeof useNavigation>,
  visible: ComputedRef<boolean>,
) {
  const { snapshot } = tournament;
  const { selected, view } = navigation;
  const opening = ref(false);
  const intro = ref(false);
  const recap = ref(false);
  const frame = shallowRef<RevealFrame>();
  const onAir = useTournamentObs('Turnier');
  const visibility = useDocumentVisibility();
  const shown = computed(() => visible.value && visibility.value === 'visible');
  let sound: ReturnType<typeof createSoundtrack> | undefined;
  let pace: Pace = 'normal';
  let running: Sequence | undefined;
  let raf = 0;

  onMounted(() => {
    try {
      sound = createSoundtrack();
    } catch (error) {
      console.warn('Tournament audio unavailable', error);
    }
  });
  function cancelPlayback() {
    cancelAnimationFrame(raf);
    sound?.stop();
    running = undefined;
    frame.value = undefined;
    opening.value = false;
  }
  function reset() {
    cancelPlayback();
    intro.value = false;
    recap.value = false;
  }
  function tick() {
    if (!running) {
      return;
    }
    const now = performance.now();
    const next = frameAt(running, now);
    const current = frame.value;
    if (current?.progress !== next.progress || current.tossMs !== next.tossMs
      || current.won !== next.won || current.celebrating !== next.celebrating) {
      frame.value = next;
    }
    if (now < running.end) {
      raf = requestAnimationFrame(tick);
    } else {
      running = undefined;
    }
  }

  function present(action: 'replay' | 'reveal' | 'coin' | 'crown', result: TournamentResult, crowned: boolean) {
    if (!running || action === 'replay' || action === 'reveal') {
      reset();
    }
    const previous = running;
    running = sequence(action, result.decision, pace, crowned, performance.now() + 50, previous);
    if (onAir.value) {
      if (running.toss !== undefined && previous?.toss === undefined) {
        sound?.play('coin', running.toss);
      }
      if (running.won !== undefined && previous?.won === undefined) {
        sound?.play('result', running.won);
      }
      if (running.crown !== undefined && previous?.crown === undefined) {
        sound?.play('champion', running.crown);
      }
    }
    cancelAnimationFrame(raf);
    tick();
  }

  // BMB-415 notifies synchronously after replacing the snapshot. A silent
  // revision (poll, gap, bulk result or recovery) must bypass the entire show.
  let confirmed: number | undefined;
  const offTransition = tournament.onTransition((event, state) => {
    const match = selected.value;
    if (!shown.value || !onAir.value || view.value !== 'match' || !match) {
      return;
    }
    if (event.action === 'reveal' || event.action === 'coin' || event.action === 'crown') {
      confirmed = state.revision;
    }
    const result = state.results.find(item => item.matchId === match.id);
    if (!result) {
      return;
    }
    const crowned = match.side === 'final' && state.champion?.entryId === result.winnerEntryId;
    const action = liveAction(event, match, result, crowned);
    if (action) {
      present(action, result, crowned);
    }
  });
  watch(snapshot, (state) => {
    if (!state || state.revision !== confirmed) {
      cancelPlayback();
    }
    confirmed = undefined;
  });
  // A missing snapshot during recovery isn't a change of matchup.
  const matchup = computed<string | undefined>(previous => snapshot.value
    ? `${snapshot.value.year}:${selected.value?.id}`
    : previous);
  watch([view, matchup], reset, { flush: 'sync' });
  watch([shown, onAir], cancelPlayback, { flush: 'sync' });
  watch(onAir, (live) => {
    if (live) {
      void tournament.resync();
    }
  }, { flush: 'sync' });
  const { on } = useEventStreamComposable();
  const offDisconnect = on('eventstream.disconnected', cancelPlayback);
  const offOpen = on('eventstream.open', cancelPlayback);
  useEventListener(window, 'pagehide', cancelPlayback);
  onBeforeUnmount(() => {
    offTransition();
    offDisconnect();
    offOpen();
    reset();
    sound?.close();
  });

  function key(event: KeyboardEvent) {
    const match = selected.value;
    const state = snapshot.value;
    if (!match || !state || !shown.value || event.altKey || event.ctrlKey || event.metaKey || event.repeat) {
      return;
    }
    sound?.resume();
    const input = event.key.toLowerCase();
    if (input === '1' || input === '2' || input === '3') {
      if (!running) {
        pace = input === '1'
          ? 'quick'
          : input === '2'
            ? 'normal'
            : 'dramatic';
      }
      return;
    }
    if (input === 'enter' && recap.value) {
      recap.value = false;
      return;
    }
    if (input !== 'o' && input !== 'j' && input !== 'p') {
      navigation.key(event);
      return;
    }
    if (running || match.bye || !match.first.entryId || !match.second.entryId) {
      return;
    }
    if (input === 'p') {
      const result = state.results.find(item => item.matchId === match.id);
      if (result) {
        navigation.show('match');
        present('replay', result, match.side === 'final' && state.champion?.entryId === result.winnerEntryId);
      }
      return;
    }
    if (input === 'j' && match.side !== 'final') {
      return;
    }
    navigation.show('match');
    if (!intro.value) {
      reset();
      opening.value = true;
      intro.value = true;
      if (onAir.value) {
        sound?.play('opening', performance.now());
      }
    }
    recap.value = input === 'j';
  }
  return { key, frame, opening, intro, recap };
}

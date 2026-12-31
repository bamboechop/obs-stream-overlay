import type { Ref } from 'vue';
import type { useNavigation } from './navigation';
import type { Pace, RevealFrame, Sequence } from './reveal';
import type { provideTournament } from '@/composables/tournament.composable';
import type { HeldMatch, PresentationReply } from '@/services/tournament-controls';
import type { TournamentResult } from '@/services/tournament.service';
import { useDocumentVisibility, useEventListener } from '@vueuse/core';
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { useEventStreamComposable } from '@/composables/event-stream.composable';
import { useTournamentObs } from '@/composables/tournament-obs.composable';
import { frameAt, liveAction, sequence } from './reveal';
import { createSoundtrack } from './sound';

// Hide the outgoing board before the source goes idle. On return, don't expose
// cached results or accept selections until the public reader responds.
export function useSceneReady(
  tournament: ReturnType<typeof provideTournament>,
  visible: Readonly<Ref<boolean>>,
  sourceActive: Readonly<Ref<boolean | undefined>>,
) {
  const visibility = useDocumentVisibility();
  const shown = computed(() => sourceActive.value !== false && visible.value && visibility.value === 'visible');
  const ready = ref(shown.value);
  watch([sourceActive, visible, visibility], () => {
    ready.value = false;
    if (shown.value) {
      void tournament.resync();
    }
  }, { flush: 'sync' });
  watch(tournament.updates, () => {
    ready.value = shown.value;
  }, { flush: 'sync' });
  return ready;
}

export function usePresentation(
  tournament: ReturnType<typeof provideTournament>,
  navigation: ReturnType<typeof useNavigation>,
  shown: Readonly<Ref<boolean>>,
  sourceActive: Readonly<Ref<boolean | undefined>>,
) {
  const { snapshot } = tournament;
  const { selected, view } = navigation;
  const opening = ref(false);
  const hold = ref<'unpublished' | 'intro'>();
  const anonymous = computed(() => !!hold.value);
  const recap = ref(false);
  const frame = shallowRef<RevealFrame>();
  let pace: Pace = 'normal';
  const onAir = useTournamentObs('Turnier', {
    present: control,
    pace: () => pace,
  });
  let sound: ReturnType<typeof createSoundtrack> | undefined;
  let running: Sequence | undefined;
  let raf = 0;
  let holdId: string | undefined;
  let connected = false;

  function interrupt() {
    holdId = undefined;
    cancelPlayback();
  }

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
    hold.value = undefined;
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
    running = sequence(action, result, pace, crowned, performance.now() + 50, previous);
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
  watch([view, matchup], () => {
    holdId = undefined;
    reset();
    // Duell can show an unpublished pair silently. A later bulk read must
    // not opt that pair into the result or consume its first Intro cue.
    if (view.value === 'match' && !snapshot.value?.results.some(item => item.matchId === selected.value?.id)) {
      hold.value = 'unpublished';
    }
  }, { flush: 'sync' });
  watch([shown, onAir], interrupt, { flush: 'sync' });
  watch(snapshot, (state) => {
    if (!state) {
      holdId = undefined;
    }
  }, { flush: 'sync' });
  watch(onAir, (live) => {
    if (live) {
      void tournament.resync();
    }
  }, { flush: 'sync' });
  const { on } = useEventStreamComposable();
  const offDisconnect = on('eventstream.disconnected', () => {
    connected = false;
    interrupt();
  });
  const offOpen = on('eventstream.open', () => {
    connected = true;
    interrupt();
  });
  useEventListener(window, 'pagehide', interrupt);
  onBeforeUnmount(() => {
    offTransition();
    offDisconnect();
    offOpen();
    reset();
    sound?.close();
  });

  function heldMatch(): HeldMatch | undefined {
    const match = selected.value;
    const state = snapshot.value;
    if (!holdId || sourceActive.value !== true || !connected || !onAir.value || view.value !== 'match' || !match || !state || recap.value
      || match.bye || !match.first.entryId || !match.second.entryId || state.currentRound !== match.round) {
      return;
    }
    const result = state.results.find(item => item.matchId === match.id);
    if (!result && state.phase !== 'closed' && state.phase !== 'partial') {
      return;
    }
    return {
      holdId,
      year: state.year,
      round: match.round,
      matchId: match.id,
      decision: result?.decision ?? 'hidden',
    };
  }

  // Only an explicit Deck introduction or matchup establishes a new hold.
  // A probe after navigation, loss of Program or reconnect cannot renew one.
  function control(command: string): PresentationReply {
    if (command === 'refresh') {
      void tournament.resync();
      return { accepted: true };
    }
    if (!shown.value || !selected.value || !snapshot.value) {
      return { accepted: false };
    }
    if (command === 'inspect' || command === 'confirm') {
      const held = heldMatch();
      return { accepted: !!held, held };
    }
    if (command === 'matchup' && (selected.value.bye || !selected.value.first.entryId || !selected.value.second.entryId)) {
      return { accepted: false };
    }
    const accepted = perform(command);
    if (accepted && (command === 'intro' || command === 'matchup')) {
      holdId = sourceActive.value === true
        ? crypto.randomUUID()
        : undefined;
      return {
        accepted,
        held: heldMatch(),
      };
    }
    return { accepted };
  }

  function perform(command: string): boolean {
    const match = selected.value;
    const state = snapshot.value;
    if (!match || !state || !shown.value) {
      return false;
    }
    if (command === 'quick' || command === 'normal' || command === 'dramatic') {
      if (running) {
        return false;
      }
      pace = command;
      return true;
    }
    if (command === 'matchup') {
      if (recap.value) {
        opening.value = false;
        recap.value = false;
        return true;
      }
      // Recovery keeps an introduction anonymous. Duell explicitly opts in
      // to the saved score without starting a replay or its soundtrack.
      if (anonymous.value && state.results.some(item => item.matchId === match.id)) {
        reset();
      }
    }
    if (command !== 'intro' && command !== 'recap' && command !== 'replay') {
      return navigation.navigate(command);
    }
    if (running || match.bye || !match.first.entryId || !match.second.entryId) {
      return false;
    }
    if (command === 'replay') {
      const result = state.results.find(item => item.matchId === match.id);
      if (result) {
        holdId = undefined;
        navigation.show('match');
        present('replay', result, match.side === 'final' && state.champion?.entryId === result.winnerEntryId);
      }
      return !!result;
    }
    if (command === 'recap' && match.side !== 'final') {
      return false;
    }
    holdId = undefined;
    navigation.show('match');
    if (hold.value !== 'intro') {
      reset();
      opening.value = true;
      hold.value = 'intro';
      if (onAir.value) {
        sound?.play('opening', performance.now());
      }
    }
    recap.value = command === 'recap';
    return true;
  }

  function key(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || !shown.value) {
      return;
    }
    sound?.resume();
    const bindings: Record<string, string> = {
      1: 'quick',
      2: 'normal',
      3: 'dramatic',
      o: 'intro',
      j: 'recap',
      p: 'replay',
      enter: 'matchup',
    };
    const input = event.key.toLowerCase();
    if (Object.hasOwn(bindings, input)) {
      perform(bindings[input]!);
    } else {
      navigation.key(event);
    }
  }
  return {
    key,
    frame,
    opening,
    anonymous,
    recap,
  };
}

<template>
  <div
    class="flex h-dvh w-dvw items-center justify-center overflow-hidden"
    :class="{ invisible: !ready }"
    lang="de">
    <WindowFrame
      :active="active !== false && available && !!snapshot"
      class="tournament"
      icon-path="/modern/programs/toasty.icon.webp"
      :style="{ transform: `scale(${Math.min(windowWidth / 1920, windowHeight / 1260)})` }"
      :title="`Toasty des Jahres${snapshot ? ` ${snapshot.year}` : ''}`">
      <main>
        <template v-if="available && snapshot && selected">
          <FinalRecap
            v-if="recap"
            :class="{ opening }"
            :match="selected"
            :state="snapshot" />
          <Matchup
            v-else-if="view === 'match' || view === 'title'"
            :class="{ opening }"
            :frame
            :last
            :match="selected"
            :result="view === 'match' && !anonymous ? results.get(selected.id) : undefined"
            :state="snapshot"
            :title-only="view === 'title'" />
          <template v-else>
            <header>
              <h1>{{ heading }}</h1>
              <span class="phase">
                <span
                  v-if="view !== 'round' || round !== snapshot.currentRound"
                  class="text-white/65">{{ roundName(snapshot.currentRound, last) }}</span>
                {{ phases[snapshot.phase] }}
              </span>
            </header>
            <Bracket
              :boxes
              :dragging
              :last
              :position
              :results
              :selected
              :state="snapshot"
              :view
              @choose="choose"
              @lostpointercapture="up"
              @pointercancel="up"
              @pointerdown="down"
              @pointermove="move"
              @pointerup="up"
              @wheel.prevent="wheel" />
          </template>
        </template>
        <p
          v-else
          class="grid h-full place-items-center text-5xl text-white/70">
          {{ available ? 'Noch kein Turnier veröffentlicht' : 'Turnier gerade nicht verfügbar' }}
        </p>
      </main>
    </WindowFrame>
  </div>
</template>

<script lang="ts" setup>
import { useEventListener, useWindowSize } from '@vueuse/core';
import { computed, onBeforeUnmount, provide, ref, watch } from 'vue';
import WindowFrame from '@/components/desktop/WindowFrame.vue';
import { adjacent, matchName, roundName } from '@/components/tournament/bracket';
import Bracket from '@/components/tournament/Bracket.vue';
import FinalRecap from '@/components/tournament/FinalRecap.vue';
import Matchup from '@/components/tournament/Matchup.vue';
import { useNavigation } from '@/components/tournament/navigation';
import { portraitRecovery } from '@/components/tournament/portrait';
import { usePresentation, useSceneReady } from '@/components/tournament/presentation';
import { useEventStreamComposable } from '@/composables/event-stream.composable';
import { provideTournament } from '@/composables/tournament.composable';
import { tournamentImageUrl } from '@/services/tournament.service';

const { width: windowWidth, height: windowHeight } = useWindowSize();
const tournament = provideTournament();
const { snapshot, available } = tournament;
// A preview can render before OBS says anything. Only a source-local
// activation is evidence that this document has been on Program.
const active = ref<boolean>();
const visible = ref(true);
const ready = useSceneReady(tournament, visible, active);
const navigation = useNavigation(snapshot, ready);
const { view, selected, last, round, boxes, position, dragging, choose, wheel, down, move, up } = navigation;
const results = computed(() => new Map(snapshot.value?.results.map(result => [result.matchId, result])));
const phases = {
  ready: 'Vor dem Start',
  open: 'Abstimmung offen',
  closed: 'Abstimmung beendet',
  partial: 'Erste Ergebnisse',
  revealed: 'Ergebnisse',
  crowned: 'Turnier beendet',
};
const heading = computed(() => {
  switch (view.value) {
    case 'left': return 'Linke Hälfte';
    case 'right': return 'Rechte Hälfte';
    case 'round': return roundName(round.value, last.value);
    case 'focus': return selected.value && matchName(selected.value, last.value);
    default: return 'Der Weg ins Finale';
  }
});

// Warm the same archived URLs that the left/right keys will show, skipping byes.
const neighbours = computed(() => {
  const state = snapshot.value;
  const match = selected.value;
  if (!state || !match || (view.value !== 'match' && view.value !== 'title' && view.value !== 'focus')) {
    return [];
  }
  return ([-1, 1] as const).flatMap((direction) => {
    const next = adjacent(state, match, direction);
    return [next?.first.entryId, next?.second.entryId].flatMap(id =>
      id
        ? [
            tournamentImageUrl(import.meta.env.VITE_DIE_TOASTEREI_BASE_URL, state.year, id),
          ]
        : []);
  });
});
const preloaded = new Map<string, HTMLImageElement>();
watch(neighbours, (urls) => {
  for (const url of preloaded.keys()) {
    if (!urls.includes(url)) {
      preloaded.delete(url);
    }
  }
  for (const url of urls) {
    if (!preloaded.has(url)) {
      const image = new Image();
      image.src = url;
      preloaded.set(url, image);
    }
  }
});

const recovery = ref(0);
provide(portraitRecovery, recovery);
function recoverPortraits() {
  recovery.value++;
}
const { on } = useEventStreamComposable();
onBeforeUnmount(on('eventstream.open', recoverPortraits));
useEventListener(window, 'online', recoverPortraits);
useEventListener(document, 'visibilitychange', () => {
  if (!document.hidden) {
    recoverPortraits();
  }
});

const { key, frame, opening, anonymous, recap } = usePresentation(tournament, navigation, ready, active);
useEventListener(window, 'obsSourceActiveChanged', (event: CustomEvent<{ active: boolean }>) => {
  active.value = event.detail.active;
  if (active.value) {
    recoverPortraits();
  }
});
useEventListener(window, 'obsSourceVisibleChanged', (event: CustomEvent<{ visible: boolean }>) => {
  visible.value = event.detail.visible;
  if (visible.value) {
    recoverPortraits();
  }
});
useEventListener(window, 'keydown', key);
useEventListener(window, 'pointerup', up);
useEventListener(window, 'blur', up);
</script>

<style scoped>
.tournament {
  width: 1920px;
  height: 1260px;
  font-size: 26px;
  line-height: 36px;
  flex-shrink: 0;
}
main {
  background: #0e0e10;
  border-radius: 3px;
  color: white;
  user-select: none;
  flex: 1;
  padding: 0 35px;
}
header {
  display: flex;
  height: 120px;
  align-items: center;
  justify-content: space-between;
  padding: 0 14px 0 62px;
}
h1 {
  font-size: 52px;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.2;
}
.phase {
  display: flex;
  gap: 32px;
  font-size: 30px;
  font-weight: 600;
  color: #c3df38;
}
</style>

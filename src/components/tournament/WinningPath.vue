<template>
  <div
    v-if="next"
    class="path">
    <strong>{{ next.side === 'final' ? 'Im Finale' : 'Eine Runde weiter' }}</strong>
    <div class="route">
      <svg
        fill="none"
        height="90"
        viewBox="0 0 126 90"
        width="126">
        <path
          :d="line"
          pathLength="1"
          stroke="#ffd700"
          stroke-linejoin="round"
          stroke-width="5" />
      </svg>
      <div class="slots">
        <Portrait
          v-for="side in sides"
          :key="side"
          class="slot"
          :class="{ advanced: next[side].fromMatchId === match.id }"
          :entry-id="next[side].fromMatchId === match.id ? winner : next[side].entryId"
          :year="state.year" />
      </div>
    </div>
    <span v-if="next.side !== 'final'">{{ matchName(next, last) }}</span>
  </div>
  <strong v-else>{{ match.round === last - 1 ? 'Im Finale' : 'Eine Runde weiter' }}</strong>
</template>

<script lang="ts" setup>
import type { Snapshot } from './bracket';
import type { TournamentMatch } from '@/services/tournament.service';
import { computed } from 'vue';
import { matchName } from './bracket';
import Portrait from './Portrait.vue';

const { match, state } = defineProps<{
  state: Snapshot;
  match: TournamentMatch;
  last: number;
  winner: string;
}>();
const sides = ['first', 'second'] as const;
const next = computed(() => state.matches.find(target => sides.some(side => target[side].fromMatchId === match.id)));
const line = computed(() => `M0 45 H56 V${next.value?.first.fromMatchId === match.id
  ? 15
  : 75} H126`);
</script>

<style scoped>
.path, .route, .slots {
  display: flex;
  align-items: center;
}
.path {
  justify-content: center;
  gap: 20px;
  height: 120px;
  font-size: 30px;
  line-height: 36px;
  color: #ceced4;
}
.path strong { color: #ffd700; }
.path > span { font-size: 27px; }
.slots {
  flex-direction: column;
  gap: 6px;
}
.slot {
  width: 54px;
  height: 54px;
}
.advanced {
  overflow: hidden;
  border-radius: 10px;
  outline: 2px solid #ffd700;
}
@media (prefers-reduced-motion: no-preference) {
  .moving path {
    stroke-dasharray: 1;
    animation: trace 750ms 220ms ease-in-out both;
  }
  .moving .advanced {
    animation: arrive 300ms 910ms ease-out both;
  }
}
@keyframes trace {
  from { stroke-dashoffset: 1; }
  to { stroke-dashoffset: 0; }
}
@keyframes arrive {
  from { opacity: 0; transform: scale(0.8); }
}
</style>

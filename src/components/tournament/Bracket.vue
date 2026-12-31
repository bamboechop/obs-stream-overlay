<template>
  <div
    class="viewport"
    :class="{ dragging, zoomed: position.zoom > 1 }"
    :style="{ width: `${width}px`, height: `${height}px` }">
    <div
      :key="layoutKey(view, selected.round)"
      class="board"
      :style="{ transform }">
      <svg
        v-if="view !== 'round'"
        aria-hidden="true"
        fill="none"
        :height="height"
        stroke-linejoin="round"
        stroke-width="3"
        :width="width">
        <path
          v-for="line in lines"
          :key="line.id"
          :d="line.d"
          :stroke="line.known ? '#e5c358' : '#50505b'" />
      </svg>
      <div
        v-if="view === 'tree' && state.matches.some(match => match.bye)"
        class="legend">
        <SkipForward :size="30" /> Freilos
        <CircleHelp
          class="ml-5"
          :size="30" /> Noch offen
      </div>
      <button
        v-for="box in boxes"
        :key="box.match.id"
        :aria-label="matchName(box.match, last) + (box.match.bye ? ' – Freilos' : '')"
        class="pair"
        :class="{
          selected: selected.id === box.match.id,
          current: box.match.round === state.currentRound && !box.match.bye,
          detailed: view === 'round',
        }"
        :style="{
          '--size': `${(box.h - 4) * 0.86}px`,
          'width': `${box.w}px`,
          'height': `${box.h}px`,
          'left': `${box.x - box.w / 2}px`,
          'top': `${box.y - box.h / 2}px`,
        }"
        tabindex="-1"
        type="button"
        @click="$emit('choose', box.match)">
        <span
          v-if="box.match.side === 'final' && trophyFits(box, position)"
          class="final">
          <Trophy :size="50" />
          Finale
        </span>
        <span
          v-for="side in sides"
          :key="side"
          class="slot"
          :class="{
            won: isWinner(box.match, side),
            lost: results.get(box.match.id)?.eliminated?.entryId === box.match[side].entryId,
          }">
          <Portrait
            :bye="box.match.bye"
            class="picture"
            :entry-id="box.match[side].entryId"
            :year="state.year" />
          <span
            v-if="view === 'round'"
            class="votes">
            {{ results.get(box.match.id)?.[side].votes }}
          </span>
        </span>
        <span
          v-if="view === 'round'"
          class="number">
          <Coins
            v-if="results.get(box.match.id)?.decision.includes('coin')"
            aria-label="Münzentscheid"
            :size="32" />
          <template v-else-if="box.match.bye">Frei</template>
          <template v-else-if="box.match.side === 'final'">VS</template>
          <template v-else>#{{ box.match.position + 1 }}</template>
        </span>
      </button>
    </div>
  </div>
</template>

<script lang="ts" setup>
import type { Box, Snapshot, View } from './bracket';
import type { TournamentMatch, TournamentResult } from '@/services/tournament.service';
import { CircleHelp, Coins, SkipForward, Trophy } from '@lucide/vue';
import { computed } from 'vue';
import { height, layoutKey, matchName, paths, trophyFits, width } from './bracket';
import Portrait from './Portrait.vue';

const { boxes, view, results, position, dragging, selected, state, last } = defineProps<{
  boxes: Box[];
  view: View;
  results: Map<string, TournamentResult>;
  position: { x: number; y: number; zoom: number };
  dragging: boolean;
  selected: TournamentMatch;
  state: Snapshot;
  last: number;
}>();
defineEmits<{ choose: [match: TournamentMatch] }>();
const sides = ['first', 'second'] as const;
const lines = computed(() => paths(boxes, results).sort((a, b) => Number(a.known) - Number(b.known)));

// Interpolate screen offsets so an edge pair stays in frame throughout the zoom.
const transform = computed(() => {
  const { x, y, zoom } = position;
  return `translate(${width / 2 - x * zoom}px, ${height / 2 - y * zoom}px) scale(${zoom})`;
});

function isWinner(match: TournamentMatch, side: typeof sides[number]) {
  const id = match[side].entryId;
  return id && (match.bye || results.get(match.id)?.winnerEntryId === id);
}
</script>

<style scoped>
.viewport, .board {
  width: 100%;
  height: 100%;
  overflow: hidden;
  touch-action: none;
}
.board {
  transform-origin: 0 0;
  position: relative;
}
.legend {
  position: absolute;
  top: 74%;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 12px;
  color: #b6b6c1;
  font-size: 28px;
}
.zoomed { cursor: grab; }
.dragging { cursor: grabbing; }
.pair {
  position: absolute;
  display: flex;
  align-items: center;
  justify-content: space-evenly;
  border-radius: 12px;
  background: #222228;
  border: 2px solid #37373f;
  cursor: pointer;
}
.pair.current { border-color: #94ae21; }
.pair.selected {
  border-color: #d3f43a;
  box-shadow: 0 0 0 3px #aacc00, 0 0 28px #aacc0050;
}
.slot {
  height: 94%;
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: center;
  font-size: 30px;
  font-weight: 700;
}
/* Reserve the outline width in every slot and clip the art at the inner edge. */
.picture {
  height: 100%;
  aspect-ratio: 1;
  overflow: hidden;
  border: 3px solid transparent;
  border-radius: 15%;
}
.lost .picture { opacity: 0.4; }
.lost .votes { color: #c1c1c9; }
.won { color: #ffd700; }
.won .picture {
  outline: 3px solid #ffd700;
  outline-offset: -3px;
  background: #ffd70016;
}
.final {
  position: absolute;
  bottom: calc(100% + 20px);
  display: grid;
  justify-items: center;
  gap: 4px;
  color: #ffd700;
  font-weight: 700;
  font-size: 32px;
}
.detailed {
  display: grid;
  grid-template-columns: 1fr 82px 1fr;
  grid-template-rows: 100%;
  border-radius: 20px;
}
.detailed .slot {
  height: 86%;
  min-width: 0;
}
.detailed .slot + .slot {
  grid-column: 3;
  flex-direction: row-reverse;
}
.detailed .picture {
  width: min(60%, var(--size));
  height: auto;
  flex: none;
  object-fit: contain;
}
.votes {
  width: 3.5ch;
  flex: none;
  font-variant-numeric: tabular-nums;
}
.number {
  grid-area: 1 / 2;
  display: grid;
  justify-items: center;
  color: #d2d2dc;
  font-weight: 600;
  font-size: 30px;
}
@media (prefers-reduced-motion: no-preference) {
  .viewport:not(.dragging) .board {
    transition: transform 420ms cubic-bezier(.22,.75,.22,1);
  }
  .board { animation: layout-in 160ms ease-out; }
}
@keyframes layout-in {
  from { opacity: 0; }
}
</style>

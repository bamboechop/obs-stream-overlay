<template>
  <section class="recap">
    <h1>Der Weg ins Finale</h1>
    <div class="journeys">
      <div
        v-for="(path, side) in paths"
        :key="path.id ?? side">
        <Portrait
          class="finalist"
          :entry-id="path.id"
          :year="state.year" />
        <p v-if="!path.wins.length">
          Direkt im Finale
        </p>
        <div
          v-for="(win, index) in path.wins"
          :key="win.name"
          class="win"
          :style="{ animationDelay: `${index * 190}ms` }">
          <span>{{ win.name }}</span>
          <template v-if="win.opponent">
            <Coins
              v-if="win.coin"
              aria-label="Münzentscheid"
              :size="42" />
            <strong>{{ win.score }}</strong>
            <Portrait
              class="opponent"
              :entry-id="win.opponent"
              :year="state.year" />
          </template>
          <template v-else>
            Freilos <SkipForward :size="42" />
          </template>
        </div>
      </div>
    </div>
  </section>
</template>

<script lang="ts" setup>
import type { Snapshot } from './bracket';
import type { TournamentMatch } from '@/services/tournament.service';
import { Coins, SkipForward } from '@lucide/vue';
import { computed } from 'vue';
import { roundName } from './bracket';
import Portrait from './Portrait.vue';

const { state, match } = defineProps<{ state: Snapshot; match: TournamentMatch }>();
const paths = computed(() => [match.first, match.second].map(({ entryId: id }) => ({
  id,
  wins: state.matches.flatMap((prior) => {
    if (!id || prior.round >= match.round || (prior.first.entryId !== id && prior.second.entryId !== id)) {
      return [];
    }
    const result = state.results.find(item => item.matchId === prior.id && item.winnerEntryId === id);
    if (!prior.bye && !result) {
      return [];
    }
    const first = prior.first.entryId === id;
    const us = first ? 'first' : 'second';
    const them = first ? 'second' : 'first';
    return [
      {
        name: roundName(prior.round, match.round),
        opponent: prior[them].entryId,
        coin: result?.decision === 'coin',
        score: result && `${result[us].votes} : ${result[them].votes}`,
      },
    ];
  }),
})));
</script>

<style scoped>
.recap {
  text-align: center;
  padding-top: 68px;
  font-size: 36px;
}
h1 {
  font-size: 70px;
  font-weight: 700;
  line-height: 96px;
}
.journeys {
  display: grid;
  grid-template-columns: repeat(2, 730px);
  justify-content: center;
  gap: 140px;
}
.finalist {
  width: 300px;
  height: 300px;
  margin: 40px auto 54px;
  filter: drop-shadow(0 10px 20px #0009);
}
.win {
  display: flex;
  height: 106px;
  align-items: center;
  padding: 0 28px;
  margin-bottom: 12px;
  background: #222228;
  border-radius: 16px;
  gap: 22px;
  color: #ffd700;
}
.win span:first-child { margin-right: auto; color: #eee; }
.win strong { font-variant-numeric: tabular-nums; }
.opponent { width: 84px; height: 84px; }
@media (prefers-reduced-motion: no-preference) {
  .opening .win { animation: introduce 350ms ease-out both; }
}
@keyframes introduce {
  from { opacity: 0; transform: translateY(12px); }
}
</style>

<template>
  <section class="matchup">
    <header>
      <p>{{ matchName(match, last) }}</p>
      <h1>{{ heading }}</h1>
    </header>
    <div class="duel">
      <div
        v-for="entry in entries"
        :key="`${state.year}:${entry.side}:${entry.id}`"
        class="entry">
        <Portrait
          :bye="match.bye"
          class="portrait"
          :entry-id="entry.id"
          :year="state.year" />
        <div
          class="score"
          :class="{ invisible: !entry.score, winner: entry.winner }">
          <template v-if="entry.score">
            <div
              class="fill"
              :style="{ width: `${entry.score.percentage ?? 0}%` }"></div>
            <span>{{ entry.score.votes }} {{ entry.score.votes === 1 ? 'Stimme' : 'Stimmen' }}</span>
            <b v-if="entry.percent !== null">{{ entry.percent }} %</b>
          </template>
        </div>
        <div class="credit">
          <template v-if="entry.credit">
            <div
              v-fit-name
              class="whitespace-nowrap">
              {{ entry.credit.username ? `von ${entry.credit.username}` : 'Unbekannt' }}
            </div>
            <div class="text-white/65">
              KW {{ entry.credit.week }} ({{ entry.credit.weekEnd.split('-').reverse().join('.') }})
            </div>
          </template>
          <strong v-else-if="entry.winner || (entry.id && match.bye)">
            {{ final ? 'Finalsieg' : match.round === last - 1 ? 'Im Finale' : 'Eine Runde weiter' }}
          </strong>
        </div>
      </div>
      <div class="versus">
        <template v-if="coin">
          <Coins :size="112" />
          <span>{{ result?.decision === 'pending-coin' ? 'Münze werfen' : 'Münzentscheid' }}</span>
        </template>
        <SkipForward
          v-else-if="match.bye"
          :size="90" />
        <template v-else>
          VS
        </template>
      </div>
    </div>
  </section>
</template>

<script lang="ts" setup>
import type { Snapshot } from './bracket';
import type { TournamentMatch, TournamentResult } from '@/services/tournament.service';
import { Coins, SkipForward } from '@lucide/vue';
import { computed } from 'vue';
import { matchName } from './bracket';
import Portrait from './Portrait.vue';

const { state, match, last, result } = defineProps<{
  state: Snapshot;
  match: TournamentMatch;
  last: number;
  result?: TournamentResult;
}>();

const final = computed(() => match.side === 'final');
const coin = computed(() => result?.decision === 'pending-coin' || result?.decision === 'coin');
const heading = computed(() => {
  if (match.bye) {
    return 'Freilos';
  }
  if (result?.decision === 'pending-coin') {
    return result.first.votes === 0
      ? 'Keine Stimmen – die Münze entscheidet'
      : 'Gleichstand – die Münze entscheidet';
  }
  if (final.value && state.champion) {
    return `Toasty des Jahres ${state.year}`;
  }
  if (result) {
    return result.decision === 'coin'
      ? 'Per Münzwurf entschieden'
      : 'Das Ergebnis';
  }
  if (final.value) {
    return 'Wer wird Toasty des Jahres?';
  }
  return match.round === last - 1
    ? 'Wer zieht ins Finale ein?'
    : 'Wer kommt weiter?';
});

// Measure after insertion. A template ref can run before the grid has a width.
function fitName(element: HTMLElement) {
  element.style.fontSize = '';
  if (element.scrollWidth > element.clientWidth) {
    element.style.fontSize = `${(element.clientWidth - 2) / element.scrollWidth}em`;
  }
}
const vFitName = { mounted: fitName, updated: fitName };

const entries = computed(() => (['first', 'second'] as const).map((side) => {
  const id = match[side].entryId;
  const winner = !!id && result?.winnerEntryId === id;
  const first = result?.first.percentage;
  const percent = first == null
    ? null
    : side === 'first'
      ? Math.round(first)
      : 100 - Math.round(first);
  // Credits are local to the loss or crowned final, never an earlier win.
  const credit = final.value && winner && state.champion?.entryId === id
    ? state.champion
    : result?.eliminated?.entryId === id
      ? result.eliminated
      : null;
  return {
    id,
    side,
    winner,
    credit,
    percent,
    score: result?.[side],
  };
}));
</script>

<style scoped>
.matchup {
  text-align: center;
  padding-top: 76px;
}
header {
  height: 212px;
  color: #ceced4;
  font-size: 40px;
  line-height: 60px;
}
h1 {
  margin-top: 14px;
  font-weight: 700;
  font-size: 76px;
  line-height: 100px;
  color: white;
}
.duel {
  display: grid;
  grid-template-columns: 620px 360px 620px;
  justify-content: center;
}
.entry {
  display: grid;
  justify-items: center;
  grid-template-rows: 540px 98px 120px;
  gap: 34px;
  min-width: 0;
}
.entry:nth-child(2) {
  grid-column: 3;
}
.portrait {
  width: 540px;
  height: 540px;
  filter: drop-shadow(0 10px 20px #0009);
}
.versus {
  grid-area: 1 / 2;
  height: 540px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  font-weight: 800;
  font-size: 100px;
}
.versus:has(span) {
  gap: 22px;
  color: #ffd700;
  font-size: 38px;
}
.score {
  width: 100%;
  position: relative;
  isolation: isolate;
  overflow: hidden;
  border-radius: 22px;
  background: #ffffff10;
  border: 3px solid #ffffff20;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 28px;
  font-size: 40px;
  font-variant-numeric: tabular-nums;
}
.fill {
  position: absolute;
  inset: 0;
  background: #292b51;
  z-index: -1;
}
.winner {
  border-color: #ffd700;
  box-shadow: 0 0 26px #ffd70025;
}
strong, .winner {
  color: #ffd700;
}
.winner .fill {
  background: #ffd70025;
}
.credit {
  width: 100%;
  min-width: 0;
  font-size: 36px;
  line-height: 52px;
}
</style>

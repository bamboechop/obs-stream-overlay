<template>
  <section
    class="matchup"
    :class="{ playing: frame }">
    <header>
      <p>{{ matchName(match, last) }}</p>
      <h1 :key="heading">
        {{ heading }}
      </h1>
    </header>
    <div
      v-if="!titleOnly"
      class="duel">
      <div
        v-for="entry in entries"
        :key="`${state.year}:${entry.side}:${entry.id}`"
        class="entry">
        <Portrait
          :bye="match.bye"
          class="portrait"
          :class="{ victor: entry.winner }"
          :entry-id="entry.id"
          :year="state.year" />
        <div
          class="score"
          :class="{ invisible: !entry.score, winner: entry.winner }">
          <template v-if="entry.score">
            <div
              class="fill"
              :style="{ transform: `scaleX(${entry.score.fill})` }"></div>
            <span>{{ entry.score.votes }} {{ entry.score.votes === 1 ? 'Stimme' : 'Stimmen' }}</span>
            <b v-if="entry.percent !== null">{{ entry.percent }} %</b>
          </template>
        </div>
        <div class="credit">
          <div
            v-if="entry.credit"
            class="byline">
            <div
              v-fit-name
              class="whitespace-nowrap">
              {{ entry.credit.username ? `von ${entry.credit.username}` : 'Unbekannt' }}
            </div>
            <div class="text-white/65">
              KW {{ entry.credit.week }} ({{ entry.credit.weekEnd.split('-').reverse().join('.') }})
            </div>
          </div>
          <strong v-else-if="entry.winner && final">Finalsieg</strong>
          <WinningPath
            v-else-if="entry.id && (entry.winner || match.bye)"
            :class="{ moving: frame }"
            :last
            :match
            :state
            :winner="entry.id" />
        </div>
      </div>
      <div class="versus">
        <GoldCoin
          v-if="toss && result?.winnerEntryId"
          :match
          :ms="frame?.tossMs ?? 2600"
          :winner="result.winnerEntryId"
          :year="state.year" />
        <template v-else-if="tie">
          <Coins :size="112" />
          <span>{{ result?.decision === 'pending-coin' ? 'Münze werfen' : 'Gleichstand' }}</span>
        </template>
        <SkipForward
          v-else-if="match.bye"
          :size="90" />
        <template v-else>
          VS
        </template>
      </div>
    </div>
    <Champion
      v-if="!titleOnly && frame?.celebrating && final && state.champion && state.champion.entryId === result?.winnerEntryId"
      :credit="state.champion"
      :year="state.year" />
  </section>
</template>

<script lang="ts" setup>
import type { Snapshot } from './bracket';
import type { RevealFrame } from './reveal';
import type { TournamentMatch, TournamentResult } from '@/services/tournament.service';
import { Coins, SkipForward } from '@lucide/vue';
import { computed } from 'vue';
import { matchName } from './bracket';
import Champion from './Champion.vue';
import { vFitName } from './fitName';
import GoldCoin from './GoldCoin.vue';
import Portrait from './Portrait.vue';
import WinningPath from './WinningPath.vue';

const { state, match, last, titleOnly, result, frame } = defineProps<{
  state: Snapshot;
  match: TournamentMatch;
  last: number;
  titleOnly?: boolean;
  result?: TournamentResult;
  frame?: RevealFrame;
}>();

const final = computed(() => match.side === 'final');
const progress = computed(() => frame?.progress ?? 1);
const decided = computed(() => !frame || frame.won);
const tie = computed(() => progress.value === 1 && (result?.decision === 'pending-coin' || result?.decision === 'coin'));
const toss = computed(() => result?.decision === 'coin' && (decided.value || frame?.tossMs !== undefined));
const heading = computed(() => {
  if (match.bye) {
    return 'Freilos';
  }
  if (titleOnly || !result) {
    if (final.value) {
      return 'Wer wird Toasty des Jahres?';
    }
    return match.round === last - 1
      ? 'Wer zieht ins Finale ein?'
      : 'Wer kommt weiter?';
  }
  if (progress.value < 1) {
    return 'Die Stimmen werden gezählt';
  }
  if (tie.value && (!decided.value || result.decision === 'pending-coin')) {
    return result.first.votes === 0
      ? 'Keine Stimmen – die Münze entscheidet'
      : 'Gleichstand – die Münze entscheidet';
  }
  if (final.value && state.champion && !frame) {
    return `Toasty des Jahres ${state.year}`;
  }
  return result.decision === 'coin'
    ? 'Per Münzwurf entschieden'
    : 'Das Ergebnis';
});

const entries = computed(() => (['first', 'second'] as const).map((side) => {
  const id = match[side].entryId;
  const winner = decided.value && !!id && result?.winnerEntryId === id;
  const first = result?.first.percentage;
  const percent = first == null
    ? null
    : side === 'first'
      ? Math.round(first)
      : 100 - Math.round(first);
  // Credits are local to the loss or crowned final, never an earlier win.
  const credit = !decided.value
    ? null
    : final.value && winner && !frame && state.champion?.entryId === id
      ? state.champion
      : result?.eliminated?.entryId === id
        ? result.eliminated
        : null;
  return {
    id,
    side,
    winner,
    credit,
    percent: percent === null
      ? null
      : Math.round(percent * progress.value),
    score: result && {
      votes: Math.round(result[side].votes * progress.value),
      fill: (result[side].percentage ?? 0) * progress.value / 100,
    },
  };
}));
</script>

<style scoped>
.matchup {
  position: relative;
  height: 100%;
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
  position: relative;
  grid-area: 1 / 2;
  height: 540px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  font-weight: 800;
  font-size: 100px;
}
.versus:has(> span) {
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
  transform-origin: left;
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
.victor {
  filter: drop-shadow(0 10px 20px #0009) drop-shadow(0 0 32px #ffcf323d);
}
@media (prefers-reduced-motion: no-preference) {
  .opening header, .opening .portrait, .opening .versus {
    animation: appear 360ms ease-out both;
  }
  .opening .entry:first-child .portrait { animation-delay: 150ms; }
  .opening .entry:nth-child(2) .portrait { animation-delay: 410ms; }
  .opening .versus { animation-delay: 730ms; }
  .playing .score { animation: appear 180ms ease-out; }
  /* Animate gold in only. A replay must lose the prior winner on its first frame. */
  .playing .victor { transition: filter 400ms ease; }
  .playing .winner { transition: border-color 300ms, box-shadow 300ms, color 300ms; }
  .playing .winner .fill { transition: background-color 300ms; }
  .playing .credit > * { animation: appear 450ms 180ms ease-out both; }
  .playing h1, .playing .versus > span { animation: appear 220ms ease-out; }
  .playing .winner::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(110deg, transparent 40%, #ffefac33 50%, transparent 60%) 100% 0 / 300% 100%;
    animation: gleam 850ms ease-out both;
  }
}
@keyframes appear {
  from { opacity: 0; }
}
@keyframes gleam {
  from { background-position: 100% 0; }
  to { background-position: 0 0; }
}
</style>

<template>
  <div
    class="stage"
    aria-hidden="true">
    <div
      class="shadow"
      :style="{ opacity: 0.75 - height * 0.6, transform: `scaleX(${1 - height * 0.48})` }"></div>
    <div
      class="coin"
      :style="{
        'transform': `translate(${pose.drift}px, ${-pose.lift}px) rotateZ(${pose.bank}deg) rotateX(${pose.pitch}deg)`,
        '--rest': winner === match.second.entryId ? '180deg' : '0deg',
        '--shine': `${50 + 62 * Math.sin(pose.pitch * Math.PI / 180)}%`,
      }">
      <i
        v-for="n in 48"
        :key="n"
        :style="{ transform: `rotateZ(${n * 7.5}deg) translateY(-115px) rotateX(90deg)` }"></i>
      <div
        v-for="side in sides"
        :key="side"
        class="face"
        :class="side">
        <Portrait
          class="relief"
          :entry-id="match[side].entryId"
          :year />
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import type { TournamentMatch } from '@/services/tournament.service';
import { computed } from 'vue';
import Portrait from './Portrait.vue';
import { coinPose } from './reveal';

const { match, ms, winner } = defineProps<{
  year: number;
  match: TournamentMatch;
  winner: string;
  ms: number;
}>();
const sides = ['first', 'second'] as const;
const pose = computed(() => coinPose(ms, winner === match.second.entryId));
const height = computed(() => pose.value.lift / 286);
</script>

<style scoped>
.stage {
  position: absolute;
  inset: 0;
  perspective: 1300px;
}
.shadow {
  position: absolute;
  left: 54px;
  bottom: -6px;
  width: 252px;
  height: 38px;
  background: radial-gradient(ellipse, #e4a83670, transparent 70%);
}
.coin {
  position: absolute;
  width: 232px;
  height: 232px;
  left: 64px;
  top: 286px;
  transform-style: preserve-3d;
  will-change: transform;
}
.coin i {
  position: absolute;
  top: 106px;
  left: 108px;
  width: 16px;
  height: 20px;
  background: repeating-linear-gradient(90deg, #ae6818, #f8cf66 2px, #734311 4px);
}
.face {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  backface-visibility: hidden;
  border-radius: 50%;
  border: 2px solid #fff0ae;
  background: conic-gradient(from 25deg, #fac357, #fff4bf, #b5701c, #ffe798, #edb641, #fff3ac, #aa5a0d, #fac357);
  box-shadow: inset 0 0 0 3px #8a4c1670;
  transform: translateZ(10px);
  overflow: hidden;
}
.face.second {
  transform: rotateX(180deg) translateZ(10px);
}
.face::before, .face::after {
  content: '';
  position: absolute;
  inset: 11px;
  border-radius: 50%;
  background: linear-gradient(145deg, #bd771e, #ffe89c 36%, #d4922d 82%);
  box-shadow: inset 1px 3px 8px #723b04ab, 1px 2px 2px #fff3ac;
  border: 3px dotted #9750078c;
}
.face::after {
  inset: 0;
  border: 0;
  box-shadow: none;
  background: linear-gradient(125deg, transparent calc(var(--shine) - 25%), #fff7cc55 var(--shine), transparent calc(var(--shine) + 22%));
}
.relief {
  width: 158px;
  height: 158px;
  filter: grayscale(1) sepia(0.9) contrast(0.92) drop-shadow(0 2px 0 #fff7bc) drop-shadow(0 -2px 1px #643900);
  mix-blend-mode: luminosity;
  opacity: 0.78;
}
@media (prefers-reduced-motion: reduce) {
  .coin { transform: rotateX(var(--rest)) !important; }
  .shadow { display: none; }
}
</style>

<template>
  <div class="celebration">
    <div aria-hidden="true">
      <Portrait
        v-for="i in 16"
        :key="i"
        class="floating"
        :entry-id="credit.entryId"
        :style="{
          left: `${(i % 2 ? 89 : 1) + i * 5 % 6}%`,
          animationDelay: `${i * 190}ms`,
          width: `${70 + i % 4 * 8}px`,
        }"
        :year />
    </div>
    <Portrait
      class="champion"
      :entry-id="credit.entryId"
      :year />
    <div class="details">
      <Trophy
        class="cup"
        :size="148"
        :stroke-width="1.6" />
      <h2>Toasty des Jahres {{ year }}</h2>
      <p
        v-fit-name
        class="creator">
        {{ credit.username ? `von ${credit.username}` : 'Unbekannt' }}
      </p>
      <p class="week">
        KW {{ credit.week }} ({{ credit.weekEnd.split('-').reverse().join('.') }})
      </p>
      <div class="preview">
        <p>Vorschau · Twitch-Emote {{ year + 1 }}</p>
        <div class="message">
          <b>bamboechop</b> GG!
          <Portrait
            v-for="i in 3"
            :key="i"
            class="emote"
            :entry-id="credit.entryId"
            :year />
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import type { TournamentSnapshot } from '@/services/tournament.service';
import confetti from '@hiseb/confetti';
import { Trophy } from '@lucide/vue';
import { onBeforeUnmount, onMounted } from 'vue';
import { vFitName } from './fitName';
import Portrait from './Portrait.vue';

defineProps<{
  year: number;
  credit: NonNullable<TournamentSnapshot['champion']>;
}>();

// The first full chord of Champion lands at 1.18 s.
let burst: number;
let particles: HTMLCanvasElement | undefined;
onMounted(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return;
  }
  burst = window.setTimeout(() => {
    const previous = document.body.lastElementChild;
    for (const x of [0.2, 0.8]) {
      confetti({
        position: { x: innerWidth * x, y: innerHeight * 0.38 },
        count: 125,
        size: 1.65,
        velocity: 320,
        fade: true,
        color: [
          '#ffda48',
          '#fff4af',
          '#aacc00',
          '#f7f7ff',
        ],
      });
    }
    // The shared wheel effect appends its own canvas outside Vue. Hide only
    // the layer this burst created if the presenter leaves before it fades.
    const layer = document.body.lastElementChild;
    if (layer !== previous && layer instanceof HTMLCanvasElement) {
      particles = layer;
    }
  }, 1180);
});
onBeforeUnmount(() => {
  clearTimeout(burst);
  if (particles) {
    particles.style.visibility = 'hidden';
  }
});
</script>

<style scoped>
.celebration {
  position: absolute;
  inset: 0;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 80px;
  overflow: hidden;
  background: radial-gradient(ellipse 42% 60% at 29% 50%, #513713 0%, #211b13 49%, #0e0e10 88%);
}
.champion {
  width: 650px;
  height: 650px;
  filter: drop-shadow(0 14px 20px #000b) drop-shadow(0 0 42px #ffcf323d);
}
.details {
  width: 740px;
  line-height: 1.35;
}
.cup {
  margin: 0 auto 34px;
  color: #ffd700;
  fill: #ffd70024;
  filter: drop-shadow(0 0 26px #ffcf3259);
}
h2 {
  font-size: 58px;
  font-weight: 700;
}
.creator {
  white-space: nowrap;
  font-weight: 800;
  color: #ffd700;
  font-size: 84px;
  line-height: 120px;
}
.week {
  font-size: 37px;
  color: #ceced4;
}
.preview {
  margin-top: 85px;
  font-size: 36px;
}
.message {
  margin-top: 18px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border-radius: 12px;
  padding: 14px 24px;
  background: #222228;
  font-size: 26px;
}
.message b { color: #aacc00; }
.emote { width: 28px; height: 28px; }
.floating {
  position: absolute;
  top: 100%;
  width: 86px;
  height: 86px;
}
@media (prefers-reduced-motion: no-preference) {
  .celebration { animation: fade 350ms ease-out both; }
  .champion { animation: debut 840ms 290ms cubic-bezier(0.18, 0.85, 0.3, 1.2) both; }
  .creator, .week { animation: fade 400ms 1100ms ease-out both; }
  .cup { animation: debut 550ms 650ms cubic-bezier(0.18, 0.85, 0.3, 1.25) both; }
  .preview { animation: fade 650ms 1950ms ease-out both; }
  .floating { animation: rise 3400ms linear both; }
}
@keyframes fade {
  from { opacity: 0; }
}
@keyframes debut {
  from { transform: scale(0.75); opacity: 0; }
}
@keyframes rise {
  from { transform: rotate(-12deg); }
  to { transform: translateY(-1330px) rotate(25deg); opacity: 0.15; }
}
</style>

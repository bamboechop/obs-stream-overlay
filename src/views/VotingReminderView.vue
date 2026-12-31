<template>
  <aside
    v-if="notice"
    :key="notice.kind"
    class="voting-notice"
    :class="{ leaving: notice.leaving }">
    <h1>Toasty des Jahres {{ notice.year }}</h1>
    <p>{{ notice.round }}</p>
    <template v-if="notice.slide">
      <div class="carousel">
        <Transition name="rotate">
          <div
            :key="notice.slide.id"
            class="slide">
            <template v-if="'first' in notice.slide">
              <img
                alt=""
                :src="image(notice.year, notice.slide.first)" />
              <b>VS</b>
              <img
                alt=""
                :src="image(notice.year, notice.slide.second)" />
            </template>
            <template v-else>
              <Trophy class="trophy" />
              <strong>Der Sieger wird<br />Twitch-Emote {{ notice.year + 1 }}</strong>
            </template>
          </div>
        </Transition>
      </div>
      <p>Link zur Abstimmung · <strong>!turnier</strong></p>
    </template>
    <template v-else-if="notice.kind === 'open'">
      <h2>Abstimmung eröffnet</h2>
      <p>Jetzt mitmachen · <strong>!turnier</strong></p>
    </template>
    <template v-else>
      <h2>Abstimmung beendet</h2>
      <p>Danke fürs Mitmachen!</p>
    </template>
  </aside>
</template>

<script setup lang="ts">
import { Trophy } from '@lucide/vue';
import { useVotingReminder } from '@/composables/voting-reminder.composable';
import { tournamentImageUrl } from '@/services/tournament.service';
import { panelMotionMs } from '@/services/voting-reminder.service';

const notice = useVotingReminder();
const motion = `${panelMotionMs}ms`;
function image(year: number, entry: string) {
  return tournamentImageUrl(import.meta.env.VITE_DIE_TOASTEREI_BASE_URL, year, entry);
}
</script>

<style scoped>
.voting-notice {
  position: absolute;
  left: 0;
  top: 18vh;
  width: 35vw;
  padding: 1.8vw 6vw 1.8vw 1.7vw;
  color: white;
  font-size: 1.65vw;
  line-height: 1.3;
  background: linear-gradient(90deg, #222 0%, #222e 83%, #2220);
  transition-property: transform, opacity;
  transition-duration: v-bind(motion);
  transition-timing-function: cubic-bezier(0.4, 0, 0.2, 1);
}
@starting-style {
  .voting-notice {
    transform: translateX(-100%);
    opacity: 0;
  }
}
.voting-notice.leaving {
  transform: translateX(-100%);
  opacity: 0;
}
h1, h2, strong {
  font-size: 2.1vw;
  font-weight: 700;
}
h1 {
  margin-bottom: 0.35vw;
}
strong {
  color: #c4e538;
}
h2 {
  margin: 1.5vw 0 0.5vw;
}
.carousel {
  height: 9vw;
  margin: 1.5vw 0;
  position: relative;
  overflow: hidden;
}
.slide {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 1.2vw;
  font-size: 2.4vw;
}
img {
  width: 9vw;
  height: 9vw;
  object-fit: contain;
}
.trophy {
  width: 4.5vw;
  height: 4.5vw;
  color: #ffd700;
}
.slide strong {
  color: white;
  font-size: 1.85vw;
}
.rotate-enter-active, .rotate-leave-active {
  transition: transform 550ms ease, opacity 550ms ease;
}
.rotate-enter-from {
  transform: translateY(100%);
  opacity: 0;
}
.rotate-leave-to {
  transform: translateY(-100%);
  opacity: 0;
}
</style>

<template>
  <section class="panel overflow-hidden">
    <div class="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
      <h2 class="flex items-center gap-2 font-semibold">
        <span
          class="size-2 rounded-full bg-zinc-500"
          :class="{ 'bg-emerald-400!': message }"></span>
        Live preview
      </h2>
      <div class="flex items-center gap-2">
        <button
          aria-label="Transparency grid"
          :aria-pressed="background === 'grid'"
          class="grid-pattern"
          title="Transparency grid"
          @click="background = 'grid'"></button>
        <button
          aria-label="Gameplay background"
          :aria-pressed="background === 'game'"
          class="game"
          title="Gameplay background"
          @click="background = 'game'"></button>
        <input
          v-model="color"
          aria-label="Custom background color"
          :class="{ active: background === 'color' }"
          title="Custom background color"
          type="color"
          @click="background = 'color'"
          @input="background = 'color'" />
      </div>
    </div>

    <div
      ref="stage"
      class="flex min-h-[clamp(180px,calc(100dvh-550px),460px)] items-center justify-center overflow-hidden p-5"
      :class="{ 'grid-pattern': background === 'grid', 'game': background === 'game' }"
      :style="{ backgroundColor: color }">
      <ul
        v-if="message"
        ref="overlay"
        class="flex min-h-16 w-max shrink-0 items-end"
        :style="{ transform: `scale(${scale})` }"
        @animationcancel="resetScroll"
        @animationstart="captureScroll">
        <PreparedMessage
          :key="`${revision}-${maxWidth}`"
          :emote-assets
          :max-width
          :message />
      </ul>
      <p
        v-else
        class="rounded-lg bg-zinc-950/85 px-4 py-2 text-sm"
        role="status">
        {{ status }}
      </p>
    </div>
    <div class="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs text-zinc-400">
      <span>Background is preview only</span>
      <span
        v-if="message"
        class="font-geist-mono">
        {{ Math.ceil(width) }} × {{ Math.ceil(height) }} CSS px · {{ Math.round(scale * 100) }}%
        <strong class="text-zinc-200">→ MOV {{ Math.ceil(width) * exportScale }} × {{ Math.ceil(height) * exportScale }} px</strong>
      </span>
    </div>
    <div
      v-if="scroll"
      class="flex items-center gap-3 border-t border-zinc-800 px-5 py-3 text-sm">
      <button
        :aria-label="paused ? 'Play text scroll' : 'Pause text scroll'"
        @click="toggleScroll">
        <Play
          v-if="paused"
          :size="16" />
        <Pause
          v-else
          :size="16" />
      </button>
      <label class="flex min-w-0 flex-1 items-center gap-3">
        Text scroll
        <input
          class="min-w-0 flex-1"
          max="20"
          min="0"
          step="0.05"
          type="range"
          :value="seconds"
          @input="seek(($event.target as HTMLInputElement).valueAsNumber)" />
      </label>
      <span class="font-geist-mono text-xs">{{ seconds.toFixed(1) }} / 20 s</span>
    </div>
    <p
      v-if="scroll && duration < 15"
      class="px-5 pb-4 text-sm text-amber-300">
      Set at least 15 seconds to show the full scroll.
    </p>
  </section>
</template>

<script lang="ts" setup>
import type { PreparedChat } from '@/services/chat-composition.service';
import { Pause, Play } from '@lucide/vue';
import { useElementSize, useIntervalFn } from '@vueuse/core';
import { computed, ref, shallowRef, useTemplateRef, watch } from 'vue';
import PreparedMessage from './PreparedMessage.vue';

const props = defineProps<{
  message?: PreparedChat['message'];
  emoteAssets?: PreparedChat['emoteAssets'];
  exportScale: number;
  revision: number;
  status: string;
  maxWidth: number;
  duration: number;
}>();

const background = ref('grid');
const color = ref('#6276b1');
const { width: available } = useElementSize(useTemplateRef('stage'));
const { width, height } = useElementSize(useTemplateRef('overlay'));
const scale = computed(() => width.value
  ? Math.min(1, available.value / width.value)
  : 1);

const scroll = shallowRef<CSSAnimation>();
const paused = ref(false);
const seconds = ref(0);
const { pause, resume } = useIntervalFn(() => {
  seconds.value = Number(scroll.value?.currentTime ?? 0) % 20000 / 1000;
}, 100, { immediate: false });

watch([
  () => props.message,
  () => props.maxWidth,
], resetScroll);

function resetScroll() {
  pause();
  scroll.value = undefined;
  paused.value = false;
  seconds.value = 0;
}

function captureScroll(event: AnimationEvent) {
  if (event.animationName === 'message-content-scroll-up') {
    scroll.value = (event.target as Element).getAnimations().find(
      (animation): animation is CSSAnimation => animation instanceof CSSAnimation && animation.animationName === event.animationName,
    );
    if (scroll.value) {
      resume();
    }
  }
}

function toggleScroll() {
  if (paused.value) {
    scroll.value?.play();
    resume();
  } else {
    scroll.value?.pause();
    pause();
  }
  paused.value = !paused.value;
}

function seek(time: number) {
  if (!paused.value) {
    toggleScroll();
  }
  if (scroll.value) {
    scroll.value.currentTime = time * 1000;
    seconds.value = time;
  }
}
</script>

<style scoped>
.grid-pattern {
  background: repeating-conic-gradient(#292934 0 25%, #22222b 0 50%) 0 0 / 32px 32px;
}

.game {
  background: center / cover url('/modern/game-backgrounds/trackmania.jpg');
}

button[aria-pressed], input[type="color"] {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  border: 1px solid #ffffff26;
  cursor: pointer;
}

button[aria-pressed="true"], input.active {
  outline: 2px solid #b9a2ff;
  outline-offset: 2px;
}

input::-webkit-color-swatch-wrapper {
  padding: 0;
}

input::-webkit-color-swatch {
  border: 0;
  border-radius: 5px;
}
</style>

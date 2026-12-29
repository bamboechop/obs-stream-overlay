<template>
  <span
    v-if="url"
    :key="url"
    class="archive">
    <img
      v-if="poster"
      alt="Toasty vermisst"
      draggable="false"
      src="/toastys/missing.webp" />
    <img
      v-if="request"
      :key="request.id"
      alt="Toasty"
      :class="{ ready, pending: !ready }"
      draggable="false"
      :src="url"
      :onError="request.failed"
      :onLoad="request.loaded" />
  </span>
  <span
    v-else
    class="grid place-items-center rounded-[18%] border-2 border-dashed border-white/25 text-white/60">
    <SkipForward
      v-if="bye"
      aria-label="Freilos"
      size="65%" />
    <CircleHelp
      v-else
      aria-label="Noch offen"
      size="62%" />
  </span>
</template>

<script lang="ts" setup>
import { CircleHelp, SkipForward } from '@lucide/vue';
import { computed, inject, ref } from 'vue';
import { tournamentImageUrl } from '@/services/tournament.service';
import { portraitRecovery, usePortrait } from './portrait';

const { year, entryId, bye } = defineProps<{ year: number; entryId: string | null; bye?: boolean }>();
const url = computed(() => entryId && tournamentImageUrl(import.meta.env.VITE_DIE_TOASTEREI_BASE_URL, year, entryId));
const recovery = inject(portraitRecovery, ref(0));
const { request, ready, poster } = usePortrait(url, recovery);
</script>

<style scoped>
.archive {
  display: block;
  position: relative;
}
.archive img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
img.pending { opacity: 0; }
img.ready { opacity: 1; }
@media (prefers-reduced-motion: no-preference) {
  img.ready { animation: portrait-in 160ms ease-out; }
}
@keyframes portrait-in {
  from { opacity: 0; }
}
</style>

<template>
  <img
    v-if="url && !failed"
    alt="Toasty"
    class="object-contain"
    draggable="false"
    :src="url"
    @error="failed = true" />
  <span
    v-else
    class="grid place-items-center rounded-[18%] border-2 border-dashed border-white/25 text-white/60">
    <ImageOff
      v-if="url"
      aria-label="Bild fehlt"
      size="60%" />
    <SkipForward
      v-else-if="bye"
      aria-label="Freilos"
      size="65%" />
    <CircleHelp
      v-else
      aria-label="Noch offen"
      size="62%" />
  </span>
</template>

<script lang="ts" setup>
import { CircleHelp, ImageOff, SkipForward } from '@lucide/vue';
import { computed, ref, watch } from 'vue';
import { tournamentImageUrl } from '@/services/tournament.service';

const { year, entryId, bye } = defineProps<{ year: number; entryId: string | null; bye?: boolean }>();
const url = computed(() => entryId && tournamentImageUrl(import.meta.env.VITE_DIE_TOASTEREI_BASE_URL, year, entryId));
const failed = ref(false);
watch(url, () => {
  failed.value = false;
});
</script>

<template>
  <Transition name="slide-up-and-fade">
    <div v-show="enabled">
      <template v-if="category === 'Crysis Remastered'">
        <CrysisRemasteredDeathCounter :count />
      </template>
      <template v-if="category === 'Crysis Warhead'">
        <CrysisWarheadDeathCounter :count />
      </template>
      <template v-if="category === 'Crysis 2 Remastered'">
        <Crysis2RemasteredDeathCounter :count />
      </template>
      <template v-if="category === 'Crysis 3 Remastered'">
        <Crysis3RemasteredDeathCounter :count />
      </template>
      <template v-if="category === 'Escape from Duckov'">
        <EscapeFromDuckovDeathCounter :count />
      </template>
    </div>
  </Transition>
</template>

<script lang="ts" setup>
import type { TwitchEventSubNotificationGameDeathToggleDto, TwitchEventSubNotificationGameDeathUpdateDto } from '@/common/interfaces/event-stream.interface';
import { storeToRefs } from 'pinia';
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { useEventStreamComposable } from '@/composables/event-stream.composable';
import RequestCache from '@/services/request-cache.service';
import { useTwitchStore } from '@/stores/twitch.store';
import Crysis2RemasteredDeathCounter from './games/Crysis2RemasteredDeathCounter.vue';
import Crysis3RemasteredDeathCounter from './games/Crysis3RemasteredDeathCounter.vue';
import CrysisRemasteredDeathCounter from './games/CrysisRemasteredDeathCounter.vue';
import CrysisWarheadDeathCounter from './games/CrysisWarheadDeathCounter.vue';
import EscapeFromDuckovDeathCounter from './games/EscapeFromDuckovDeathCounter.vue';

const twitchStore = useTwitchStore();
const { category } = storeToRefs(twitchStore);
const { getChannelInformation } = twitchStore;

const { on } = useEventStreamComposable();
const eventCleanupFunctions: (() => void)[] = [];

const count = ref(0);
const enabled = ref(false);

async function getDeathCount() {
  const response = await RequestCache.request<{ enabled: boolean; count: number }>(`${import.meta.env.VITE_BAMBBOT_API_URL}/misc/deaths?category=${category.value}`, {
    method: 'GET',
  }, 10);
  enabled.value = response?.enabled ?? false;
  count.value = response?.count ?? 0;
}

watch(category, async () => {
  await getDeathCount();
});

onMounted(async () => {
  const onDeath = on<TwitchEventSubNotificationGameDeathUpdateDto>('game.death.update', (newCount) => {
    count.value = newCount?.count ?? 0;
  });

  const onToggle = on<TwitchEventSubNotificationGameDeathToggleDto>('game.death.toggle', (newToggle) => {
    enabled.value = newToggle?.enabled ?? false;
  });

  eventCleanupFunctions.push(onDeath, onToggle);

  await getChannelInformation();
  await getDeathCount();
});

onUnmounted(() => {
  eventCleanupFunctions.forEach(cleanupFn => cleanupFn());
  eventCleanupFunctions.length = 0;
});
</script>

<style scoped>
.slide-up-and-fade-enter-active,
.slide-up-and-fade-leave-active {
  transition: transform 0.5s ease-in-out, opacity 0.5s ease-in-out;
}
.slide-up-and-fade-enter-from,
.slide-up-and-fade-leave-to {
  transform: translateY(100%);
  opacity: 0;
}
</style>

<style>
@keyframes escape-from-duckov-death-counter-scale {
  0%, 100% {
    transform: scale(1);
  }
  25% {
    transform: scale(1.025);
  }
  50% {
    transform: scale(0.975);
  }
  75% {
    transform: scale(1.025);
  }
}
</style>

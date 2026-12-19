<template>
  <ObsConnection v-if="$route.matched.length && !$route.meta.standalone" />
  <Suspense>
    <RouterView />
  </Suspense>
</template>

<script lang="ts" setup>
import { defineComponent, onMounted } from 'vue';
import { useObsComposable } from '@/composables/obs.composable';

// Wait for route resolution, including the redirect from Twitch OAuth.
const ObsConnection = defineComponent(() => {
  onMounted(useObsComposable);
  return () => null;
});
</script>

<template>
  <Suspense>
    <RouterView />
  </Suspense>
</template>

<script lang="ts" setup>
import { onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useObsComposable } from '@/composables/obs.composable';

const router = useRouter();
onMounted(async () => {
  // Read-only sources handle visibility themselves and must skip desktop actions and Twitch ad checks.
  if (!router.resolve(window.location.pathname).meta.readOnlyObs) {
    await useObsComposable();
  }
});
</script>

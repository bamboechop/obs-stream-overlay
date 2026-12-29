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
  // The reminder has its own read-only OBS connection. Avoid running desktop scene actions there.
  if (!router.resolve(window.location.pathname).meta.readOnlyObs) {
    await useObsComposable();
  }
});
</script>

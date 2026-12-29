<template>
  <section class="h-full">
    <PollWindow />
  </section>
</template>

<script setup lang="ts">
import PollWindow from '@/components/poll/PollWindow.vue';
import { provideTournament } from '@/composables/tournament.composable';

provideTournament();
</script>

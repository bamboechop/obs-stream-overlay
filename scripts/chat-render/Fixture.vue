<template>
  <PreparedMessage :message />
</template>

<script setup>
import PreparedMessage from '@/components/chat-editor/PreparedMessage.vue';

defineProps({
  message: { type: Object, required: true },
});
</script>

<style>
/* Export the settled card. Reserve the square GIF before the mount-time measurement. */
#fixture * {
  transition: none;
  animation-play-state: paused;
}
#fixture .word-wrap-break-word {
  will-change: auto;
  filter: url(#subpixel);
}
#fixture span img {
  width: 20px;
  height: 20px;
}
</style>

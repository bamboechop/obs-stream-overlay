<template>
  <PreparedMessage
    :emote-assets
    :max-width
    :message />
</template>

<script setup>
import PreparedMessage from '@/components/chat-editor/PreparedMessage.vue';

defineProps({
  emoteAssets: Array,
  maxWidth: { type: Number, required: true },
  message: { type: Object, required: true },
});
</script>

<style>
/* Export the settled card and seek the live scroll keyframes explicitly. */
#fixture * {
  transition: none;
  animation-play-state: paused;
}
#fixture .word-wrap-break-word {
  will-change: auto;
  filter: url(#subpixel);
}
</style>

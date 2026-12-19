<template>
  <ChatMessage v-bind="message">
    <template #header>
      <MessageHeader
        :available-badges="message.availableBadges"
        :color="message.color"
        :display-name="message.displayName"
        msg-type="chat"
        :user-badges="message.userBadges"
        :user-name="message.userName" />
    </template>
    <template #content>
      <MessageContent
        :emotes="message.emotes"
        msg-type="chat"
        :text="message.text"
        :user-id="message.userId" />
    </template>
  </ChatMessage>
</template>

<script setup>
import ChatMessage from '@/components/bottom-bar/ChatMessage.vue';
import MessageContent from '@/components/bottom-bar/message-parts/MessageContent.vue';
import MessageHeader from '@/components/bottom-bar/message-parts/MessageHeader.vue';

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

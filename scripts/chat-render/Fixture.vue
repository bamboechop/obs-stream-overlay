<template>
  <ChatMessage v-bind="message">
    <template #header>
      <MessageHeader
        :available-badges="message.availableBadges"
        :color="message.color"
        :display-name="message.displayName"
        msg-type="chat" />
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

const emote = 'bamboe1Raid';
const text = `Ich hab schon „GG“ in den Chat getippt ${emote} und dann kommst du mit einem Lebenspunkt um die Ecke, weichst der letzten Granate aus und schaffst es noch zum Ausgang. Bitte sag mir, dass das jemand geclippt hat!`;
const start = text.indexOf(emote);
const message = {
  availableBadges: {},
  channel: 'bamboechop',
  color: '#62E4CD',
  displayName: 'RaidToasty',
  emotes: {
    raid: [`${start}-${start + emote.length - 1}`],
  },
  msgType: 'chat',
  show: true,
  text,
  userId: 'raid-bot',
  userImage: '',
  viewerCount: 0,
};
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

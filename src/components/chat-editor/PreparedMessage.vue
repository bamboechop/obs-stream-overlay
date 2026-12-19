<template>
  <ChatMessage
    v-bind="message"
    :class="{ composed: maxWidth }"
    :style="maxWidth ? { maxWidth: `${maxWidth - 15}px` } : undefined">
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
        class="message-content"
        :emote-urls="new Map(emoteAssets?.map(asset => [asset.id, asset.url]))"
        :emotes="message.emotes"
        msg-type="chat"
        :text="message.text"
        :user-id="message.userId" />
    </template>
  </ChatMessage>
</template>

<script lang="ts" setup>
import type { PreparedChat } from '@/services/chat-composition.service';
import ChatMessage from '@/components/bottom-bar/ChatMessage.vue';
import MessageContent from '@/components/bottom-bar/message-parts/MessageContent.vue';
import MessageHeader from '@/components/bottom-bar/message-parts/MessageHeader.vue';

defineProps<{
  emoteAssets?: PreparedChat['emoteAssets'];
  message: PreparedChat['message'];
  maxWidth?: number;
}>();
</script>

<style scoped>
/* The avatar sits 16px left of the padding edge, overhanging the 1px border by 15px. */
.composed {
  position: relative;
  min-width: 0;
  margin-left: 15px;
  transition: none;
}

.composed .message-content {
  max-width: none;
}

.composed :deep(header) {
  flex-wrap: wrap;
  overflow-wrap: anywhere;
}
</style>

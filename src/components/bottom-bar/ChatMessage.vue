<template>
  <li
    class="chat-message rounded-t-lg border border-b-0 bottom-0 max-w-[656px] max-h-full min-w-fit pt-[5px] absolute right-0 transition-transform duration-400 ease-[cubic-bezier(0.25,0.1,0.25,1.0)] w-max after:bg-[rgba(17,17,17,.7)] after:rounded-t-lg after:bottom-0 after:content-[''] after:left-0 after:absolute after:right-0 after:top-0 after:-z-1"
    :class="{
      invert: isHighlightedMessage,
    }"
    :style="{ transform: transformStyle }">
    <img
      alt=""
      class="bottom-0 left-[-16px] absolute aspect-square h-16 w-16 transition-opacity duration-200 ease-[cubic-bezier(0.25,0.1,0.25,1.0)]"
      :class="{ invert: isHighlightedMessage }"
      :src="userImage || undefined"
      :style="{ opacity: userImage ? 1 : 0 }"
      @error="handleUserImageError" />
    <div
      class="pl-[52px] pr-1 w-full"
      :class="{ 'pb-[5px]': !$slots.content }">
      <slot name="header"></slot>
      <slot name="content"></slot>
    </div>
    <img
      v-if="messageParts.at(-1)?.type === 'emote' && isGigantifiedEmoteMessage"
      :alt="messageParts.at(-1)!.raw"
      class="left-1/2 max-h-16 max-w-16 absolute -top-16 -translate-x-1/2"
      :src="messageParts.at(-1)!.value" />
  </li>
</template>

<script lang="ts" setup>
import type { IAction, IChat } from '@/common/interfaces/index.interface';
import { computed, nextTick, onMounted, ref } from 'vue';
import { preloadImage, resolveToastyAvatar } from '@/common/helpers/common.helper';
import { hexToRgb, parseMessage } from '@/common/helpers/twitch-message.helper';

const props = defineProps<(IAction | IChat) & { avatarUrl?: string | null; messageIndex?: number; messageOffset?: number }>();

const TOASTEREI_BASE_URL = import.meta.env.VITE_DIE_TOASTEREI_BASE_URL;

const messageParts = ref<Record<string, string | undefined>[]>([]);
const mounted = ref(false);
const userImage = ref(props.avatarUrl ?? null);

const defaultAvatarUrl = `${TOASTEREI_BASE_URL}/avatars/default.png`;

const isHighlightedMessage = computed(() => {
  return 'msgId' in props && props.msgId === 'highlighted-message';
});

const isGigantifiedEmoteMessage = props.msgType === 'chat' && 'msgId' in props && props.msgId === 'gigantified-emote-message';

const isActionOrChatMessage = computed(() => ['action', 'chat'].includes(props.msgType));

const messageBackgroundColor = computed(() => {
  if (isActionOrChatMessage.value && props.color) {
    const rgb = hexToRgb(props.color);
    if (rgb) {
      return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.3)`;
    }
  }
  return 'rgba(0,0,0,0.3)';
});

const messageBorderColor = computed(() => {
  if (isActionOrChatMessage.value && props.color) {
    const rgb = hexToRgb(props.color);
    if (rgb) {
      return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.45)`;
    }
  }
  return 'rgba(0,0,0,0.45)';
});

const transformStyle = computed(() => {
  if (!mounted.value) {
    // Before mounting, slide in from the right
    return 'translateX(100%)';
  }
  // After mounting, use the offset to position the message
  // The offset is calculated from the right edge, so we move left by that amount
  const offset = props.messageOffset ?? 0;
  return `translateX(-${offset}px)`;
});

function handleUserImageError() {
  if (props.avatarUrl !== undefined || userImage.value === defaultAvatarUrl) {
    userImage.value = null;
    return;
  }
  userImage.value = defaultAvatarUrl;
}

onMounted(async () => {
  // Parse message parts first (needed for gigantified emote check)
  if (props.msgType === 'chat') {
    messageParts.value = parseMessage(props.emotes, props.text, 'dark', isGigantifiedEmoteMessage ? '3.0' : '2.0');
  }

  // A prepared message already resolved the avatar (including a missing one).
  // Live chat still preloads in parallel with its entrance transition.
  if (props.avatarUrl === undefined) {
    resolveToastyAvatar(TOASTEREI_BASE_URL, props.userId).then((url) => {
      userImage.value = url;
    });
  }

  // Preload gigantified emote if applicable (also in parallel)
  if (isGigantifiedEmoteMessage && messageParts.value.at(-1)?.type === 'emote') {
    const emoteUrl = messageParts.value.at(-1)!.value;
    if (emoteUrl) {
      preloadImage(emoteUrl).catch(() => {
        // Silently fail - emote will still try to load in the template
      });
    }
  }

  // Start animation immediately after nextTick (in sync with other messages)
  await nextTick();
  mounted.value = true;
});
</script>

<style scoped>
.chat-message {
  background-color: v-bind(messageBackgroundColor);
  border-color: v-bind(messageBorderColor);
}
</style>

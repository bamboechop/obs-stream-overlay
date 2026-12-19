import type { ChatCatalog, ChatUser, PreparedChat } from '@/services/chat-composition.service';
import { computed, ref, shallowRef, watch } from 'vue';
import { loadChatCatalog, prepareChatMessage, resolveChatUser } from '@/services/chat-composition.service';

const USERNAME_DEBOUNCE_MS = 800;

export function useChatEditor() {
  const username = ref<string>(import.meta.env.VITE_TWITCH_BROADCASTER_NAME || '');
  const text = ref('haha wie lustig LUL');
  const selected = ref<string[]>([]);
  const catalog = shallowRef<ChatCatalog>();
  const user = shallowRef<ChatUser>();
  const prepared = shallowRef<PreparedChat>();
  const preparing = ref(false);
  const debouncing = ref(false);
  const lookupError = ref('');
  const previewError = ref('');
  const revision = ref(0);
  const retry = ref(0);

  const login = computed(() => username.value.trim().replace(/^@/u, '').toLowerCase());
  watch([login, retry], ([name], _, onCleanup) => {
    user.value = undefined;
    lookupError.value = '';
    debouncing.value = Boolean(name);
    if (!name) {
      return;
    }
    let current = true;
    const timeout = window.setTimeout(async () => {
      debouncing.value = false;
      try {
        const result = await resolveChatUser(name);
        if (current) {
          user.value = result;
          if (!result) {
            lookupError.value = 'Twitch user not found. Check the username.';
          }
        }
      } catch {
        if (current) {
          lookupError.value = 'Could not reach Twitch. Try again.';
        }
      }
    }, USERNAME_DEBOUNCE_MS);
    onCleanup(() => {
      current = false;
      window.clearTimeout(timeout);
    });
  }, { immediate: true });

  watch(retry, async (_, __, onCleanup) => {
    let current = true;
    onCleanup(() => {
      current = false;
    });
    catalog.value = undefined;
    const result = await loadChatCatalog();
    if (current) {
      catalog.value = result;
    }
  }, { immediate: true });

  // Header and content parse their inputs on mount. Only publish the latest
  // complete snapshot, even when a previous image check finishes later.
  watch([user, catalog, text, selected], async ([author, assets, body, keys], _, onCleanup) => {
    previewError.value = '';
    if (!author || !assets || !body.trim()) {
      prepared.value = undefined;
      preparing.value = false;
      return;
    }
    // Keep the previous frame visible during typing, but disable saving it.
    preparing.value = true;
    let current = true;
    onCleanup(() => {
      current = false;
    });
    try {
      const [snapshot, fonts] = await Promise.all([
        prepareChatMessage(author, assets, body, keys),
        document.fonts.load('900 16px "Geist Mono"'),
      ]);
      if (!fonts.length) {
        throw new Error('Missing Geist Mono');
      }
      if (current) {
        revision.value++;
        prepared.value = snapshot;
      }
    } catch {
      if (current) {
        prepared.value = undefined;
        previewError.value = 'Preview failed. Check the overlay fonts and assets.';
      }
    } finally {
      if (current) {
        preparing.value = false;
      }
    }
  });

  const status = computed(() => {
    if (!login.value) {
      return 'Enter a Twitch username';
    }
    if (debouncing.value) {
      return 'Waiting for typing to stop…';
    }
    if (!user.value) {
      return lookupError.value || 'Looking up Twitch user…';
    }
    if (!text.value.trim()) {
      return 'Type a message to preview';
    }
    return previewError.value || 'Preparing preview…';
  });

  return {
    username,
    text,
    selected,
    catalog,
    user,
    prepared,
    preparing,
    revision,
    status,
    lookupError,
    previewError,
    warnings: computed(() => prepared.value?.warnings ?? catalog.value?.warnings ?? []),
    reload: () => retry.value++,
  };
}

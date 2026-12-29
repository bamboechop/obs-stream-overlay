import type { InjectionKey, Ref } from 'vue';
import { onScopeDispose, ref, shallowRef, watch } from 'vue';

export const portraitRecovery: InjectionKey<Readonly<Ref<number>>> = Symbol('portraitRecovery');

const retryDelays = [1000, 2000, 4000];

export function usePortrait(url: Readonly<Ref<string | null>>, recovery: Readonly<Ref<number>>) {
  const ready = ref(false);
  const poster = ref(false);
  const request = shallowRef<{ id: number; loaded: () => void; failed: () => void }>();
  let sequence = 0;
  let retries = 0;
  let fallback: ReturnType<typeof setTimeout>;
  let timer: ReturnType<typeof setTimeout>;

  function load() {
    clearTimeout(timer);
    const id = ++sequence;
    function failed() {
      if (request.value?.id !== id || ready.value) {
        return;
      }
      clearTimeout(timer);
      request.value = undefined;
      const delay = retryDelays[retries++];
      if (delay !== undefined) {
        timer = setTimeout(load, delay);
      }
    }
    function loaded() {
      if (request.value?.id !== id) {
        return;
      }
      clearTimeout(timer);
      clearTimeout(fallback);
      ready.value = true;
      poster.value = false;
    }
    request.value = { id, loaded, failed };
    if (!import.meta.env?.SSR) {
      timer = setTimeout(failed, 10000);
    }
  }

  function cancel() {
    clearTimeout(timer);
    clearTimeout(fallback);
    request.value = undefined;
  }

  watch(url, (src) => {
    cancel();
    ready.value = false;
    poster.value = false;
    retries = 0;
    if (src) {
      if (!import.meta.env?.SSR) {
        fallback = setTimeout(() => {
          poster.value = true;
        }, 300);
      }
      load();
    }
  }, { immediate: true });

  watch(recovery, () => {
    if (url.value && !request.value) {
      retries = 0;
      load();
    }
  });
  onScopeDispose(cancel);
  return { request, ready, poster };
}

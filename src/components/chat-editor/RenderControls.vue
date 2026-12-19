<template>
  <div class="grid gap-3 border-t border-zinc-800 pt-4 text-sm">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div
        class="min-w-0 flex-1 basis-48"
        role="status">
        <p
          v-if="error"
          class="break-words text-amber-300">
          {{ error }}
        </p>
        <template v-else-if="job">
          <p>{{ stage }}… {{ progress }}</p>
          <p class="text-xs text-zinc-400">
            Editing the message or output settings cancels this render.
          </p>
        </template>
        <template v-else-if="movie">
          <p class="font-medium text-emerald-300">
            Video ready · {{ movie.width }} × {{ movie.height }} px
          </p>
          <p class="text-xs text-zinc-400">
            {{ movie.frameCount }} frames · {{ (movie.size / 1048576).toFixed(1) }} MiB · Download within 30 min
          </p>
        </template>
        <p v-else-if="preparing">
          Updating preview…
        </p>
        <template v-else-if="config">
          <p class="font-medium">
            Ready to render
          </p>
          <p class="text-xs text-zinc-400">
            ProRes 4444 · Transparent MOV · {{ config.durationSeconds }} s
          </p>
        </template>
        <p v-else>
          Waiting for a valid message and output settings
        </p>
      </div>
      <button
        v-if="job"
        class="rounded-lg border border-zinc-600 px-4 py-2"
        @click="cancel">
        Cancel
      </button>
      <a
        v-else-if="movie"
        class="action"
        download
        :href="movie.url">
        <Download :size="17" /> Download MOV
      </a>
      <button
        v-else
        class="action"
        :disabled="!config"
        @click="render">
        <Film :size="17" /> {{ error ? 'Retry render' : 'Render video' }}
      </button>
    </div>
    <progress
      v-if="job"
      class="h-1 w-full"
      :max="total"
      :value="frame"></progress>
    <div
      v-else
      class="flex gap-4 text-xs text-zinc-400">
      <button
        class="enabled:hover:text-white"
        :disabled="!config"
        @click="downloadConfig">
        Save render config
      </button>
      <button
        v-if="movie"
        class="hover:text-white"
        @click="render">
        Render again
      </button>
    </div>
  </div>
</template>

<script lang="ts" setup>
import type { PreparedChat } from '@/services/chat-composition.service';
import { Download, Film } from '@lucide/vue';
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';

interface Movie {
  url: string;
  width: number;
  height: number;
  size: number;
  frameCount: number;
}

const props = defineProps<{
  config?: PreparedChat & { fps: number; durationSeconds: number; maxWidth: number; exportScale: number };
  preparing: boolean;
}>();

const job = shallowRef<AbortController>();
const movie = ref<Movie>();
const error = ref('');
const stage = ref('');
const frame = ref<number>();
const total = ref<number>();
const progress = computed(() => total.value
  ? `${frame.value} / ${total.value}`
  : '');
let expiry: number | undefined;

function cancel() {
  job.value?.abort();
  job.value = undefined;
  movie.value = undefined;
  error.value = '';
  window.clearTimeout(expiry);
}

watch(() => props.config, cancel);
onBeforeUnmount(cancel);

async function render() {
  if (!props.config || job.value) {
    return;
  }
  cancel();
  const controller = new AbortController();
  job.value = controller;
  stage.value = 'Starting renderer';
  frame.value = total.value = undefined;
  try {
    const response = await fetch('/__chat-render', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(props.config),
      signal: controller.signal,
    });
    if (!response.ok && response.status !== 404) {
      throw new Error(await response.text());
    }
    if (!response.body || !response.headers.get('content-type')?.includes('application/x-ndjson')) {
      throw new Error('Open /chat-editor on the local Vite server to render video.');
    }
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let pending = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        throw new Error('The local render stopped before completing. Retry or check the Vite log.');
      }
      const lines = (pending + value).split('\n');
      pending = lines.pop()!;
      for (const line of lines) {
        controller.signal.throwIfAborted();
        const update = JSON.parse(line);
        if (update.error) {
          throw new Error(update.error);
        }
        if (update.url) {
          movie.value = update;
          expiry = window.setTimeout(() => {
            movie.value = undefined;
            error.value = 'Download expired. Render the message again.';
          }, 30 * 60 * 1000);
          return;
        }
        stage.value = update.stage;
        frame.value = update.frame;
        total.value = update.total;
      }
    }
  } catch (reason) {
    if (!controller.signal.aborted) {
      error.value = reason instanceof Error
        ? reason.message
        : 'Render failed. Check the Vite log.';
    }
  } finally {
    if (job.value === controller) {
      job.value = undefined;
    }
  }
}

function downloadConfig() {
  if (!props.config) {
    return;
  }
  const link = document.createElement('a');
  const json = JSON.stringify(props.config, null, 2);
  link.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  link.download = `chat-${props.config.message.userName}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
}
</script>

<style scoped>
@reference "../../assets/main.css";
.action {
  @apply flex items-center justify-center gap-2 rounded-lg bg-violet-400 px-4 py-2.5 font-semibold text-zinc-950 hover:bg-violet-300;
}
</style>

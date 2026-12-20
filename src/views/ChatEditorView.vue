<template>
  <main class="editor h-dvh overflow-auto bg-[#101014] px-4 pb-8 font-sans leading-normal text-zinc-100 accent-violet-400 sm:px-8">
    <div class="mx-auto max-w-[1320px]">
      <div class="flex items-center justify-between gap-4 py-6">
        <h1 class="flex items-center gap-3 text-xl font-semibold tracking-tight sm:text-2xl">
          <span class="rounded-xl bg-violet-400 p-2 text-zinc-950">
            <MessageSquareText :size="23" />
          </span>
          Chat overlay editor
        </h1>
        <span class="hidden text-sm text-zinc-400 sm:block">Twitch · {{ channel }}</span>
      </div>
      <div class="grid items-start gap-5 lg:grid-cols-[400px_minmax(0,1fr)]">
        <div class="panel grid min-w-0 divide-y divide-zinc-800">
          <section class="grid gap-4 p-5">
            <label class="grid gap-2 text-sm font-medium">
              Twitch username
              <span class="field flex items-center gap-2">
                <AtSign
                  class="text-zinc-400"
                  :size="16" />
                <input
                  v-model="username"
                  autocapitalize="off"
                  autocomplete="off"
                  class="min-w-0 flex-1"
                  placeholder="Username"
                  :spellcheck="false" />
                <CheckCircle2
                  v-if="user"
                  class="text-emerald-400"
                  :size="16" />
              </span>
            </label>
            <div
              v-if="user"
              class="-mt-2 flex items-center gap-2 text-xs text-zinc-400">
              <span
                class="size-3 rounded-full ring-1 ring-white/20"
                :style="{ backgroundColor: user.color }"></span>
              {{ user.displayName }} · {{ user.color }}
            </div>
            <div class="grid gap-2">
              <label class="grid gap-2 text-sm font-medium">
                Message
                <textarea
                  v-model="text"
                  class="field min-h-24 resize-y"
                  placeholder="Type a chat message…"
                  rows="3"></textarea>
              </label>
              <p class="text-xs text-zinc-400">
                Separate emotes like LUL and bamboe1Derp with spaces.
              </p>
            </div>
          </section>
          <BadgePicker
            v-model="selected"
            :catalog
            class="p-5" />
        </div>

        <div class="grid min-w-0 gap-5 lg:sticky lg:top-5">
          <ChatPreview
            :aria-busy="preparing"
            :duration="Number(duration)"
            :emote-assets="prepared?.emoteAssets"
            :export-scale
            :max-width="validWidth ? Number(width) : defaultWidth"
            :message="validWidth ? prepared?.message : undefined"
            :revision
            :status="validWidth ? status : widthHint" />

          <div
            v-if="warnings.length || lookupError || previewError"
            class="flex items-center justify-between gap-4 rounded-xl border border-amber-400/25 bg-amber-400/5 p-4 text-sm text-amber-200"
            role="alert">
            <div>
              <p v-if="lookupError || previewError">
                {{ lookupError || previewError }}
              </p>
              <p
                v-for="warning in warnings"
                :key="warning">
                {{ warning }}
              </p>
            </div>
            <button
              class="shrink-0 underline"
              @click="reload">
              Retry
            </button>
          </div>

          <section class="panel grid gap-5 p-5">
            <div class="flex items-center justify-between">
              <h2 class="flex items-center gap-2 font-semibold">
                <SlidersHorizontal :size="18" /> Output
              </h2>
              <span class="font-geist-mono text-xs text-zinc-400">60 FPS · Alpha</span>
            </div>
            <div class="grid gap-4 text-sm font-medium sm:grid-cols-[minmax(0,2fr)_1fr_1fr]">
              <div class="grid gap-2">
                <label for="width">Maximum width (px)</label>
                <div class="flex items-center gap-3">
                  <input
                    v-model.number="width"
                    aria-label="Adjust width"
                    class="min-w-0 flex-1"
                    :max="maxWidth"
                    :min="minWidth"
                    type="range" />
                  <input
                    id="width"
                    v-model.number="width"
                    class="field w-22"
                    :max="maxWidth"
                    :min="minWidth"
                    type="number" />
                </div>
                <p
                  v-if="!validWidth"
                  class="text-xs text-amber-300">
                  {{ widthHint }}
                </p>
              </div>
              <label class="grid content-start gap-2">
                Duration (s)
                <input
                  v-model.number="duration"
                  class="field min-w-0"
                  max="300"
                  min="1"
                  step="1"
                  type="number" />
                <span
                  v-if="!validDuration"
                  class="text-xs text-amber-300">Enter 1–300 whole seconds.</span>
              </label>
              <label class="grid content-start gap-2">
                Export scale
                <select
                  v-model.number="exportScale"
                  class="field">
                  <option
                    v-for="factor in 4"
                    :key="factor"
                    :value="factor">
                    {{ factor }}×
                  </option>
                </select>
              </label>
            </div>
            <p class="-mt-2 text-xs text-zinc-400">
              Width controls wrapping. Export scale sharpens text without changing layout.
              <span v-if="exportScale > 1">{{ exportScale ** 2 }}× the pixels per frame means larger files and slower renders.</span>
            </p>
            <RenderControls
              :config
              :preparing />
          </section>
        </div>
      </div>
    </div>
  </main>
</template>

<script lang="ts" setup>
import { AtSign, CheckCircle2, MessageSquareText, SlidersHorizontal } from '@lucide/vue';
import { computed, ref } from 'vue';
import BadgePicker from '@/components/chat-editor/BadgePicker.vue';
import ChatPreview from '@/components/chat-editor/ChatPreview.vue';
import RenderControls from '@/components/chat-editor/RenderControls.vue';
import { useChatEditor } from '@/composables/chat-editor.composable';

const channel = import.meta.env.VITE_TWITCH_BROADCASTER_NAME || 'Global';
const {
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
  warnings,
  reload,
} = useChatEditor();

// 600px of text + 58px of padding and borders + 15px of avatar overhang.
const defaultWidth = 673;
const minWidth = 160;
const maxWidth = 1920;
const widthHint = `Enter a whole width from ${minWidth} to ${maxWidth} px.`;
const width = ref<number | ''>(defaultWidth);
const duration = ref<number | ''>(20);
const exportScale = ref(1);
const validWidth = computed(() => Number.isInteger(width.value) && Number(width.value) >= minWidth && Number(width.value) <= maxWidth);
const validDuration = computed(() => Number.isInteger(duration.value) && Number(duration.value) > 0 && Number(duration.value) <= 300);
const config = computed(() => !preparing.value && prepared.value && validWidth.value && validDuration.value
  ? {
      ...prepared.value,
      maxWidth: Number(width.value),
      exportScale: exportScale.value,
      durationSeconds: Number(duration.value),
      fps: 60,
    }
  : undefined);
</script>

<style scoped>
.editor {
  color-scheme: dark;
}

.panel {
  background: #19191f;
  border: 1px solid #303036;
  border-radius: 16px;
}

.editor :deep(.field) {
  padding: 9px 11px;
  font-size: 14px;
  font-weight: 400;
  line-height: 20px;
  border-radius: 8px;
  background: #101015;
  border: 1px solid #3a3a43;
}

.editor :deep(.field:focus-within) {
  border-color: #b49bff;
  outline: 1px solid #b49bff;
}

.editor :deep(.field input) {
  outline: none;
}

.editor :deep(button:enabled), .editor :deep(select), .editor :deep(input[type="range"]) {
  cursor: pointer;
}

.editor :deep(button:disabled) {
  opacity: 0.4;
}
</style>

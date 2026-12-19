<template>
  <section class="grid min-w-0 grid-cols-1 gap-3">
    <div class="flex items-center justify-between">
      <h2 class="flex items-center gap-2 text-base font-semibold">
        <BadgeCheck :size="18" /> Badges
      </h2>
      <span class="text-xs text-zinc-400">{{ selected.length }} selected</span>
    </div>

    <ol
      v-if="selected.length"
      aria-label="Badge order"
      class="grid grid-cols-1 gap-1">
      <li
        v-for="(key, index) in selected"
        :key="key"
        class="flex items-center gap-1 rounded-lg bg-violet-400/10 px-2 py-1">
        <img
          v-if="catalog?.badges.has(key)"
          alt=""
          class="mr-1 size-5 shrink-0"
          :src="catalog.badges.get(key)?.imageUrl" />
        <div class="min-w-0 flex-1 text-sm">
          <span
            class="block truncate"
            :title="catalog?.badges.get(key)?.title || key">
            {{ catalog?.badges.get(key)?.title || key }}
          </span>
          <small
            class="block truncate text-zinc-400"
            :title="key">{{ key }}</small>
        </div>
        <button
          :aria-label="`Move ${key} up`"
          :disabled="!index"
          @click="move(index, -1)">
          <ArrowUp :size="16" />
        </button>
        <button
          :aria-label="`Move ${key} down`"
          :disabled="index === selected.length - 1"
          @click="move(index, 1)">
          <ArrowDown :size="16" />
        </button>
        <button
          :aria-label="`Remove ${key}`"
          @click="toggle(key)">
          <X :size="16" />
        </button>
      </li>
    </ol>

    <div class="flex gap-2">
      <label class="field flex min-w-0 flex-1 items-center gap-2">
        <Search
          class="shrink-0 text-zinc-400"
          :size="16" />
        <input
          v-model="query"
          aria-label="Search badges"
          class="w-full min-w-0"
          placeholder="Search badges"
          type="search" />
      </label>
      <select
        v-model="source"
        aria-label="Badge source"
        class="field">
        <option value="">
          All sources
        </option>
        <option value="channel">
          Channel
        </option>
        <option value="global">
          Global
        </option>
      </select>
    </div>

    <div class="grid grid-cols-2 gap-1.5">
      <button
        v-for="badge in results.slice(start, start + pageSize)"
        :key="badge.key"
        :aria-pressed="selected.includes(badge.key)"
        class="flex min-w-0 items-center gap-2 rounded-lg border border-zinc-700/80 px-2 py-2 text-left aria-pressed:border-violet-400 aria-pressed:bg-violet-400/10"
        :title="`${badge.title || badge.setId} · ${badge.key} · ${badge.description}`"
        @click="toggle(badge.key)">
        <img
          alt=""
          class="size-[18px] shrink-0"
          :src="badge.imageUrl" />
        <span class="min-w-0">
          <span class="block truncate text-[13px] font-medium">{{ badge.title || badge.setId }}</span>
          <span class="block truncate text-xs text-zinc-400">{{ badge.source }} · v{{ badge.id }}</span>
        </span>
        <Check
          v-if="selected.includes(badge.key)"
          class="ml-auto shrink-0 text-violet-300"
          :size="14" />
      </button>
    </div>
    <div class="flex items-center justify-between text-xs text-zinc-400">
      <span v-if="!catalog">Loading badges…</span>
      <span v-else-if="!results.length">No matching badges</span>
      <span v-else>{{ start + 1 }}–{{ Math.min(start + pageSize, results.length) }} of {{ results.length }} badges</span>
      <div class="flex gap-1">
        <button
          aria-label="Previous badges"
          :disabled="!start"
          @click="start -= pageSize">
          <ChevronLeft :size="16" />
        </button>
        <button
          aria-label="Next badges"
          :disabled="start + pageSize >= results.length"
          @click="start += pageSize">
          <ChevronRight :size="16" />
        </button>
      </div>
    </div>
  </section>
</template>

<script lang="ts" setup>
import type { ChatCatalog } from '@/services/chat-composition.service';
import { ArrowDown, ArrowUp, BadgeCheck, Check, ChevronLeft, ChevronRight, Search, X } from '@lucide/vue';
import { computed, ref, watch } from 'vue';
import { searchBadges } from '@/services/chat-composition.service';

const props = defineProps<{ catalog?: ChatCatalog }>();
const selected = defineModel<string[]>({ required: true });
const query = ref('');
const source = ref('');
const start = ref(0);
const pageSize = 6;
const results = computed(() => props.catalog
  ? searchBadges(props.catalog, query.value).filter(badge => !source.value || badge.source === source.value)
  : []);

watch(results, () => {
  start.value = 0;
});

function toggle(key: string) {
  selected.value = selected.value.includes(key)
    ? selected.value.filter(item => item !== key)
    : [...selected.value, key];
}

function move(index: number, offset: number) {
  const keys = [...selected.value];
  const [badge] = keys.splice(index, 1);
  keys.splice(index + offset, 0, badge);
  selected.value = keys;
}
</script>

<style scoped>
button:not([aria-pressed]) {
  padding: 6px;
  border-radius: 6px;
}

button:enabled:hover {
  background-color: #ffffff10;
}
</style>

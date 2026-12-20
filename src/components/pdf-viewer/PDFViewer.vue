<template>
  <WindowFrame
    :active="active"
    class="w-full"
    :icon-path="programInformation['pdf-viewer'].iconPath"
    title="PDF Viewer">
    <div
      class="rounded-sm h-[calc(100vh-38px)] overflow-auto scrollbar-hidden"
      :class="{ 'bg-[url(/modern/pdf-viewer/placeholder.jpg)] bg-center bg-no-repeat bg-cover': !url || exhausted }">
      <PdfEmbed
        v-if="pdf"
        :source="pdf.data"
        @loading-failed="pdf.onLoadingFailed"
        @rendering-failed="pdf.onRenderingFailed" />
    </div>
  </WindowFrame>
</template>

<script lang="ts" setup>
import PdfEmbed from 'vue-pdf-embed';
import WindowFrame from '@/components/desktop/WindowFrame.vue';
import { usePdfViewer } from '@/composables/pdf-viewer.composable';
import { useProgramInformationComposable } from '@/composables/program-information.composable';
import { useSearchParamsComposable } from '@/composables/search-params.composable';

defineProps<{ active?: boolean }>();

const { programInformation } = useProgramInformationComposable();

const { url } = useSearchParamsComposable();
const { pdf, exhausted } = usePdfViewer(url);
</script>

<style scoped>
.scrollbar-hidden {
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }
}
</style>

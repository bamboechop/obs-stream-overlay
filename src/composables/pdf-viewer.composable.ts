import type { Ref } from 'vue';
import { ref, shallowRef, watch } from 'vue';

const RETRY_DELAYS_MS = [1000, 2000, 4000];
const FETCH_TIMEOUT_MS = 30_000;

interface PdfAttempt {
  data: ArrayBuffer;
  onLoadingFailed: (error: Error) => void;
  onRenderingFailed: (error: Error) => void;
}

export function usePdfViewer(url: Ref<string | undefined>) {
  const pdf = shallowRef<PdfAttempt>();
  const exhausted = ref(false);

  watch(url, (source, _, onCleanup) => {
    pdf.value = undefined;
    exhausted.value = false;
    if (!source) {
      return;
    }

    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    onCleanup(() => {
      controller.abort();
      clearTimeout(timer);
    });

    async function load(path: string, attempt: number) {
      let failed = false;
      function fail(stage: string, error: unknown) {
        if (failed || controller.signal.aborted) {
          return;
        }
        failed = true;
        pdf.value = undefined;
        const delay = RETRY_DELAYS_MS[attempt];
        if (delay === undefined) {
          exhausted.value = true;
          console.error(`PDF ${stage} failed after ${attempt + 1} attempts`, error);
          return;
        }

        console.warn(`PDF ${stage} failed, retrying in ${delay} ms`, error);
        timer = setTimeout(load, delay, path, attempt + 1);
      }

      try {
        // Own the download so a failed PDF.js range request can't leave the viewer blank.
        const response = await fetch(decodeURIComponent(path), {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(FETCH_TIMEOUT_MS),
          ]),
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const data = await response.arrayBuffer();
        if (!controller.signal.aborted) {
          pdf.value = {
            data,
            onLoadingFailed: error => fail('loading', error),
            onRenderingFailed: error => fail('rendering', error),
          };
        }
      } catch (error) {
        fail('download', error);
      }
    }

    void load(source, 0);
  }, { immediate: true });

  return { pdf, exhausted };
}

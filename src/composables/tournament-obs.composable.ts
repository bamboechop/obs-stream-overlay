import type { SourceControls } from '@/services/tournament-controls';
import { useEventListener } from '@vueuse/core';
import OBSWebSocket, { EventSubscription } from 'obs-websocket-js';
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { createControlReceiver } from '@/services/tournament-controls';

export function useTournamentObs(sourceName: string, controls: SourceControls) {
  const onAir = ref(false);
  const presentation = 'present' in controls;
  // An ordinary /tournament tab is a local preview. The shared input's
  // videoActive flag says nothing about which document is on Program.
  if (presentation && (window.top !== window || !('obsstudio' in window) || !window.obsstudio)) {
    return onAir;
  }
  let current: OBSWebSocket | undefined;
  let retry: number | undefined;
  let browserCommand: ((data: Record<string, unknown>) => void) | undefined;
  if (presentation) {
    useEventListener(window, 'tournamentControl', (event: CustomEvent) => {
      if (event.detail && typeof event.detail === 'object') {
        browserCommand?.(event.detail);
      }
    });
  }

  async function connect() {
    const obs = new OBSWebSocket();
    current = obs;
    const owner = presentation
      ? {
          instanceId: crypto.randomUUID(),
          origin: window.location.origin,
        }
      : undefined;
    const receive = createControlReceiver(sourceName, controls, owner);
    let streaming: boolean | undefined;
    let active: boolean | undefined;
    let ready = false;
    function update() {
      if (current === obs) {
        onAir.value = ready && !!streaming && !!active;
      }
    }
    function reconnect() {
      if (current !== obs) {
        return;
      }
      current = undefined;
      browserCommand = undefined;
      onAir.value = false;
      void obs.disconnect();
      retry = window.setTimeout(connect, 5000);
    }
    obs.on('ConnectionClosed', reconnect);
    obs.on('StreamStateChanged', ({ outputActive }) => {
      streaming = outputActive;
      update();
    });
    obs.on('InputActiveStateChanged', ({ inputName, videoActive }) => {
      if (inputName === sourceName) {
        active = videoActive;
        update();
      }
    });
    function handle(event: Record<string, unknown>) {
      if (current !== obs || !ready) {
        return;
      }
      const eventData = receive(event, !!active, onAir.value);
      if (eventData) {
        void obs.call('BroadcastCustomEvent', { eventData }).catch(reconnect);
      }
    }
    if (presentation) {
      browserCommand = handle;
    } else {
      // The reminder contract also supports legacy BroadcastCustomEvent calls.
      obs.on('CustomEvent', handle);
    }
    try {
      await obs.connect(import.meta.env.VITE_OBS_WEBSOCKET_URL, import.meta.env.VITE_OBS_WEBSOCKET_PASSWORD, {
        eventSubscriptions: EventSubscription.General | EventSubscription.Outputs | EventSubscription.InputActiveStateChanged,
      });
      const [stream, source] = await Promise.all([
        obs.call('GetStreamStatus'),
        obs.call('GetSourceActive', { sourceName }),
      ]);
      // A newer event wins over either startup query.
      streaming ??= stream.outputActive;
      active ??= source.videoActive;
      ready = true;
      update();
    } catch {
      reconnect();
    }
  }

  onMounted(connect);
  onBeforeUnmount(() => {
    const obs = current;
    current = undefined;
    window.clearTimeout(retry);
    void obs?.disconnect();
  });
  return onAir;
}

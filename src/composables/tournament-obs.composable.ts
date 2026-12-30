import type { PresentationReply } from '@/services/tournament-controls';
import OBSWebSocket, { EventSubscription } from 'obs-websocket-js';
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { createControlReceiver } from '@/services/tournament-controls';

export function useTournamentObs(sourceName: string, remind?: () => boolean, present?: (command: string) => PresentationReply) {
  const onAir = ref(false);
  const receive = createControlReceiver(sourceName, present, remind);
  let current: OBSWebSocket | undefined;
  let retry: number | undefined;

  async function connect() {
    const obs = new OBSWebSocket();
    current = obs;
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
    // OBS 5.7 broadcasts the contents of eventData directly, despite the nested library type.
    obs.on('CustomEvent', (event) => {
      if (current !== obs || !ready) {
        return;
      }
      const eventData = receive(event, !!active, onAir.value);
      if (eventData) {
        void obs.call('BroadcastCustomEvent', { eventData }).catch(reconnect);
      }
    });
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

import type OBSWebSocket from 'obs-websocket-js';
import { OBSWebSocketError } from 'obs-websocket-js';

const OBS_NOT_READY = 207;
const RETRY_DELAY_MS = 500;
const STARTUP_TIMEOUT_MS = 10_000;

export async function syncObsStartup(
  obs: OBSWebSocket,
  syncScene: () => Promise<void>,
  setStreamActive: (active: boolean) => void,
  signal: AbortSignal,
) {
  // An event received during the initial queries takes priority over the snapshot.
  let receivedStreamEvent = false;
  obs.on('StreamStateChanged', ({ outputActive }) => {
    if (!signal.aborted) {
      receivedStreamEvent = true;
      setStreamActive(outputActive);
    }
  });

  // OBS can accept a WebSocket connection before the scene collection is ready.
  const deadline = Date.now() + STARTUP_TIMEOUT_MS;
  while (!signal.aborted) {
    try {
      const { outputActive } = await obs.call('GetStreamStatus');
      if (signal.aborted) {
        return;
      }
      await syncScene();
      if (!receivedStreamEvent && !signal.aborted) {
        setStreamActive(outputActive);
      }
      return;
    } catch (error) {
      if (signal.aborted) {
        return;
      }
      if (!(error instanceof OBSWebSocketError) || error.code !== OBS_NOT_READY || Date.now() + RETRY_DELAY_MS > deadline) {
        throw error;
      }
      await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));
    }
  }
}

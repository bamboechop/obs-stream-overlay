import { onBeforeUnmount, watch } from 'vue';

const channelName = 'overlay-occupancy';

// Poll and wheel are separate browser sources. Only share a short-lived busy signal,
// including queued spins and the poll result hold. A crashed tab cannot leave a lock.
export function useOverlayOccupancy(busy: () => boolean) {
  const channel = new BroadcastChannel(channelName);
  function signal() {
    if (busy()) {
      channel.postMessage('busy');
    }
  }
  channel.onmessage = ({ data }) => {
    if (data === 'check') {
      signal();
    }
  };
  watch(busy, (value, _, cleanup) => {
    if (value) {
      signal();
      const timer = setInterval(signal, 1000);
      cleanup(() => clearInterval(timer));
    }
  }, { flush: 'sync' });
  onBeforeUnmount(() => channel.close());
}

export function useOverlayBlocker(blockUntil: (time: number) => void) {
  const yieldToOverlay = () => blockUntil(Date.now() + 2500);
  const channel = new BroadcastChannel(channelName);
  channel.onmessage = ({ data }) => {
    if (data === 'busy') {
      yieldToOverlay();
    }
  };
  channel.postMessage('check');
  onBeforeUnmount(() => channel.close());
  return yieldToOverlay;
}

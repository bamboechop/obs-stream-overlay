import type { IEventStreamAdBreakBeginData } from '@/common/interfaces/event-stream.interface';
import type { VotingNotice } from '@/services/voting-reminder.service';
import { useDocumentVisibility, useEventListener } from '@vueuse/core';
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { createVotingReminders } from '@/services/voting-reminder.service';
import { useEventStreamComposable } from './event-stream.composable';
import { useOverlayBlocker } from './overlay-occupancy.composable';
import { useReminderObs } from './reminder-obs.composable';
import { provideTournament } from './tournament.composable';

export function useVotingReminder() {
  const tournament = provideTournament();
  const { on } = useEventStreamComposable();
  const notice = shallowRef<VotingNotice | null>(null);
  const cue = new Audio('/audio/tournament/voting.mp3');
  cue.volume = 0.6;
  const reminders = createVotingReminders((frame, audible) => {
    notice.value = frame;
    cue.pause();
    if (audible) {
      cue.currentTime = 0;
      void cue.play().catch((error) => {
        if (error.name !== 'AbortError') {
          console.warn('Voting sound unavailable', error);
        }
      });
    }
  });

  const live = useReminderObs(reminders.remind);
  const visibility = useDocumentVisibility();
  const connected = ref(false);
  const enabled = computed(() => live.value && connected.value && visibility.value === 'visible');
  const synchronized = ref(false);
  watch(enabled, async (value, _, cleanup) => {
    let cancelled = false;
    cleanup(() => {
      cancelled = true;
    });
    synchronized.value = false;
    // Let visibility and SSE handlers finish invalidating the old snapshot first.
    await nextTick();
    if (value && !cancelled) {
      await tournament.resync();
      if (!cancelled) {
        synchronized.value = true;
      }
    }
  }, { flush: 'sync' });

  watch(() => synchronized.value && tournament.available.value
    ? tournament.snapshot.value
    : null, reminders.update, { flush: 'sync' });
  useOverlayBlocker(reminders.blockUntil);
  useEventListener(window, 'pagehide', () => reminders.update(null));
  // Yield immediately on the same SSE feed. The other sources extend this through
  // result holds and queued spins, even if this reader reconnects mid-animation.
  const yieldToOverlay = () => reminders.blockUntil(Date.now() + 2500);
  const stop = [
    on('channel.poll.begin', yieldToOverlay),
    on('channel.poll.progress', yieldToOverlay),
    on('channel.poll.end', yieldToOverlay),
    on('toasterei.wheel.shared-spin', yieldToOverlay),
    on('eventstream.open', () => {
      connected.value = true;
    }),
    on('eventstream.disconnected', () => {
      connected.value = false;
    }),
    on<IEventStreamAdBreakBeginData>('channel.ad_break.begin', ad => reminders.ad(Date.parse(ad.started_at), ad.duration_seconds)),
    tournament.onTransition(({ action }) => {
      if (action === 'open' || action === 'close') {
        reminders.announce(action);
      }
    }),
  ];
  onBeforeUnmount(() => {
    stop.forEach(off => off());
    reminders.update(null);
  });
  return notice;
}

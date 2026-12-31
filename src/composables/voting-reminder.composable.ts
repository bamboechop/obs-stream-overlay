import type { IEventStreamAdBreakBeginData } from '@/common/interfaces/event-stream.interface';
import type { VotingNotice } from '@/services/voting-reminder.service';
import { useDocumentVisibility, useEventListener } from '@vueuse/core';
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { createVotingReminders } from '@/services/voting-reminder.service';
import { useEventStreamComposable } from './event-stream.composable';
import { useOverlayBlocker } from './overlay-occupancy.composable';
import { useTournamentObs } from './tournament-obs.composable';
import { provideTournament } from './tournament.composable';

export function useVotingReminder() {
  const tournament = provideTournament();
  const { on } = useEventStreamComposable();
  const notice = shallowRef<VotingNotice | null>(null);
  const cues = {
    voting: new Audio('/audio/tournament/voting.mp3'),
    closing: new Audio('/audio/tournament/closing.mp3'),
  };
  let playing: HTMLAudioElement | undefined;
  const reminders = createVotingReminders((frame, cue) => {
    notice.value = frame;
    if (!frame) {
      playing?.pause();
      playing = undefined;
    } else if (cue) {
      playing = cues[cue];
      playing.volume = 0.6;
      playing.currentTime = 0;
      void playing.play().catch((error) => {
        if (error.name !== 'AbortError') {
          console.warn('Voting sound unavailable', cue, error);
        }
      });
    }
  });

  const live = useTournamentObs('Toasty Voting Reminder', { reminders });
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
  useEventListener(window, 'pagehide', () => reminders.update(null));
  // Yield immediately on the same SSE feed. The other sources extend this through
  // result holds and queued spins, even if this reader reconnects mid-animation.
  const yieldToOverlay = useOverlayBlocker(reminders.blockUntil);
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

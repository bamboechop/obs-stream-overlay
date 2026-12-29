import type { Ref } from 'vue';
import type { Snapshot, View } from './bracket.ts';
import type { TournamentMatch } from '@/services/tournament.service';
import { computed, ref, watch } from 'vue';
import { camera, height, pairings, roundLayout, treeLayout, width } from './bracket.ts';

export function useNavigation(snapshot: Readonly<Ref<Snapshot | null>>) {
  const view = ref<View>('tree');
  const selectedId = ref('');
  const selected = computed(() => snapshot.value?.matches.find(match => match.id === selectedId.value));
  const round = computed(() => selected.value?.round ?? snapshot.value?.currentRound ?? 1);
  const last = computed(() => snapshot.value?.matches.at(-1)?.round ?? 1);
  const boxes = computed(() => {
    const state = snapshot.value;
    if (!state?.matches.length) {
      return [];
    }
    if (view.value === 'round') {
      return roundLayout(state, round.value);
    }
    const half = view.value === 'left' || view.value === 'right'
      ? view.value
      : undefined;
    return treeLayout(state, half);
  });
  const position = ref(camera(0, 0, 1));
  const dragging = ref(false);

  function show(next: View, target = selected.value) {
    if (!snapshot.value || !target) {
      return;
    }
    if ((next === 'left' || next === 'right') && target.side !== next) {
      target = pairings(snapshot.value, round.value).find(match => match.side === next) ?? target;
    }
    selectedId.value = target.id;
    view.value = next;
    const box = boxes.value.find(item => item.match.id === target.id);
    // Leave room for the trophy above the final.
    const maxZoom = target.side === 'final'
      ? 2.8
      : 4;
    position.value = next === 'focus' && box
      ? camera(box.x, box.y, Math.min(maxZoom, width / (box.w * 3)))
      : camera(0, 0, 1);
  }

  function showRound(number = snapshot.value?.currentRound) {
    const state = snapshot.value;
    if (state && number) {
      const first = pairings(state, number)[0];
      if (first) {
        show('round', first);
      }
    }
  }

  function step(direction: number) {
    if (!snapshot.value) {
      return;
    }
    const list = pairings(snapshot.value, round.value);
    const ordered = direction > 0
      ? list
      : list.reverse();
    const target = ordered.find(match => direction * (match.position - (selected.value?.position ?? 0)) > 0);
    if (target) {
      show(view.value === 'match'
        ? 'match'
        : 'focus', target);
    }
  }

  function choose(match: TournamentMatch) {
    show(view.value === 'focus' && selectedId.value === match.id
      ? 'match'
      : 'focus', match);
  }

  // An outage clears the public snapshot. Keep the host's selection until a
  // successful read confirms a new edition, removal or change of round.
  let edition: number | undefined;
  let current: number | undefined;
  watch(snapshot, (state) => {
    if (!state) {
      return;
    }
    if (state.year !== edition || !selected.value || (current !== state.currentRound && view.value === 'tree')) {
      show('tree', pairings(state, state.currentRound)[0]);
    }
    edition = state.year;
    current = state.currentRound;
  }, { immediate: true });

  function zoom(factor: number, x = 0, y = 0) {
    if (view.value === 'match') {
      return;
    }
    const before = position.value;
    const after = camera(before.x, before.y, before.zoom * factor);
    const shift = 1 / before.zoom - 1 / after.zoom;
    position.value = camera(before.x + x * shift, before.y + y * shift, after.zoom);
  }

  function wheel(event: WheelEvent) {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width - 0.5) * width;
    const y = ((event.clientY - rect.top) / rect.height - 0.5) * height;
    zoom(event.deltaY < 0
      ? 1.2
      : 1 / 1.2, x, y);
  }

  let start: { x: number; y: number; scale: number; origin: typeof position.value } | undefined;
  function down(event: PointerEvent) {
    if (event.button !== 0 || position.value.zoom === 1) {
      return;
    }
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    start = {
      x: event.clientX,
      y: event.clientY,
      scale: width / rect.width,
      origin: position.value,
    };
  }

  function move(event: PointerEvent) {
    if (!start) {
      return;
    }
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!dragging.value && Math.hypot(dx, dy) < 5) {
      return;
    }
    dragging.value = true;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    const { x, y, zoom } = start.origin;
    position.value = camera(x - dx * start.scale / zoom, y - dy * start.scale / zoom, zoom);
  }

  function up() {
    start = undefined;
    dragging.value = false;
  }

  function key(event: KeyboardEvent) {
    if (event.altKey || event.metaKey || event.ctrlKey || event.repeat || !snapshot.value) {
      return;
    }
    switch (event.key.toLowerCase()) {
      case 'escape':
      case 't': show('tree');
        break;
      case 'l': show('left');
        break;
      case 'r': show('right');
        break;
      case 'a': showRound();
        break;
      case 'arrowup': showRound(round.value - 1);
        break;
      case 'arrowdown': showRound(round.value + 1);
        break;
      case 'arrowleft': step(-1);
        break;
      case 'arrowright': step(1);
        break;
      case 'f': show('focus', snapshot.value.matches.at(-1));
        break;
      case 'z': show('focus');
        break;
      case 'enter': show('match');
        break;
      case '+':
      case '=': zoom(1.25);
        break;
      case '-': zoom(0.8);
        break;
      default: return;
    }
    event.preventDefault();
  }
  return {
    view,
    selected,
    last,
    round,
    boxes,
    position,
    dragging,
    choose,
    key,
    wheel,
    down,
    move,
    up,
  };
}

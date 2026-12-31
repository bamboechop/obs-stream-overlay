import type { Ref } from 'vue';
import type { Snapshot, View } from './bracket.ts';
import type { TournamentMatch } from '@/services/tournament.service';
import { computed, ref, watch } from 'vue';
import { adjacent, camera, framePair, height, pairings, roundLayout, treeLayout, width } from './bracket.ts';

// A title is a selected contest, but never a presented match or a live target.
type NavigationMode = View | 'title' | 'auto-tree';

function hasNewResult(before: Snapshot, after: Snapshot) {
  const decisions = new Map(before.results.map(result => [result.matchId, result.decision]));
  return after.results.some(result => decisions.get(result.matchId) !== result.decision);
}

export function useNavigation(snapshot: Readonly<Ref<Snapshot | null>>, ready: Readonly<Ref<boolean>> = ref(true)) {
  // Baum is a deliberate choice even when the default tree is already visible.
  const mode = ref<NavigationMode>('auto-tree');
  const view = computed(() => mode.value === 'auto-tree'
    ? 'tree'
    : mode.value);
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
  const selectedBox = computed(() => boxes.value.find(box => box.match.id === selectedId.value));
  const dragging = ref(false);

  function show(next: NavigationMode, target = selected.value) {
    if (!snapshot.value || !target) {
      return;
    }
    if ((next === 'left' || next === 'right') && target.side !== next) {
      const visible = snapshot.value.matches.filter(match => match.round === round.value && match.side === next);
      target = visible.find(match => !match.bye) ?? visible[0] ?? target;
    }
    selectedId.value = target.id;
    mode.value = next;
    const box = selectedBox.value;
    const maxZoom = target.side === 'final'
      ? 2.8
      : 4;
    position.value = next === 'focus' && box
      ? framePair(box, Math.min(maxZoom, width / (box.w * 3)), boxes.value.at(-1))
      : camera(0, 0, 1);
  }

  function showRound(number = snapshot.value?.currentRound) {
    const state = snapshot.value;
    if (state && number) {
      const first = pairings(state, number)[0];
      if (first) {
        show('round', first);
        return true;
      }
    }
    return false;
  }

  function step(direction: -1 | 1) {
    if (!snapshot.value || !selected.value) {
      return false;
    }
    const target = adjacent(snapshot.value, selected.value, direction);
    if (target) {
      show(view.value === 'match' || view.value === 'title'
        ? 'title'
        : 'focus', target);
    }
    return !!target;
  }

  function choose(match: TournamentMatch) {
    show(view.value === 'focus' && selectedId.value === match.id
      ? 'match'
      : 'focus', match);
  }

  // An outage clears the public snapshot. Keep the host's selection until a
  // successful read confirms a new edition, removal or change of round.
  let previous: Snapshot | undefined;
  let hiddenDuringOutage = false;
  watch([snapshot, ready], ([state, shown]) => {
    if (!state) {
      hiddenDuringOutage ||= !shown;
      return;
    }
    const returning = !shown || hiddenDuringOutage;
    hiddenDuringOutage = false;
    const changedRound = previous?.currentRound !== state.currentRound;
    const changedDraw = state.year !== previous?.year || !selected.value;
    if (changedDraw || (changedRound && (returning || view.value === 'tree'))) {
      // A fresh page with saved results also needs a deliberate board command.
      const neutral = returning || (!previous && state.results.length > 0);
      const tree = changedDraw ? 'auto-tree' : mode.value;
      show(neutral ? 'title' : tree, pairings(state, state.currentRound)[0]);
    } else if (returning && mode.value === 'auto-tree' && previous && hasNewResult(previous, state)) {
      // The first evidence of publication may be the return read after a lost event.
      show('title');
    }
    previous = state;
  }, { immediate: true, flush: 'sync' });

  function wheel(event: WheelEvent) {
    if (view.value === 'match' || view.value === 'title') {
      return;
    }
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width - 0.5) * width;
    const y = ((event.clientY - rect.top) / rect.height - 0.5) * height;
    const before = position.value;
    const factor = event.deltaY < 0
      ? 1.2
      : 1 / 1.2;
    const after = camera(before.x, before.y, before.zoom * factor);
    const shift = 1 / before.zoom - 1 / after.zoom;
    position.value = camera(before.x + x * shift, before.y + y * shift, after.zoom);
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

  function navigate(command: string) {
    if (!snapshot.value || !selected.value) {
      return false;
    }
    switch (command) {
      case 'tree': show('tree');
        break;
      case 'left': show('left');
        break;
      case 'right': show('right');
        break;
      case 'round-current': return showRound();
      case 'round-previous': return showRound(round.value - 1);
      case 'round-next': return showRound(round.value + 1);
      case 'previous': return step(-1);
      case 'next': return step(1);
      case 'final': show('focus', snapshot.value.matches.at(-1));
        break;
      case 'focus': show('focus');
        break;
      case 'matchup': show('match');
        break;
      case 'zoom-in':
      case 'zoom-out': {
        if (view.value === 'match' || view.value === 'title' || !selectedBox.value) {
          return false;
        }
        const before = position.value.zoom;
        const factor = command === 'zoom-in'
          ? 1.25
          : 0.8;
        const after = framePair(selectedBox.value, before * factor, boxes.value.at(-1));
        // A manual wheel zoom can already be closer than the button limit.
        if (after.zoom === before || (factor > 1 && after.zoom < before)) {
          return false;
        }
        position.value = after;
        return true;
      }
      default: return false;
    }
    return true;
  }

  function key(event: KeyboardEvent) {
    if (event.altKey || event.metaKey || event.ctrlKey || event.repeat || !snapshot.value) {
      return;
    }
    const bindings: Record<string, string> = {
      'escape': 'tree',
      't': 'tree',
      'l': 'left',
      'r': 'right',
      'a': 'round-current',
      'arrowup': 'round-previous',
      'arrowdown': 'round-next',
      'arrowleft': 'previous',
      'arrowright': 'next',
      'f': 'final',
      'z': 'focus',
      'enter': 'matchup',
      '+': 'zoom-in',
      '=': 'zoom-in',
      '-': 'zoom-out',
    };
    const input = event.key.toLowerCase();
    if (Object.hasOwn(bindings, input)) {
      navigate(bindings[input]!);
      event.preventDefault();
    }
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
    show,
    navigate,
    key,
    wheel,
    down,
    move,
    up,
  };
}

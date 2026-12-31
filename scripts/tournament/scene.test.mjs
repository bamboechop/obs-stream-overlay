import assert from 'node:assert/strict';
// eslint-disable-next-line test/no-import-node-test -- Uses the built-in Node runner.
import { it } from 'node:test';
import { nextTick, shallowRef } from 'vue';
import { adjacent, camera, height, layoutKey, matchName, pairings, paths, roundLayout, treeLayout, width } from '../../src/components/tournament/bracket.ts';
import { useNavigation } from '../../src/components/tournament/navigation.ts';
import fixtures from './fixtures.json' with { type: 'json' };

// Same zero-based positions and feeder slots as describeBracket, with a
// repeatable mix of left/right byes. No scores or private entrant metadata.
function draw(size) {
  const capacity = 2 ** Math.ceil(Math.log2(size));
  const matches = [];
  let previous = [];
  for (let count = capacity / 2, round = 1; count >= 1; count /= 2, round++) {
    previous = Array.from({ length: count }, (_, position) => {
      const bye = round === 1 && (position * 5 % count) < capacity - size;
      function slot(side) {
        const source = previous[2 * position + side];
        if (source) {
          const advanced = source.first.entryId ?? source.second.entryId;
          return {
            fromMatchId: source.id,
            entryId: source.bye ? advanced : null,
          };
        }
        const empty = bye && side === position % 2;
        return {
          fromMatchId: null,
          entryId: empty
            ? null
            : `entry-${position}-${side}`,
        };
      }
      const match = {
        round,
        position,
        id: `${round}-${position}`,
        side: count === 1
          ? 'final'
          : position < count / 2
            ? 'left'
            : 'right',
        bye,
        first: slot(0),
        second: slot(1),
      };
      matches.push(match);
      return match;
    });
  }
  return { ...fixtures.open, matches };
}

function checkLayout(boxes) {
  for (const [index, box] of boxes.entries()) {
    assert.ok(box.w > 0 && box.h > 0);
    assert.ok(box.x >= box.w / 2 && box.x + box.w / 2 <= width);
    assert.ok(box.y >= box.h / 2 && box.y + box.h / 2 <= height);
    for (const other of boxes.slice(index + 1)) {
      assert.ok(Math.abs(box.x - other.x) >= (box.w + other.w) / 2
        || Math.abs(box.y - other.y) >= (box.h + other.h) / 2);
    }
  }
}

it('keeps the fixed tree, halves, and every round on stage for 2–53 entrants', () => {
  for (let size = 2; size <= 53; size++) {
    const state = draw(size);
    const tree = treeLayout(state);
    checkLayout(tree);
    assert.ok(Math.abs(tree.at(-1).x - width / 2) < 0.001);
    assert.equal(tree.at(-1).y, height / 2);
    assert.equal(state.matches.filter(match => !match.bye).length, size - 1);
    assert.equal(paths(tree, new Map()).length, tree.length - 1);
    for (const side of ['left', 'right']) {
      const half = treeLayout(state, side);
      checkLayout(half);
      assert.equal(paths(half, new Map()).length, half.length - 1);
      assert.ok(half.every(box => box.match.side === side || box.match.side === 'final'));
    }
    for (let round = 1; round <= state.matches.at(-1).round; round++) {
      checkLayout(roundLayout(state, round));
    }
  }
});

it('distinguishes known bye paths from unseen decisions in a crowded preliminary', () => {
  const state = draw(52);
  const links = paths(treeLayout(state), new Map());
  assert.equal(links.filter(edge => edge.known).length, 12);
  assert.equal(pairings(state, 1).length, 20);
  assert.equal(matchName(state.matches.at(-2), 6), 'Halbfinale B');
  assert.equal(matchName(state.matches.at(-1), 6), 'Finale');
});

it('colours a published path before Advance, without filling a future slot', () => {
  const state = draw(52);
  const tree = treeLayout(state);
  const [contest, tied] = pairings(state, 1);
  const results = new Map([
    [
      contest.id,
      { winnerEntryId: contest.first.entryId },
    ],
    [
      tied.id,
      { winnerEntryId: null },
    ],
  ]);
  const links = paths(tree, results);
  assert.equal(links.filter(edge => edge.known).length, 13);
  assert.equal(links.find(edge => edge.id === contest.id).known, true);
  assert.equal(links.find(edge => edge.id === tied.id).known, false);
  const slots = state.matches.flatMap(match => [match.first, match.second]);
  assert.equal(slots.find(slot => slot.fromMatchId === contest.id).entryId, null);
});

it('accepts Deck camera commands and reports the limits of a crowded draw', () => {
  const state = draw(52);
  const { navigate, position, selected, down, move, up } = useNavigation(shallowRef(state));
  assert.equal(navigate('zoom-out'), false);
  assert.equal(navigate('round-previous'), false);
  for (const name of [
    'left',
    'right',
    'round-current',
    'round-next',
    'round-previous',
    'next',
    'previous',
    'focus',
    'tree',
    'zoom-in',
    'zoom-out',
    'final',
    'matchup',
  ]) {
    assert.equal(navigate(name), true, name);
  }
  assert.equal(selected.value.side, 'final');
  assert.equal(navigate('zoom-in'), false);
  assert.equal(navigate('tree'), true);
  assert.equal(position.value.zoom, 1);
  navigate('zoom-in');
  const before = position.value;
  assert.equal(navigate('pan-right'), false);
  const currentTarget = {
    getBoundingClientRect: () => ({ width }),
    setPointerCapture() {},
  };
  down({
    button: 0,
    clientX: 100,
    clientY: 100,
    currentTarget,
  });
  move({ clientX: 60, clientY: 80, currentTarget });
  up();
  assert.ok(position.value.x > before.x && position.value.y > before.y);
  assert.equal(state.currentRound, 1);
});

it('steps through titles in both directions without entering byes or wrapping', () => {
  const state = draw(52);
  const nav = useNavigation(shallowRef(state));
  const contests = pairings(state, 1);
  nav.navigate('matchup');
  for (const [command, order] of [
    ['next', contests],
    [
      'previous',
      contests.toReversed(),
    ],
  ]) {
    for (const match of order.slice(1)) {
      assert.equal(nav.navigate(command), true);
      assert.equal(nav.view.value, 'title');
      assert.equal(nav.selected.value.id, match.id);
      assert.equal(nav.navigate('zoom-in'), false);
    }
    assert.equal(nav.navigate(command), false);
    assert.equal(nav.selected.value.id, order.at(-1).id);
    assert.equal(nav.view.value, 'title');
  }
  nav.navigate('tree');
  nav.navigate('next');
  assert.equal(nav.view.value, 'focus');
});

it('protects the automatic tree while respecting explicit public views during a same-round bulk reveal', () => {
  const closed = {
    ...draw(8),
    revision: 2,
    phase: 'closed',
  };
  const results = pairings(closed, 1).map(match => ({
    ...fixtures.revealed.results[0],
    matchId: match.id,
    winnerEntryId: match.first.entryId,
    eliminated: { ...fixtures.revealed.results[0].eliminated, entryId: match.second.entryId },
  }));
  const published = {
    ...closed,
    revision: 3,
    phase: 'revealed',
    results,
  };
  for (const [command, expected] of [
    [undefined, 'title'],
    ['tree', 'tree'], // Baum is deliberate even when the automatic tree is already on screen.
    ['left', 'left'],
    ['right', 'right'],
    ['round-current', 'round'],
    ['focus', 'focus'],
  ]) {
    const snapshot = shallowRef(closed);
    const ready = shallowRef(true);
    const nav = useNavigation(snapshot, ready);
    if (command) {
      assert.equal(nav.navigate(command), true);
    }
    const selected = nav.selected.value.id;
    ready.value = false;
    snapshot.value = null;
    ready.value = true;
    snapshot.value = published;
    assert.equal(nav.view.value, expected);
    assert.equal(nav.selected.value.id, selected);
  }
});

it('keeps the default tree through a close or unchanged return but conceals a newly decided tie', () => {
  const snapshot = shallowRef(fixtures.open);
  const ready = shallowRef(true);
  const nav = useNavigation(snapshot, ready);
  ready.value = false;
  snapshot.value = { ...fixtures.open, revision: 2, phase: 'closed' };
  ready.value = true;
  assert.equal(nav.view.value, 'tree');

  snapshot.value = fixtures.partial;
  ready.value = false;
  ready.value = true;
  assert.equal(nav.view.value, 'tree');
  ready.value = false;
  snapshot.value = fixtures.revealed;
  ready.value = true;
  assert.equal(nav.view.value, 'title');
});

it('keeps focus on a visible bye when the only contest is in the other half', () => {
  const state = draw(33);
  const nav = useNavigation(shallowRef(state));
  const half = nav.selected.value.side === 'left'
    ? 'right'
    : 'left';
  nav.key({
    key: half[0],
    preventDefault() {},
  });
  const visible = nav.boxes.value.map(box => box.match.id);
  nav.key({
    key: 'z',
    preventDefault() {},
  });
  assert.equal(nav.selected.value.side, half);
  assert.equal(nav.selected.value.bye, true);
  assert.ok(visible.includes(nav.selected.value.id));
});

it('keeps one camera for tree and focus, but replaces the board on every reflow', () => {
  const tree = layoutKey('tree', 1);
  assert.equal(layoutKey('focus', 1), tree);
  assert.equal(layoutKey('focus', 6), tree);
  const boards = [
    tree,
    layoutKey('left', 1),
    layoutKey('right', 1),
    layoutKey('round', 1),
    layoutKey('round', 2),
  ];
  assert.equal(new Set(boards).size, boards.length);
});

it('uses the same contested neighbours for preloading and presentation', () => {
  const state = draw(52);
  const list = pairings(state, 1);
  for (const [index, match] of list.entries()) {
    assert.equal(adjacent(state, match, -1), list[index - 1]);
    assert.equal(adjacent(state, match, 1), list[index + 1]);
  }
});

it('bounds drag and zoom, skips byes, supports manual focus and holds through recovery', async () => {
  const initial = draw(52);
  const snapshot = shallowRef(initial);
  const nav = useNavigation(snapshot);
  const press = key => nav.key({
    key,
    preventDefault() {},
  });
  assert.deepEqual(camera(-100, 5000, 10), { x: width / 12, y: height - height / 12, zoom: 6 });
  press('r');
  assert.equal(nav.selected.value.side, 'right');
  press('a');
  assert.equal(nav.boxes.value.length, 32);
  press('ArrowRight');
  const second = pairings(initial, 1)[1];
  assert.equal(nav.selected.value.id, second.id);
  assert.equal(nav.view.value, 'focus');
  assert.ok(nav.position.value.zoom > 1);
  press('Enter');
  snapshot.value = null;
  await nextTick();
  snapshot.value = { ...initial, currentRound: 2, revision: 6 };
  await nextTick();
  assert.equal(nav.view.value, 'match');
  assert.equal(nav.selected.value.id, second.id);
  press('a');
  assert.equal(nav.round.value, 2);
  press('f');
  assert.equal(nav.selected.value.side, 'final');
  nav.choose(nav.selected.value);
  assert.equal(nav.view.value, 'match');
  snapshot.value = { ...initial, year: 2027 };
  await nextTick();
  assert.equal(nav.view.value, 'tree');
  assert.equal(nav.position.value.zoom, 1);
});

it('never changes the selected final or consumes a result on repeat input', async () => {
  const snapshot = shallowRef(fixtures.open);
  const nav = useNavigation(snapshot);
  nav.key({
    key: 'Enter',
    preventDefault() {},
  });
  for (const state of [fixtures.partial, fixtures.revealed]) {
    snapshot.value = state;
    await nextTick();
    nav.key({ key: 'Escape', repeat: true });
    assert.equal(nav.view.value, 'match');
    assert.equal(nav.selected.value.id, fixtures.open.matches[0].id);
  }
});

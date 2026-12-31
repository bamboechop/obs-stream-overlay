import assert from 'node:assert/strict';
// eslint-disable-next-line test/no-import-node-test -- Uses the built-in Node runner.
import { it } from 'node:test';
import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { createServer } from 'vite';
import { h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import fixtures from './fixtures.json' with { type: 'json' };

it('renders only published scores and credits for the selected matchup', async () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const vite = await createServer({
    root,
    plugins: [
      vue(),
    ],
    configFile: false,
    envDir: false,
    define: {
      'import.meta.env.VITE_DIE_TOASTEREI_BASE_URL': JSON.stringify('https://example.test'),
    },
    resolve: {
      alias: { '@': `${root}src` },
    },
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });

  try {
    const { default: Matchup } = await vite.ssrLoadModule('/src/components/tournament/Matchup.vue');
    async function render(state, match = state.matches[0], last = 1, frame) {
      const result = state.results.find(item => item.matchId === match.id);
      const html = await renderToString(h(Matchup, { state, match, last, result, frame }));
      const images = [
        ...html.matchAll(/\/v1\/tournaments\/2026\/images\/([^"]+)/g),
      ].map(match => match[1]);
      assert.deepEqual([
        ...new Set(images),
      ], [match.first.entryId, match.second.entryId]);
      if (result?.decision === 'coin' && !frame) {
        assert.deepEqual(images.slice(2), [match.first.entryId, match.second.entryId]);
      }
      return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    }

    const { open, partial, revealed } = fixtures;
    const closed = await render({ ...open, phase: 'closed' });
    assert.doesNotMatch(closed, /Stimme|%|KW|Finalsieg|Münze/);
    const pending = await render(partial);
    assert.match(pending, /0 Stimmen 0 Stimmen/);
    assert.match(pending, /Münze werfen/);
    assert.doesNotMatch(pending, /%|KW|Finalsieg/);
    const decided = await render(revealed);
    assert.match(decided, /Finalsieg/);
    assert.match(decided, /von Pixel KW 12 \(18\.03\.2026\)/);
    assert.equal(decided.match(/KW/g)?.length, 1);

    const result = revealed.results[0];
    const champion = { ...result.eliminated, entryId: result.winnerEntryId, username: 'Keks' };
    const crowned = { ...revealed, phase: 'crowned', champion };
    assert.match(await render(crowned), /von Keks/);
    // Even a saved 0–0 and the previous celebration cannot leak into a title.
    const title = await renderToString(h(Matchup, {
      state: crowned,
      match: crowned.matches[0],
      last: 1,
      titleOnly: true,
      result,
      frame: { progress: 1, won: true, celebrating: true },
    }));
    assert.equal(title.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), 'Finale Wer wird Toasty des Jahres?');
    assert.doesNotMatch(title, /<img|duel|credit|victor|winner|celebration|score|path/);
    const during = frame => render(crowned, crowned.matches[0], 1, frame);
    assert.doesNotMatch(await during({ progress: 0.3 }), /Keks|Pixel|KW|Finalsieg|Münze|%/);
    assert.doesNotMatch(await during({ progress: 1, tossMs: 2005 }), /Keks|Pixel|KW|Finalsieg|%/);
    assert.doesNotMatch(await during({ progress: 1, won: true }), /Keks|Vorschau/);
    const debut = await during({ progress: 1, won: true, celebrating: true });
    assert.match(debut, /von Keks/);
    assert.match(debut, /Vorschau · Twitch-Emote 2027 bamboechop GG!/);
    const earlier = {
      ...open.matches[0],
      side: 'left',
      id: 'semifinal',
      second: { entryId: 'earlier-opponent', fromMatchId: null },
    };
    const votes = {
      ...result,
      decision: 'votes',
      matchId: earlier.id,
      eliminated: { ...result.eliminated, entryId: earlier.second.entryId, username: 'Toast' },
      first: { votes: 8, percentage: 53.333 },
      second: { votes: 7, percentage: 46.667 },
    };
    const replay = await render({
      ...crowned,
      results: [votes, result],
    }, earlier, 2);
    assert.match(replay, /8 Stimmen 53 % Im Finale/);
    assert.match(replay, /von Toast/);
    assert.doesNotMatch(replay, /Keks|Pixel/);

    votes.first = { votes: 5, percentage: 62.5 };
    votes.second = { votes: 3, percentage: 37.5 };
    const close = await render({
      ...revealed,
      results: [votes],
    }, earlier, 2);
    assert.match(close, /5 Stimmen 63 % Im Finale 3 Stimmen 37 %/);
  } finally {
    await vite.close();
  }
});

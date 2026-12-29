// Node only. Keep the organizer credential out of Vite and browser sources.

export async function sendLiveCommand({ year, round, matchId, action }, {
  base = process.env.TOURNAMENT_API_BASE_URL,
  token = process.env.TOURNAMENT_LIVE_TOKEN,
} = {}) {
  if (!Number.isSafeInteger(year) || year < 1000 || year > 9999
    || !Number.isSafeInteger(round) || round < 1
    || typeof matchId !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(matchId)
    || !['reveal', 'coin'].includes(action)) {
    throw new Error('Expected a pinned tournament reveal or coin command');
  }
  if (!base || !token || !/^[a-f0-9]{64}$/.test(token)) {
    throw new Error('Missing tournament live configuration');
  }
  const url = new URL(base);
  if (url.username || url.password || url.search || url.hash
    || (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1'))) {
    throw new Error('Expected an HTTPS backend base URL');
  }
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/v1/live/tournaments/${year}/rounds/${round}/matches/${matchId}/${action}`;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if ([400, 401, 403, 404, 409].includes(response.status)) {
      return { status: 'rejected', httpStatus: response.status };
    }
    if (response.status === 200) {
      const { changed, snapshot } = await response.json();
      const result = snapshot?.results?.find(item => item.matchId === matchId);
      if (typeof changed === 'boolean' && snapshot?.year === year && result
        && (action !== 'coin' || result.decision === 'coin')) {
        return {
          status: changed ? 'published' : 'unchanged',
          snapshot,
        };
      }
    }
  } catch {
    // A lost response can follow a successful commit. Never retry a different target.
  }
  return { status: 'unknown' };
}

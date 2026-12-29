# OBS tournament integration · BMB-415

Start with the [backend contract](https://github.com/bamboechop/die-toasterei/blob/main/packages/backend/tournament-live.md). Deploy the authenticated bot receiver first, then the backend, then this overlay. The overlay uses the existing VITE_DIE_TOASTEREI_BASE_URL and VITE_BAMBBOT_API_URL including any API prefix, without /v1 or a trailing slash. Allow the overlay origin on both servers. Never put a publication credential in the browser.

## Read-only integration for BMB-409 through BMB-411

See [Voting reminders](voting-reminders.md) for the independent browser source, audio setup and one-shot event. It mounts the same reader separately so hiding it leaves Twitch polls available.

Each browser source mounts [provideTournament](../../src/composables/tournament.composable.ts) once. `PollView` and `TournamentView` call it directly. `VotingReminderView` uses the voting reminder composable. Child components can use this Vue setup code.

    const tournament = inject(tournamentKey)!
    const { snapshot, available } = tournament
    const off = tournament.onTransition((event, published) => {
      // Gate presentation on stream status and actual OBS source visibility here.
    })
    onBeforeUnmount(off)

Use available.value and snapshot.value for presentation. False means loading or unavailable. A successful null snapshot means no published edition. Use tournamentImageUrl(base, year, entryId) from [the reader](../../src/services/tournament.service.ts) to load archived images. The results array includes only published scores and decisions. A pending-coin result has no winner. Read the stored decision for replay. Credits belong only to the eliminated entry or explicitly crowned champion.

The reader loads GET /v1/tournaments/current on mount and on every bot SSE open. It observes toasterei.tournament.changed on GET /twitch/eventstream and checks the public state every 15 seconds even on a quiet stream. It retries the stream every 30 seconds after five failures. The 10-second freshness check needs reasonably synchronized clocks. Cues are callbacks for one confirmed adjacent revision only. A gap, stale hint, duplicate, superseded response, new year or snapshot refresh cannot trigger a cue. Document visibility changes call resync(). Also call it when an OBS source becomes visible again if the browser did not reload. Keep hidden sources silent and never queue missed cues. Gate on streaming status separately. No transition callback is replayed to a new subscriber.

## Scene and reveals for BMB-410 and BMB-411

[Dedicated tournament scene](scene.md) covers the /tournament source, placement, mic and cue rehearsal, presentation controls and saved replay. Keep the selected match on screen for a live reveal. The browser only reads results.

## Trusted organizer transport for BMB-412

Use [live.mjs](live.mjs) from a trusted local Node process only. Set TOURNAMENT_API_BASE_URL to the HTTPS backend base including its prefix and TOURNAMENT_LIVE_TOKEN to the dedicated organizer secret configured there. Allow only 127.0.0.1 for HTTP test servers. Keep both machine keys out of OBS sources, VITE variables, Stream Deck profiles and logs. A local integration must authenticate deliberate organizer input independently of scene visibility. There is no local HTTP command listener.

    import { sendLiveCommand } from './scripts/tournament/live.mjs'

    const target = Object.freeze({ year, round, matchId, action: 'reveal' })
    const acknowledgement = await sendLiveCommand(target)

The only other action is coin, requested separately on a published tie. Both POST directly to /v1/live/tournaments/{year}/rounds/{round}/matches/{matchId}/{action}. The caller must pin the target before any await. Never infer the next action from a repeated press, auto-advance the selection or issue a write for replay. Cadence, button mapping and source controls belong to BMB-412.

| Status | Meaning and response |
| --- | --- |
| published | Commit confirmed. Use the returned snapshot for acknowledgement. Keep animations on one delivery path. |
| unchanged | Already published. Read the saved snapshot silently. |
| rejected | Check httpStatus, refresh and resolve the target, authorization or state error. |
| unknown | Timeout, connection loss or ambiguous response. Re-read state. Retry only the identical pinned target if necessary. |

Invalid configuration or target throws before sending. The live key grants no open, close, bulk reveal, advance, crown, turnout or preview rights. Bulk publication in the AFE can finish a pending coin while OBS is offline.

## Verification

Run npm ci and npm run test:tournament with Node 24. [Fixtures](fixtures.json) contain anonymous open, pending and decided final snapshots plus a coin notice. Set the example sentAt to Date.now() when simulating a fresh event. The backend's test:tournament-live loads [test-overlay.mjs](test-overlay.mjs) with Vue, Vite, Node EventSource and an in-memory renderer. It tests HTTP and stream recovery without operating OBS or Twitch. BMB-413 still needs actual video, audio, Twitch and Stream Deck acceptance.

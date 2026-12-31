# Voting reminders · BMB-409 and BMB-420

## Before enabling

Use the [BMB-415 integration](README.md) with a published public tournament. Check that [the public ballot](https://die-toasterei.bamboechop.at/turnier) opens for a logged-out viewer and that BMB-414 answers `!turnier` with that link after announcement. Keep this source disabled until both pass. A successful response for the Vue shell alone does not verify the ballot.

## OBS browser source

1. Create **one** browser input named exactly **Toasty Voting Reminder** at `/tournament-reminder` on the same origin as `/poll` and `/toasterei-wheel-spin`. Use the full canvas, e.g. 2560×1440 or 1920×1080, aligned at (0, 0). The borderless panel sits at 18% of the canvas height. It slides in from the left and back out during the last 500 ms of each appearance. Reuse that input as a reference across scenes. Keep the existing Poll and Wheel sources.
2. Keep shutdown when hidden and refresh on activation off. Enable **Control audio via OBS**, select the intended stream track and **Monitor and Output**. Check the monitoring device and avoid recapturing it via desktop audio. Verify the monitoring path and stream recording separately. Both cues use the BMB-411 gain of 0.6. Adjust the input fader during a mix rehearsal.
3. Use the existing OBS WebSocket configuration. The source checks stream status and Program activity by input name and listens for changes. Preview alone does not enable it. Hide the scene item to cancel sound, timers and presentation. Re-enabling reads state silently. Remove the source to roll back.

## One-shot contract for BMB-412

From an authenticated OBS WebSocket client send one `BroadcastCustomEvent` with this request data.

```json
{ "eventData": { "action": "tournament.remind" } }
```

The OBS response confirms broadcast only. The overlay consumes the resulting `CustomEvent` once if eligible. There is no queue, replay, URL change, tournament write or organizer token. Repeated presses while displaying or suppressed are ignored. The [Stream Deck bridge](stream-deck/README.md) adds a request ID and timestamp and waits for a source receipt. The original event above remains fire-and-forget.

## Panel and cue rules

| Event | Panel | Sound |
| --- | --- | --- |
| Confirmed opening | **Abstimmung eröffnet** for eight seconds | Silent |
| Periodic or manual reminder | Four five-second slots | [Voting](../../public/audio/tournament/voting.mp3) once on entry |
| New ad reminder with Auto on | Until ten seconds after the scheduled ad end | Voting once on entry |
| Ad takes over a reminder with Auto on | Keep the pairing and rotation clock. Update the deadline to the ad end plus ten seconds. | Let the current cue finish without restarting |
| Pairing or prize changes | Only the middle of the panel rotates | Silent |
| Confirmed close | Immediately replace any invitation with **Abstimmung beendet** for eight seconds. Keep results hidden. | [Closing](../../public/audio/tournament/closing.mp3) once on entry |

Closing uses the last note of Voting, resampled into a descending G–E–C phrase. The title, round and website-only **!turnier** invitation stay fixed during rotation. The [scene's round names](../../src/components/tournament/bracket.ts) count back from the final in the public bracket. Eight entries start at **Viertelfinale**. With 52 entries the order is **Vorrunde**, **Sechzehntelfinale**, **Achtelfinale**, **Viertelfinale**, **Halbfinale**, **Finale**.

## What to rehearse with isolated fixtures

- Start mid-round or after an off-stream open. Wait for a fresh read, then trigger once. Expect one Voting cue, four five-second slots and dismissal at 20 seconds. The next randomized 20–30 minute wait starts on dismissal. Only playable pairings appear. The final alternates with the following year's Twitch emote prize.
- Turn **Auto** off. Periodic and ad-break reminders stop. **Erinnern** and the one-shot event still work when eligible. Toggling Auto leaves an ordinary manual reminder and live round announcements in place. Turning it back on starts a fresh interval after any current notice.
- Reload the browser source or restart OBS with the same browser profile and origin. The next reminder continues the rotation for that year and round. The next slide index and Auto preference are saved in localStorage. If storage is unavailable they persist in memory until reload. Auto defaults to on.
- Simulate a fresh ad, then a later break during the first note of a manual reminder. Check for one complete Voting cue per appearance. With Auto off the break immediately suppresses the panel and audio. In both modes manual requests stay blocked through the ten-second grace period. A late event uses only the remaining break. Duplicate events do not replay the cue.
- Start a simulated poll or wheel spin during entry, rotation or exit. The panel and audio stop immediately. Same-origin sources signal occupancy through the result hold and queued spins. Interrupted or blocked notices are dropped.
- Interrupt the poll feed across its scheduled end. Without a result, the poll clears silently five seconds after `ends_at`. Allow up to 2.5 seconds for the last busy signal to expire. A real end event gets the full five-second result display.
- Send fresh adjacent open and close events with matching snapshots. Repeat the close after dismissal. A gap, reload, duplicate event, return to Program or reconnect must stay silent. A hidden source, unavailable snapshot, lost event stream or disconnected OBS socket suppresses presentation immediately, including during slide-out.
- Run `npm run test:tournament` with Node 24 for deterministic timing and recovery checks. Use disposable profiles and fixture endpoints for presentation testing. Leave live commands and the public tournament untouched.

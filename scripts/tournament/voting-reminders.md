# Voting reminders · BMB-409

## Before enabling

Use the [BMB-415 integration](README.md) with a published public tournament. Check that [the public ballot](https://die-toasterei.bamboechop.at/turnier) opens for a logged-out viewer and that BMB-414 answers `!turnier` with that link after announcement. Keep this source disabled until both pass. A successful response for the Vue shell alone does not verify the ballot.

## OBS browser source

1. Create **one** browser input named exactly **Toasty Voting Reminder** at `/tournament-reminder` on the same origin as `/poll` and `/toasterei-wheel-spin`. Use the full canvas, e.g. 2560×1440 or 1920×1080, aligned at (0, 0). The panel starts at 18% of the canvas height and fades out to the right. Reuse that input as a reference across scenes. Keep the existing Poll and Wheel sources.
2. Keep shutdown when hidden and refresh on activation off. Enable **Control audio via OBS**, select the intended stream track and **Monitor and Output**. Check the monitoring device and avoid recapturing it via desktop audio. Verify the monitoring path and stream recording separately. The BMB-411 Voting MP3 plays at the demo gain of 0.6. Adjust the input fader during a mix rehearsal.
3. Use the existing OBS WebSocket configuration. The source checks stream status and Program activity by input name and listens for changes. Preview alone does not enable it. Hide the scene item to cancel sound, timers and presentation. Re-enabling reads state silently. Remove the source to roll back.

## One-shot contract for BMB-412

From an authenticated OBS WebSocket client send one `BroadcastCustomEvent` with this request data.

```json
{ "eventData": { "action": "tournament.remind" } }
```

The OBS response confirms broadcast only. The overlay consumes the resulting `CustomEvent` once if eligible. There is no queue, replay, URL change, tournament write or organizer token. Repeated presses while displaying or suppressed are ignored. The [Stream Deck bridge](stream-deck/README.md) adds a request ID and timestamp and waits for a source receipt. The original event above remains fire-and-forget.

## What to rehearse

- Start mid-round or after an off-stream open. Wait for a fresh read, then trigger once. Expect one Voting cue, four five-second slots and dismissal at 20 seconds. The next randomized 20–30 minute wait starts on dismissal. Only playable pairings appear. The final alternates with the following year's Twitch emote prize.
- Turn **Auto** off. Periodic and ad-break reminders stop. **Erinnern** and the one-shot event still work when eligible. Toggling Auto leaves an ordinary manual reminder and live round announcements in place. Turning it back on starts a fresh interval after any current notice.
- Reload the browser source or restart OBS with the same browser profile and origin. The next reminder continues the rotation for that year and round. The next slide index and Auto preference are saved in localStorage. If storage is unavailable they persist in memory until reload. Auto defaults to on.
- Start an ad during a reminder. The sound stops. With Auto on the same panel continues silently until ten seconds after the event's scheduled end. With Auto off the panel disappears. Either way a manual press is suppressed through that deadline. A late event uses only the remaining break. Polls and wheel spins have priority. Same-origin sources signal occupancy through the result hold and queued spins. Interrupted or blocked notices are dropped.
- Interrupt the poll feed across its scheduled end. Without a result, the poll clears silently five seconds after `ends_at`. Allow up to 2.5 seconds for the last busy signal to expire. A real end event gets the full five-second result display.
- Open or close a round live. Expect an eight-second silent announcement only on a fresh confirmed transition. Closing removes the invitation immediately. A gap, reload, duplicate event, return to Program or reconnect must stay silent. A hidden source, unavailable snapshot, lost event stream or disconnected OBS socket suppresses presentation.
- Run `npm run test:tournament` with Node 24 for deterministic timing and recovery checks. Use disposable profiles and fixture endpoints for presentation testing. Leave live commands and the public tournament untouched.

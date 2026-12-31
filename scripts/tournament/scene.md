# Toasty des Jahres · dedicated OBS scene

The `/tournament` browser source presents the public draw. It needs neither an AFE session nor a Twitch login. The `readOnlyObs` route option skips desktop scene actions and Twitch ad checks. The source listens for OBS browser visibility and activation events to refresh the draw. Use the same overlay origin and [BMB-415 endpoints](README.md) as the other browser sources. Keep organizer credentials out of the browser. Serve the Vue history fallback at this route.

## Scene setup

1. In a disposable collection create **Toasty des Jahres**. Start with **Background Image Slideshow** at canvas size. Reference existing sources without changing their settings or filters.
2. Add a browser source named exactly **Turnier** at `<overlay origin>/tournament`. Use the default transparent browser CSS, no crop, top-left alignment, and the dimensions below. Leave **Shutdown source when not visible** and **Refresh browser when scene becomes active** off to preserve the presenter's selection.
3. Add the existing **Webcam Group** in the upper right. Use **Bottom Bar Component** along the bottom for the taskbar, chat and clock. Keep chat's full transparent headroom. Set transforms on the new scene items only. Place Turnier above the background without any opaque backing behind the frame.
4. Use 60 fps for the browser source and enable **Control audio via OBS**. Route it to the intended stream and recording tracks. Rehearse monitoring separately and avoid capturing the same output through desktop audio. The overlay checks stream status and Program activity via the configured OBS WebSocket. A renamed input will prevent automatic playback.
5. Check the program output with the camera and a tall chat avatar before going live. The active source has a lime border, with a white frame when inactive or unavailable. The title bar and desktop buttons match other overlay windows. Use OBS **Interact** for keyboard and mouse controls.

| Canvas | Turnier size and origin | Webcam reservation | Bottom bar reservation |
| --- | --- | --- | --- |
| 2560×1440 | 1920×1260 at (16, 24) | 600×481 at (1955, 5) | 2560×132 at (0, 1308) |
| 1920×1080 | 1440×945 at (12, 18) | 450×361 at (1466, 4) | 1920×99 at (0, 981) |

Use the canvas row even when OBS rescales the output. For a native 1080p canvas, scale references to the 1440p webcam and bottom bar to 75%. The window fits its browser viewport uniformly.

### Source size comparison · BMB-419

Keep **1920×1260** for the main scene on the 2560×1440 canvas. Fullscreen enlarges the same window by 14.3% to about 2194×1440, with 183 transparent pixels on each side. It occupies the webcam and chat areas without showing additional rounds. Use Aktuell for larger opening portraits and Fokus for a single pairing. Fullscreen is an option for a separate camera-free and chat-free shot.

Compare [52 entries with 12 byes](evidence/BMB-419-52.webp) and [eight entries](evidence/BMB-419-8.webp). Both columns use the same scale. The gray gutters show transparent source space. The [before and after](evidence/BMB-419-changes.webp) compares the 1920×1260 build at `96a67c7` with BMB-419.

These are offline Chromium captures using synthetic results and local emotes. To repeat the framing checks with a fixture, use T, L, R, A, Z and + on the opening round. Then open a final-round fixture, press A, ↑ and Z for Halbfinale A, → for B and F for Finale. Check the lime outline, the gold portrait corners and the entire trophy. Actual OBS composition and physical controls still need a rehearsal.

## Presenter controls

| Input | Effect |
| --- | --- |
| T or Escape | Return to the whole tree and reset pan and zoom |
| L / R | Fit the left or right half, including the final. With only byes in that half, focus starts on its first bye |
| A | Show the current round and select its first contested pairing |
| ↑ / ↓ | Browse the preceding or following round without advancing the tournament |
| Click a pairing or press Z | Focus the clicked or selected match in the tree |
| F | Focus the final |
| Enter or click the focused pairing again | Hold the large matchup, showing any already published result. From a recap, Enter returns to the anonymous matchup |
| ← / → | Skip byes and stop at either end of the round. From a matchup or title, show only the next or previous title. From a bracket, focus the selected card |
| O | Introduce the selected contest with Opening and hold both portraits anonymously, even for an already published result |
| J | Show both journeys for the selected final, including byes and previous results. Use F then J, then Enter |
| 1 / 2 / 3 | Select quick, normal (default) or dramatic pacing before playback. The choice lasts until changed or reloaded |
| P | Play the selected published score and any stored decision. Ignore repeated presses while playing |
| + / − or Deck zoom | Zoom on the outlined selection up to 6×, stopping sooner to fit large cards and the final trophy |
| Wheel | Zoom at the pointer up to 6×. Z or Fokus restores the selected pair |
| Drag when zoomed | Pan within the board |

The full tree is for orientation. Use A for larger portraits in a crowded preliminary, then focus or open a pairing. Gold paths mark published winners and byes. The destination stays pending until advancement. A question mark means an unresolved slot. The round grid uses published vote counts. The discussion view shows both percentages when defined, the saved outcome and only that match's eligible credits. A 0–0 has no percentage. **Münze werfen** is a waiting state.

### Live reveals and replay

1. Select the match and press O. For the final, use J to open the recap. The finalist's own score is first in each row. Hold for discussion as long as needed.
2. Trigger the authorized **reveal** separately. Publication is immediate. The read-only source animates a confirmed individual transition only while holding that exact match on Program during a stream. The count takes 0.95, 2.05 or 3.85 seconds. With no votes, dramatic mode uses the 2.05-second count and keeps its usual pause. Both bars run from the same clock. A winner's gold route follows the published feeder edge, leaving the actual bracket slots untouched.
3. For **Münze werfen**, wait for the separate authorized **coin** decision. A 0–0 has no percentage. A decision received during counting waits for the scores to settle. Coin always runs at the recorded speed. The first face belongs to the first slot and the second face to the second slot. Only the server's winner determines the landing.
4. The final winner remains anonymous until **crown**. Hold the final to see the trophy, creator, archived week and next year's chat-size Twitch emote preview. Use T or Escape to exit. Nothing selects another pairing or advances or opens a round.
5. After bulk publication or a missed event, use O then P to reenact the published result. P alone also works. A decided tie replays the saved toss automatically. A pending tie still waits. A crowned final includes the celebration. Replay never calls an organizer endpoint. Manual playback is silent off stream.

## Scene return and suspense

- After stepping in matchup view, **O** introduces the pair once, **Enter** shows the pair or its existing score silently, and **P** replays a saved result. A title alone never plays a live result. The public bracket, round and focus views still show published outcomes.
- The source cancels pending cues on navigation, loss of Program, hiding, disconnect or a failed read. On return the window stays hidden until the public reader responds. A failed read shows the unavailable message. A round or edition change while hidden selects the first contested title in the current round. A fresh page with saved results also starts on a title.
- If new results arrive while the automatic tree is hidden, the scene returns to the selected matchup title. Choose **Baum** or **T** to keep the public tree open across same-round updates, even if the tree is already on screen.
- An unchanged round keeps the selection and pace. An introduction, finalist recap or silently opened unpublished pair stays anonymous through an interruption or bulk publication. Use Enter to show a recovered result. From the recap, the first Enter returns to the anonymous finalists. Replay and confirmed live decisions for the presented pair can still run the show. Always reselect with Deck Intro or Duell after an interruption before trying a live action.

Each portrait belongs to one edition and entrant. The adjacent contested pairings preload during focus and discussion. If an image takes over 300 ms, the local **VERMISST** poster fills its space until it loads. A failed request or 10-second timeout retries after 1, 2 and 4 seconds. A reconnect or returning to the source lets failed portraits try again without refreshing loaded ones.

## Integration and rehearsal

- BMB-411 uses [usePresentation](../../src/components/tournament/presentation.ts) for the held selection, confirmed transitions and presentation keys. [Timing](../../src/components/tournament/reveal.ts) uses the 48 kHz Coin WAV with launch at 235 ms and contacts at 2005, 2160, 2330 and 2465 ms. [Sound](../../src/components/tournament/sound.ts) schedules Web Audio two frames ahead of the visual deadlines to compensate for the measured OBS browser track delay at 60 fps. Check the recording again if the audio path changes. Opening, Result and Champion are the pack MP3s. Voting stays on the reminder source.
- [Stream Deck controls](stream-deck/README.md) share navigation and playback with the keyboard. Load the single Turnier browser input before bringing it to Program so the document observes its own activation. Use the Deck's Intro or Duell on Program before a live command. An ordinary browser preview, scene changes and keyboard input carry no publication authority.
- [BMB-409 voting reminders](voting-reminders.md) use a separate **Toasty Voting Reminder** browser source at `/tournament-reminder`. Keep `/poll` available for Twitch polls.
- For the focused BMB-413 retest, inspect the first frames of both directions on hidden and saved matches (04F, 04O, 04Q), direct coin and crowned replay (04P, 05E), and a hidden advance to the final (05C). Compare an unchanged return, a same-round bulk update and a different round in the same draw with a full hidden document replacement (02A, 04A). Check the recorded fade for retained pixels even if the browser reports the correct title. Verify an interrupted selection rejects both live actions until reselected.
- Run `npm run test:tournament` with Node 24. Rehearse on isolated endpoints with a 52-entry draw, 20 preliminary contests and 12 byes. Check both halves, a pending slot, a 0–0, a stored coin, a normal result and a crowned final. Hide and show the source after updates. Compare portrait, bar and credit bounds before and after the longest names. Check live camera, chat, audio and physical controls separately in BMB-413.

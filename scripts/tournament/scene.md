# Toasty des Jahres · dedicated OBS scene

The `/tournament` browser source presents the public draw. It needs neither an AFE session nor a Twitch login. The `readOnlyObs` route option skips desktop scene actions and Twitch ad checks. The source listens for OBS browser visibility and activation events to refresh the draw. Use the same overlay origin and [BMB-415 endpoints](README.md) as the other browser sources. Keep organizer credentials out of the browser. Serve the Vue history fallback at this route.

## Scene setup

1. In a disposable collection create **Toasty des Jahres**. Start with **Background Image Slideshow** at canvas size. Reference existing sources without changing their settings or filters.
2. Add **Turnier** as a new browser source at `<overlay origin>/tournament`. Use the default transparent browser CSS, no crop, top-left alignment, and the dimensions below. Leave **Shutdown source when not visible** and **Refresh browser when scene becomes active** off to preserve the presenter's selection.
3. Add the existing **Webcam Group** in the upper right. Use **Bottom Bar Component** along the bottom for the taskbar, chat and clock. Keep chat's full transparent headroom. Set transforms on the new scene items only. Place Turnier above the background without any opaque backing behind the frame.
4. Check the program output with the camera and a tall chat avatar before going live. The active source has a lime border, with a white frame when inactive or unavailable. The title bar and desktop buttons match other overlay windows. Use OBS **Interact** for keyboard and mouse controls.

| Canvas | Turnier size and origin | Webcam reservation | Bottom bar reservation |
| --- | --- | --- | --- |
| 2560×1440 | 1920×1260 at (16, 24) | 600×481 at (1955, 5) | 2560×132 at (0, 1308) |
| 1920×1080 | 1440×945 at (12, 18) | 450×361 at (1466, 4) | 1920×99 at (0, 981) |

Use the canvas row even when OBS rescales the output. For a native 1080p canvas, scale references to the 1440p webcam and bottom bar to 75%. The window fits its browser viewport uniformly.

## Presenter controls

| Input | Effect |
| --- | --- |
| T or Escape | Return to the whole tree and reset pan and zoom |
| L / R | Fit the left or right half, including the final. With only byes in that half, focus starts on its first bye |
| A | Show the current round and select its first contested pairing |
| ↑ / ↓ | Browse the preceding or following round without advancing the tournament |
| Click a pairing or press Z | Focus the clicked or selected match in the tree |
| F | Focus the final |
| Enter or click the focused pairing again | Hold the large matchup for discussion |
| ← / → | Previous or next contested pairing in that round, skipping byes and stopping at either end. Stay in discussion mode if already there |
| Wheel or + / − | Zoom at the pointer or center, up to 6× |
| Drag when zoomed | Pan within the board |

The full tree is for orientation. Use A for larger portraits in a crowded preliminary, then focus or open a pairing. Gold paths mark published winners and byes. The destination stays pending until advancement. A question mark means an unresolved slot. The round grid uses published vote counts. The discussion view shows both percentages when defined, the saved outcome and only that match's eligible credits. A 0–0 has no percentage. **Münze werfen** is a waiting state.

The source never publishes, tosses, plays cues or advances. A held pairing stays selected when a decision arrives. Reconnecting and reactivating reload the public snapshot silently. A fresh page or new year starts at the whole tree. During an outage the window suppresses stale results. Each portrait belongs to one edition and entrant. The adjacent contested pairings preload during focus and discussion. If an image takes over 300 ms, the local **VERMISST** poster fills its space until it loads. A failed request or 10-second timeout retries after 1, 2 and 4 seconds. A reconnect or returning to the source lets failed portraits try again without refreshing loaded ones.

## Integration and rehearsal

- BMB-411 can consume the provider's confirmed transitions and use the reserved heading, portrait, center, score and credit regions in `Matchup.vue`. Keep both credit lines in the grid and the decision pinned to the selected match.
- BMB-412 can bind presentation actions in `useNavigation` independently of the trusted organizer transport. Scene changes and presentation keys have no publication authority.
- [BMB-409 voting reminders](voting-reminders.md) use a separate **Toasty Voting Reminder** browser source at `/tournament-reminder`. Keep `/poll` available for Twitch polls.
- Run `npm run test:tournament` with Node 24. Rehearse on isolated endpoints with a 52-entry draw, 20 preliminary contests and 12 byes. Check both halves, a pending slot, a 0–0, a stored coin, a normal result and a crowned final. Hide and show the source after updates. Compare portrait, bar and credit bounds before and after the longest names. Check live camera, chat, audio and physical controls separately in BMB-413.

# Turnier on Stream Deck

The [button inventory](buttons.json) maps **Default Profile → Stream → Turnier** on a 5×3 keypad. Each grid reads left to right, starting at the top. Zurück is the native parent action. Only **Aufdecken** and **Münze** can publish. There are no Deck controls for opening, closing, bulk publication, advancing or crowning.

## Operator map

| Turnier | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- |
| Zurück | Turnier | Stream | Anzeige | Ansicht |
| Vorheriges | Intro | Duell | Nächstes | Replay |
| Erinnern | Auto | Baum | **Aufdecken** | **Münze** |

| Ansicht | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- |
| Zurück | Links | Rechts | Fokus | Finale |
| Runde − | Aktuell | Runde + | Rückblick | *(empty)* |
| Zoom − | Zoom + | Schnell | Normal | Dramatik |

Leave row 2 column 5 of Ansicht empty. To pan, zoom in and drag the board with the mouse in OBS **Interact**. Baum resets zoom. Runde − and Runde + browse the draw. Aktuell selects the first contest in the current round. Previous and next skip byes and stop at either end. In matchup view, **Vorheriges** and **Nächstes** stop on the new title. Use **Intro**, **Duell** or **Replay** to continue. Public bracket views still show published results.

1. Use **Turnier** to take the dedicated scene to Program. Check **Anzeige** is on. Choose a match and pace. **Intro** holds the pairing anonymously. **Duell** shows the matchup with any existing public result, or returns from the final recap to the anonymous introduction. Use **Finale → Rückblick**, return to Turnier, then **Duell** for the final.
2. With the stream live and the round already closed, check the exact pairing on Program. The two **LIVE** keys in the lower right publish immediately. Press **Aufdecken** once. A tie, including 0–0, waits at **Münze werfen**. Press **Münze** separately. Leave the pairing on screen through the result. A new pairing needs its own Intro or Duell.
3. For an existing result, use **Intro → Replay** to replay the stored score and toss, including after an offline bulk reveal. Replay alone also works. A pending tie remains undecided. The champion appears only after the organizer crowns the winner. Use **Anzeige** to hide the window or **Stream** to return.
4. **Auto** switches periodic and ad-break reminders on or off. It leaves the OBS input, manual reminders and round announcements alone. **Erinnern** requests one reminder during open voting even with Auto off. Keep the input visible on Program. A poll, a wheel, an existing notice, an ad or the ten seconds after an ad can suppress it. No missed notice is queued.

When returning to Turnier, wait for the public snapshot before selecting. A hidden round or edition change opens on the first contested title of the current round. The same round keeps its selection and any anonymous hold, including after a bulk reveal. Reselect with **Intro** or **Duell** to authorize a live command.

On Ansicht the marked **Schnell**, **Normal** or **Dramatik** key reflects the overlay selection, including changes in OBS Interact. Reloading the tournament source restores Normal. Auto defaults to on and persists in the reminder browser's local storage when available. Check for an alert before relying on any displayed state.

## Configure once

Use Node 24 and the locked dependencies from the repository root. Keep an export or verified copy of the active Default Profile before editing it. Two profiles can have the same display name. Check the existing Stream and Recording folders and leave the parent buttons alone. Build a test copy away from any served `dist`.

1. In a disposable OBS collection follow the [scene](../scene.md) and [reminder](../voting-reminders.md) setup. Reuse one input per name, keep hidden inputs loaded and avoid refreshing on scene changes. Set the overlay's existing WebSocket and public API settings. For the bridge use authenticated local OBS WebSocket on port 4455. No browser URL switching or open admin tab is needed.
2. Create only the **Ansicht** folder inside Turnier. Keep both native Back actions. Use the following plugin bindings. The scene keys target **Program** even in Studio Mode. OBS Tools resolves the Anzeige source by name like the existing webcam key. Auto uses the bridge. Leave the reminder input enabled after completing its setup.
3. For fresh pairing, in Windows PowerShell from this repository run `node scripts/tournament/stream-deck/pair.mjs`. This creates or reuses `$HOME\.bmb-tournament-deck.local` and writes private settings to `$HOME\.bmb-tournament-buttons.local`. It refuses to overwrite a previous settings export. Skip pairing on an already configured machine. Copy each entry into **API Request** by ID, using POST, the exact loopback URL and request header, empty body and the success indicator on. Protect the export, profile backups and plugin diagnostics as local credentials. Remove the export after setup. Never share them or commit them.
4. For **Auto** and the three pace keys enable response parsing. Match JSON field `state` to `on`. Poll the exported status URL once per second with GET and the same header and parsing rules. Use the matched and unmatched images embedded in the settings or select the corresponding on/off or active/inactive PNGs in the plugin. Leave the custom key image unset on these four keys so the plugin can draw both states. Leave parsing and polling off on all other keys.
   Use the [34 PNGs](icons) with the inventory's **bottom-aligned German Stream Deck titles** on every state. Use white text at size 10, or 9 for Vorheriges, Aufdecken and Rückblick. Preserve the native Back keys. Keep the LIVE badge and yellow border on Aufdecken and Münze. Replay has a purple playback arrow. Assign Elgato scene state 0 to on and 1 to off. For Anzeige, point OBS Tools to stable local copies of `visibility-on.png` and `visibility-off.png` as its visible and invisible images. This setup uses `$HOME\.bmb-tournament-icons`. Restore those files too if migrating the profile.
5. Provide `TOURNAMENT_OBS_PASSWORD` through the organizer process environment. Only for authorized live operation, supply `TOURNAMENT_API_BASE_URL` and `TOURNAMENT_LIVE_TOKEN` from the [backend setup](../README.md). Use a dedicated token distinct from the relay and pairing keys. Leave both live settings absent for presentation-only operation. Keep organizer settings out of Vite, URLs, OBS and the profile.
6. Start `node scripts/tournament/stream-deck/bridge.mjs` in that PowerShell session. It binds only to `127.0.0.1:17412`. Keep the console visible for command outcomes. Stop with Ctrl+C. There is no auto-start or background installation.

| Button | Installed action | Target |
| --- | --- | --- |
| Turnier | Elgato OBS Studio → Scene | Toasty des Jahres |
| Stream | Elgato OBS Studio → Scene | Stream |
| Anzeige | OBS Tools → Source Visibility | Toasty des Jahres → Turnier |
| Ansicht | Create Folder | Native subfolder with Back |
| Auto, Schnell, Normal, Dramatik | API Request 0.2 | One local POST per release and read-only GET while visible |
| Remaining 19 | API Request 0.2 | One local POST per key release |

## Receipts and recovery

The bridge accepts only the button's own header and exact route. The installed file-based plugin can preflight from the opaque origin. The local key is independent of the OBS password and backend credentials. A request never supplies a match ID or backend URL. Only use the bridge on a trusted organizer computer.

Presentation commands and pace queries use the [obs-browser vendor request](https://github.com/obsproject/obs-browser#obs-websocket-vendor) `emit_event` with event name `tournamentControl`. An ordinary browser preview keeps its local keyboard, mouse and replay controls. It never joins the OBS presentation channel. Reminder commands, Auto queries and all receipts still use `BroadcastCustomEvent`. The source drops duplicates and requests older than 1.5 seconds. Its `tournament.receipt` must match the request and source within 1.8 seconds. Green confirms accepted input. For playback it means the sequence started. Only confirmed adjacent SSE updates drive live animations. The HTTP acknowledgement never starts a second show.

Keep exactly one OBS browser input at `/tournament`, named **Turnier**. Reuse that input when referencing it elsewhere. Even a hidden, unresponsive copy makes ownership ambiguous. Load it before bringing **Toasty des Jahres** to Program. The document must receive its own `obsSourceActiveChanged` activation before **Intro** or **Duell** can arm a live command. A page loaded while already on Program may need a fresh activation. At a safe scene change, take the source off Program and back, check the exact pairing and select it again. A green presentation response alone never authorizes publication.

The bridge checks OBS browser input settings, source activity, Program scene and streaming state. It binds the selection to the OBS input UUID, browser origin, receiver connection and hold. On **Aufdecken** or **Münze** it pins year, round, match ID and action immediately, checks ownership again and confirms the same hold and decision after those checks. Conflicting claims, navigation away, lost activity, reconnects or a failed snapshot invalidate the selection. Simultaneous presses are refused. No command is retried automatically.

| Console or key feedback | Recovery |
| --- | --- |
| accepted, published, unchanged | Green. A publisher that lost a race can receive unchanged. Use Replay for a saved outcome. |
| already-published, not-tied | Check the public result. Use Replay or wait for the separate pending coin. |
| ignored, busy, unavailable | Check the view, bounds, pace and active cue. Wait for the current action to finish. |
| offline, no-receipt, select-match | Verify OBS, the single Turnier input, activation, stream and SSE. The bridge reconnects every five seconds. Check the screen and reselect with Intro or Duell. |
| rejected, unknown, missing green tick | A timeout can follow a commit. Check the exact public result before retrying. Rejected, ambiguous and unchanged replies request a silent refresh. The reader also polls every 15 seconds. Duell displays the recovered score and any pending coin without replay. From Rückblick the first Duell returns to the anonymous introduction. Press Duell again to see the result. Retry only the same action on the same still-unpublished target. |
| Alert or stale indicator | Check the bridge process, port, paired header and that the matching OBS input is loaded. Polls fail while disconnected. Wait for a fresh reading before toggling Auto again. For a lost pairing key, pair afresh and replace all 23 headers. |

For rollback restore Auto to the desired setting before stopping the bridge. Revoke the delegated backend token if issued. With Stream Deck fully closed, restore only the original Turnier page and its assets from the backup. Remove the new Ansicht page after checking its folder references. Keep subsequent unrelated profile edits. Restore the complete backup only if no intervening edits need preserving. Stopping or rolling back controls cannot undo a public result.

## Test boundary

Run `npm run test:tournament` for fixture-based navigation, presentation, reminder, authorization and recovery tests. Use only a loopback test backend and synthetic credentials for write checks. With the AFE closed, check a rejected early coin, an individual tie, its saved decision, duplicate presses, an interrupted selection and an off-stream result followed by replay. Only a deliberate reveal and coin should reach the test writer. Physical presses, actual scene transitions, monitoring and viewer-client rehearsal remain separate acceptance work.

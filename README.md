# obs-stream-overlay

## Chat overlay editor

Run `npm run dev` and open `/chat-editor` on the overlay origin configured for
Twitch OAuth. Compose one message, choose and reorder badge versions, and
preview wrapping, scrolling and emotes without connecting to OBS.
Set **Maximum width** for wrapping and **Export scale** for pixel density.
The default is 1×. At 2×, a 480 × 68 card exports at 960 × 136 with the
same layout. The preview shows the expected MOV size.
Choose **Render video**, then **Download MOV** to save a transparent
60 fps ProRes 4444 overlay for Resolve. Local rendering requires FFmpeg,
FFprobe and `npx playwright-core install chromium --only-shell`.
**Save render config** also downloads the prepared message as JSON.

`npm run test:export` exercises the editor through 1× and 2× downloads with mock
Twitch data. `npm run render:chat` reproduces the original fixed example.
See the [chat rendering notes](scripts/chat-render/README.md) for setup,
troubleshooting and Resolve composite checks.

## Webcam aspect ratio

Set `webcam-aspect-ratio` in the webcam URL, for example
`/webcam?webcam-aspect-ratio=17:15`. Any positive width-to-height ratio is
supported using `:` or `/` (such as `17:15` or `17/15`), or a positive decimal
value (such as `1.5`). The default is `16:9`; invalid values also use this default.

For an exact outer size including the border and bottom title bar, use
`/webcam?webcam-size=340x300`. The webcam area fills the remaining space, overriding
the aspect ratio. With the standard 5px borders and 28px title bar, this leaves a
330x262 webcam area. Invalid sizes fall back to aspect-ratio sizing.

## Trackmania DataSender bridge

Run `npm run datasender` alongside the overlay. This standalone Node service connects
to the DataSender v2 TCP server at `127.0.0.1:28765`, starts its service, and subscribes
to exactly `race_data`, `player_cp_info`, and `vehicle_state`. Trackmania, Openplanet,
DataSender and the source dependencies (MLFeed Race Data and VehicleState) must be running.
No additional npm dependencies are required.

The read-only SSE endpoint is `http://127.0.0.1:28766/events`. It replays the latest
state to new clients and sends updates only when selected values change. Non-snapshot
messages are discarded; server errors are logged only in the bridge console.
TCP disconnection clears all values and retries every three seconds. Missing,
unavailable or invalid source data is represented by `null`, including a missing local player.

`state` exposes `raceData` (`cpCount`, `cpsToFinish`, `lapsNb`), `playerCpInfo`
(local player's `cpCount`, `isLocalPlayer`, `playerIsRacing`, `isFinished`),
`vehicleType`, and derived `progress`. Lap is one-based; current CP is the number
of ordinary CPs passed in that lap (zero at its start). Gates per lap use a positive
integer `cpsToFinish / lapsNb`, falling back to `cpCount + 1` as in the prototype.
Finished runs clamp to the final lap and ordinary CP count. Progress is derived from
the latest independently received race/player snapshots, not an atomic game frame.
Consumers can use racing/finished flags to choose what to display.

Components share one EventSource connection; it closes on the last unmount.
`bridgeConnected` describes the browser-to-bridge link, while `state.connected`
describes the bridge-to-DataSender TCP link, not source availability.

Optional process environment variables: `DATASENDER_HOST`, `DATASENDER_PORT`,
`DATASENDER_BRIDGE_PORT`, and `DATASENDER_START_SERVICE=false` to skip service.start.
The Node command reads process environment variables, not Vite `.env` files.
Set `VITE_DATASENDER_URL` in the frontend environment to override the SSE URL.
The bridge binds only to IPv4 loopback and allows cross-origin reads. For an HTTPS
overlay where browser policy blocks local HTTP, proxy `/events` through the local
HTTPS server (disable response buffering) and use that HTTPS URL.

Run `npm run test:datasender` for the projection and simulated TCP/SSE integration tests.

## Starting stream programs and local HTTPS server

SSL certificate setup and startup automation are now maintained in:

- [start-stream-programs-script](https://github.com/bamboechop/start-stream-programs-script)

Use that repository for:

- creating and refreshing local SSL certificates
- building and serving this overlay over local HTTPS
- starting Cider and OBS with the expected launch flags

## OBS Websocket connection in production

As long as the obs-stream-overlay application is running on the same machine as OBS the websocket connection can be established using `ws://127.0.0.1:4455` / `ws://localhost:4455`. It doesn't matter that the application itself is served via `https` as the mixed content policy includes an exception for localhost connections as those are generally seen as non-risky due to the fact that they are only accessible from the local machine.

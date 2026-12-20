# Chat overlay editor and transparent video export

The [BMB-370](https://linear.app/bmbchp/issue/BMB-370) editor and the fixed
offline example use the same [message presentation](../../src/components/chat-editor/PreparedMessage.vue)
and [renderer](movie.mjs).

## Exporting a video

Install the prerequisites under **Reproduce**, run `npm run dev` and open
`http://localhost:5173/chat-editor`. Rendering also works with a local
`npm run preview` after building. A static deployment has no rendering
endpoint. No OBS connection, additional service or Twitch credentials on
the render server are required.

1. Prepare one message as described below. Check any asset warnings.
   The export uses the same fallbacks as the preview. If an included asset
   subsequently fails to load or decode, the job stops with an error.
2. Click **Render video**. The editor reports asset preparation, frame counts
   and verification. A new render always starts at frame zero regardless
   of the preview position. Changing the message or output settings cancels
   a pending render. Only one render runs at a time.
3. Use **Download MOV** within 30 minutes while Vite is running. Each render
   gets a unique filename to avoid stale frames in Resolve. The local server
   removes its temporary file on expiry or normal server shutdown.
4. In Resolve, set **Timeline frame rate** and **Playback frame rate** to
   60 fps. Put the MOV on V2 above the footage. Check **Straight** alpha
   in Clip Attributes and use **Center crop with no resizing** for native
   size. Position and scale with the Inspector.

The 60 fps ProRes 4444 MOV contains only the settled
card. Durations are 1–300 whole seconds. A full scroll takes 15 seconds
including the initial hold. Shorter clips end at the requested time.

### BMB-375 · Choosing a resolution

**Maximum width** includes the avatar and controls wrapping and scrolling.
Short messages shrink to fit. **Export scale** sets the number of video
pixels per CSS pixel along each axis. The preview reports the measured card
and MOV dimensions even when it shrinks to fit the editor.

| Scale | MOV for a 480 × 68 card | Pixels per frame vs. 1× | Resolve Zoom for original size¹ |
| --- | --- | --- | --- |
| 1× (default) | 480 × 68 | 1× | 1.0 |
| 2× | 960 × 136 | 4× | 0.5 |
| 3× | 1440 × 204 | 9× | 0.3333 |
| 4× | 1920 × 272 | 16× | 0.25 |

¹ With **Center crop with no resizing**. Choose 2× for extra detail when
enlarging or downsampling. Higher scales take longer and need more temporary
and download space. The 16-second example used 55 MiB at 1× and 134 MiB at
2×. Actual sizes depend on content. The renderer caps each frame at
8,294,400 pixels and streams the PNGs directly into FFmpeg.

Chromium paints the same rounded CSS bounds at the selected device density.
The FFmpeg filter converts color without resizing. No padding is required
for odd widths. The editor uses the largest badge variant (normally 72 × 72)
and the largest supported emote scale (up to 112 × 112 at `3.0`) even at 1×.
The [Helix template](https://dev.twitch.tv/docs/api/reference/chat) selects
animated emotes when available. Export fails if one decodes to a still.
Toasty avatars use the original 2048 × 2048 PNG or APNG. Animated frames
retain their source resolution. Smaller source files limit image detail
even when text and CSS edges remain sharp.

### Local render limits

The [local Vite middleware](plugin.mjs) accepts same-origin JSON from loopback
clients. The [asset loader](assets.mjs) limits downloads to the configured
Toasterei avatar and Twitch badge and emote CDN paths, without redirects.
Each distinct image is fetched once before capture. The limits are 256 KiB
of JSON, 16 MiB per file, 64 MiB total, 2,000 frames per image and 256 million
decoded pixels across all tracks. If a render exceeds these limits, reduce
the number or resolution of the assets. The browser test uses local image
files and intercepted Twitch responses. Check the real broadcaster catalog
and avatar service separately when changing environments.

### Editor download and Resolve validation

`npm run test:export` opens the editor with mocked Helix and avatar responses.
It selects two badges, types `LUL`, `bamboe1Derp`, repeated Raid and Clap GIFs
and enough text to scroll. It checks a failed image request and retry,
downloads two independently rendered 1× files and compares all decoded RGBA
frames. A third download checks 2× rendering. The test checks GIF motion,
looping, the first APNG transition and the start of scrolling at both scales.
One file per scale stays in `artifacts/chat-render/` for review.

For BMB-375, Resolve Studio 20.0.1.6 imported the 480 × 68 and 960 × 136
downloads as 960-frame, 60 fps ProRes 4444 clips with Straight alpha.
On a 60 fps timeline over the Trackmania still, the native 2× text and
borders were sharper than 1× at Zoom 2.0. The 2× clip at Zoom 0.5 restored
the original size. Comparing ten native 2× Resolve stills to a straight-alpha
blend of decoded BT.709 RGB over the background gave a mean absolute error
of 0.27 per 8-bit channel. Short 3× (1443 × 204) and 4× (7680 × 272) samples
also imported with Straight alpha and composited at reciprocal zoom.

On Windows with Resolve Studio 20.0.1.6 the 480 × 68 download imported as
Apple ProRes 4444, Straight alpha, 960 frames at 60 fps for 16 seconds.
The test timeline played at 60 fps with the Trackmania still on V1 and two
successive copies on V2, one at native size and one repositioned at 150%.
For the first copy, 22 Resolve stills spanning animation boundaries and the
scroll were compared with the decoded MOV blended over a background-only
still. Mean absolute error across the overlay was 0.30 per 8-bit RGB channel.
The highest frame mean was 0.32. The original 2× proof also matched its
previous decoded RGBA hash across all 1,260 frames.

## BMB-373 · Editing and previewing a message

Run `npm run dev` and open `/chat-editor` directly. Use the existing Twitch
client ID, registered `/twitch/callback` on this origin, broadcaster ID and
name, and Toasterei base URL from the overlay environment. Sign in to Twitch
if prompted. The editor runs without OBS or FFmpeg.

1. Replace the broadcaster login and example message. The preview waits for
   the latest username lookup, selected images and Geist Mono. Asset warnings
   show which fallbacks are in use. Twitch requests share the overlay cache,
   so a failed API response can persist for up to a minute before retrying.
2. Filter badges by source and search across versions. Click a badge to
   toggle it and use the arrows to change the order in the header.
3. Set the maximum width in CSS pixels, including the avatar overhang.
   The default 673 px allows 600 px of text. Short cards shrink to fit.
   The preview scales down on smaller screens without changing the wrap.
4. The default 20 seconds covers the full scroll cycle. The first five seconds
   hold, the next ten scroll and the final five hold. The slider seeks the
   text only. APNG and GIF playback uses the browser clock. The transparency
   grid, gameplay still and custom background color only affect the preview.
5. **Save render config** downloads `chat-<login>.json` with the prepared
   `message`, `emoteAssets`, `warnings`, `maxWidth`, `exportScale`, `durationSeconds` and
   `fps` (60). This includes public asset URLs and no Twitch credentials.
   This is optional. **Render video** uses the current editor configuration.

## BMB-372 · Preparing a message

[The composition service](../../src/services/chat-composition.service.ts) provides
the data for the editor and exporter. In the app, it uses the existing
`twitchRequest` authentication and request cache. The broadcaster configured in
`VITE_TWITCH_BROADCASTER_ID` supplies the channel catalog regardless of who
wrote the message.

```ts
const user = await resolveChatUser(login);
const catalog = await loadChatCatalog();
const options = searchBadges(catalog, query);
if (user) {
  const prepared = await prepareChatMessage(user, catalog, text, orderedBadgeKeys);
}
```

- Resolve the login when it changes. An empty or unknown login returns
  `undefined`. A failed user request rejects. Missing chat color uses the
  overlay's `#007896`. The avatar uses the versioned toasty PNG, then the
  default image, then `null` if neither loads.
- Keep the catalog while editing. Search matches words across source, set ID,
  version ID, title and description. Each result includes an `imageUrl` for
  previews. Pass the selected `key` values in display order. A key such as
  `channel:subscriber:1` is distinct from `global:subscriber:1`. Repeated
  keys appear once. No user badges are inferred.
- Match exact, case-sensitive, whitespace-separated emote codes. Channel
  codes win name collisions. Unicode code point offsets feed the same
  `tmi-utils` parser as live chat. For example, `LUL` matches in
  `😂 haha wie lustig LUL`, while `LULZ` and `/LUL` stay literal.
- Each preparation returns a JSON-safe snapshot. Supply `message` and `emoteAssets` to the
  existing components as in [Fixture.vue](Fixture.vue). Remount for each
  snapshot because these components parse and measure on mount. The exporter
  can use `message.avatarUrl`, the selected `message.availableBadges` and
  `emoteAssets` without Twitch credentials. Keep original image bytes for
  animation decoding. A PNG extension alone cannot distinguish APNG.
- Surface `warnings` when sources or assets fail. Working sources remain
  usable, missing badges are omitted and failed emotes stay literal.
  Successful image checks are reused for the lifetime of the catalog.
  Failures retry on the next preparation.

The browser tests and render command use intercepted Helix and avatar
responses, a dummy token in an isolated browser context and local image
files. They exercise the real Vue components and request path offline.
In a separate live editor check, both authenticated Twitch emote requests
returned HTTP 200 after the cache expired and `LUL` appeared in the preview.
The automated MOV tests use local assets.

## Reproduce

Use the Node and npm versions in `package.json` and put recent `ffmpeg` and
`ffprobe` binaries on PATH. The renderer needs Chromium with WebCodecs
ImageDecoder, PNG decoding and FFmpeg's `prores_ks` with alpha.
From the repository root, run

```sh
npm ci
npx playwright-core install chromium --only-shell
npm run test:chat
npm run test:export
npm run render:chat
```

The install needs network access or a populated cache. Rendering runs locally.
`npm run render:chat` renders the original BMB-371 proof to a new
`artifacts/chat-render/chat-<timestamp>.mov` at 2× density.
Allow several hundred MB of free space. Generated media is ignored by Git.

### If VLC shows a black screen

Use the ProRes MOV for Resolve. On this Windows machine, VLC 3.0.21 started its
ProRes decoder but produced no frames from that MOV, even with hardware
decoding disabled. FFmpeg decoded all 1260 frames without errors and Resolve
composited them successfully. Changing the dimensions or moving the MOV
metadata to the front did not fix VLC playback.

For a VLC playback copy that retains alpha, substitute your MOV filename below.

```sh
ffmpeg -n -i artifacts/chat-render/chat.mov -vf "scale=in_color_matrix=bt709,format=rgba" -fps_mode passthrough -c:v png -movflags +faststart artifacts/chat-render/chat-rgba.mov
```

This stores PNG frames in a second MOV. The decoded 8-bit RGBA bytes matched
the ProRes input converted to the same pixel format across all 1260 frames.
Timing remained 60 fps for 21 seconds. VLC's scene filter produced 21 visible
snapshots at one-second intervals in headless playback. Only the original
ProRes file was tested as an overlay in Resolve.

## What the repository already provides

- [Chat.vue](../../src/components/bottom-bar/Chat.vue) manages multiple messages,
  offsets, notifications and expiry. [Fixture.vue](Fixture.vue) uses its slot
  structure with the actual `ChatMessage`, `MessageHeader` and `MessageContent`
  components. This keeps the original Geist Mono font, stroke, two translucent
  background layers, border and avatar overhang. Entrance and fade transitions
  are disabled to start on the settled card.
- The avatar loader requests version metadata and preloads a PNG. The parser
  expects Twitch character ranges and constructs CDN URLs with `tmi-utils`.
  The fixture derives ranges from typed text and the intercepted emote catalog.
  Vite builds only the fixture with the existing config. Requests
  outside the local asset map are blocked. No credentials or live data are needed.
- [MessageContent.vue](../../src/components/bottom-bar/message-parts/MessageContent.vue)
  measures overflow after mounting and when emotes load. Its 38 px viewport shows two lines.
  The distance includes 19 px beyond the overflow. The fixture loads Geist Mono
  before mounting and waits for image decoding and layout. The union of the
  card and the 64 px avatar is measured once, including its left overhang.

## Reconstructing a frame

1. [Chromium ImageDecoder](capture.mjs) decodes one pass of each animation
   to composited PNG blobs, including disposal and blending. Repeated emotes
   share their decoded frames. Static images retain their original bytes.
2. [timing.mjs](timing.mjs) compares output frame index / 60 with each source's
   presentation timestamps and durations in integer time-base units. Each
   interval includes its start and excludes its end. Each track uses the
   decoder's microsecond durations and repeat count. Finite animations hold
   their final frame. No delay is rounded to a fixed number of output frames.
3. Seek the paused CSS animation with the Web Animations API at `frame * 1000 / 60`
   milliseconds. The existing keyframes supply the holds, travel and reset.
   On this Chromium build the composited transform sometimes changed text
   sharpness after an idle seek. Disabling `will-change` alone rounded the
   movement to whole pixels. The fixture paints at an integral device pixel and
   uses a two-row SVG filter for the fractional displacement computed from the
   actual transform. This preserves the approximately 0.2 px steps here.
4. Await image decode and capture the same transparent rectangle. Pipe PNGs
   directly to FFmpeg, reusing identical images during holds. Verify the
   ProRes profile, dimensions, rate, count and first-frame alpha before
   publishing the download. Wall time only affects how long the job takes.

## Test evidence

| Track | Fixture | Expected timing at 60 fps, counting from zero |
| --- | --- | --- |
| Avatar | `public/toastys/raid-bot.png`, 8 APNG frames | Starts at 0, 300, 315, 405, 450, 660, 675 and 825. Restarts at 840 (14 s). |
| Emote | `public/emotes/bamboe1Raid.gif`, 18 frames | 17 × 60 ms then 500 ms. First change at 4, final hold at 62–91, restart at 92. Five loops in 456 frames. |
| Text | Original 20 s linear CSS animation | Holds through 300, moves until 900, holds until the reset at 1200. |

The Node tests cover the source schedules, reverse seeks and invalid timing.
The render checks repeated opening and moving frames after a four-second pause,
compares a sequential capture to a random seek, and checks the GIF restart and
subpixel motion. It probes the encoded stream and compares every first-frame
alpha sample against the source PNG with a tolerance of two 8-bit levels.

### Local result and Resolve check

Tested on Windows with Node 24.16.0, Playwright Core 1.64.1, Chromium headless
shell 156.0.8078.4, FFmpeg build `2026-04-09-git-d3d0b7a5ee` and **DaVinci
Resolve Studio 20.0.1.6**. The MOV was 1346 × 136, 1260 frames, 21 seconds,
about 221 MB. FFprobe reported ProRes 4444, 60/1 and decoded `yuva444p12le`.
The first decoded alpha plane contained 168 distinct 8-bit values including
0 and 255. The flat panel is about 79% opaque from the two CSS layers.

Additional checks performed on this export, separate from the npm commands:

1. Compare decoded frame hashes in fixed crops. The avatar changed at all the
   listed boundaries and repeated from frame 840. All 18 GIF frames appeared
   in the first loop. Restarts at 92, 183 and 274 confirmed that fractional
   frame delays did not accumulate error. A text-only crop (`680:70:144:64`
   in FFmpeg crop syntax) had one hash per hold and 601 distinct hashes from
   frame 300 through 900 inclusive. Frame 1200 matched frame 0 in that crop.
2. In a separate local Resolve project, set a 1920 × 1080 timeline to **60 fps**
   before importing media. Place `public/modern/game-backgrounds/trackmania.jpg`
   on V1 past the end of the test. Put `chat.mov` on V2 from frame 0 through
   1259. Resolve detected **Straight** alpha and all 1260 frames. Use
   **Center crop with no resizing** to check the native size. The centered card
   starts at (287, 472). Check both the bright sky and the car through the
   panel, transparent avatar margins, emote cutouts and text edges.
3. Export PNG stills at frames 0, 3, 4, 35, 61, 62, 91, 92, 299–302, 314,
   315, 450, 600, 824, 825, 839, 840, 900, 1199, 1200 and 1259, plus frame
   1320 for the unobstructed background. Compare the card region with decoded
   BT.709 RGB × alpha + background × (1 − alpha). Across the 24 samples the
   mean absolute error was 0.34 and the maximum was 1.61 per 8-bit channel.
   The Resolve H.264 preview also contained 1260 frames at 60 fps. Only the
   MOV carries alpha.

### Limits and recommendation

- **Use unique output names for revisions.** After overwriting a MOV at the
  same path, Resolve initially showed two stale stills even after reopening
  the project. Replacing the source clip in the media pool fixed both.
- This proves one local configuration with a game backdrop still. Other
  Resolve editions, operating systems, color-management settings and browser
  builds remain untested. ProRes is lossy. Pin the browser and FFmpeg builds
  for repeatable comparisons. The fixture uses software rasterization.
- At 60 fps a shorter source frame may fall entirely between samples.
  Timing follows Chromium's decoded intervals, including browser defaults
  for very short GIF delays. Invalid or noncontiguous intervals stop export.

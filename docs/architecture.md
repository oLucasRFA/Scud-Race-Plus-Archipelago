# Architecture

## Repository and pinned game source

The project has two independently versioned parts:

- \`apworld/scudrace\` is the Archipelago world. It defines the options,
  randomized item pool, locations, access rules and completion goals.
- \`client\` is the desktop and Android integration. It observes the game,
  reports eligible race checks, enforces unlocked-content rules and supplies
  the local interface and presentation features.

The client fetches its game files from the fork in
[game-source.json](../client/game-source.json). The manifest pins an exact
commit of [oLucasRFA/scudrace-plus-web](https://github.com/oLucasRFA/scudrace-plus-web),
rather than tracking a moving branch. The pinned source supplies the Model 3
web port and mobile touch layout. Third-party code and license obligations are
listed in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).

## Runtime components

The portable Windows application is an Electron shell. Its main process serves
the game and integration from the local HTTP origin
\`127.0.0.1:47811\`, handles the desktop window and applies the narrowly scoped
WebHID permission policy. The Android package is a native WebView shell that
uses AndroidX WebViewAssetLoader and a stable HTTPS application origin.

| Component | Responsibility |
|---|---|
| \`main.js\` | Desktop server, game asset serving, Electron window, local routes and WebHID permissions. |
| \`android-startup-patch.js\` and \`scripts/build-android.js\` | Prepare the pinned game and integration assets for the native Android WebView. |
| \`engine-patch.js\` and \`ap-inject.js\` | Validate the pinned worker hooks and expose the game's shared WebAssembly memory to the page integration. |
| \`ap-mem.js\` | Read the arcade RAM region and validate the selected memory map. |
| \`ap-game.js\` | Interpret race state, apply inventory locks, evaluate checks and goals, and handle DeathLink and race rewards. |
| \`ap-client.js\` | Maintain the Archipelago WebSocket session, protocol packets, location checks, hints and DataStorage. |
| \`ap-ui.js\` | Render the F9 panel, connection, inventory, chat, YAML and notification interfaces. |
| \`hud.js\`, \`hud-layout.js\` and \`engagement.js\` | Render the configurable race HUD and grouped check progress. |
| \`garage.js\`, \`paint-utils.js\` and \`card-paint.js\` | Customize GT body paint, finishes, wheels and numbers in the preview, 3D models, race rendering and selection cards. |
| \`team-garage.js\` | Opt-in sharing and importing of per-car paint designs through Archipelago DataStorage. |
| \`themes.js\` and \`theme-utils.js\` | Apply built-in SEGA-inspired palettes or a user-defined palette to the Archipelago panel. |
| \`stats-renderer.js\`, \`stats-tools.js\`, \`timing.js\` and \`results.js\` | Display race history, statistics, personal records, team time trials, timing and post-race results. |
| \`benchmark.js\` and \`diagnostics.js\` | Measure local race rendering performance and collect explicitly exported diagnostics. |
| \`obs.js\` | Publish a restricted, short-lived local race snapshot for the optional OBS browser source. |
| \`motion.js\` | Read DSU/Cemuhook motion input for supported desktop controllers. |
| \`race-profiles.js\` | Apply Android race-resolution budgets and optional haptic feedback. |
| \`preset-manager.js\` and \`settings-backup.js\` | Save YAML presets and validate local preference backups. |

## Shared memory and automatic race checks

The game worker exposes its WebAssembly memory and arcade RAM pointer through
the pinned startup hook. The page retains that shared memory and reads the
relevant values while the game is running. The pointer is checked again after
engine startup because it may not be ready in the first worker message.

The bundled memory map identifies the menu phase, course and vehicle cursors,
transmission, active-race state, final finish result, current lap and live
position. The reader supplies these values to \`ap-game.js\`; the player does
not need to run a manual scan to report races. See the
[RAM reference](memory-mapping.md) for offsets, field meanings and limits.

In Single Player, the integration applies menu input guards while the game is
choosing locked courses, cars or transmissions. It steers the selection toward
an available choice and prevents confirmation of locked content. Linked arcade
sessions bypass these single-player guards and automatic race checks.

## GT paint rendering and persistence

The GT paint studio is a client-side cosmetic feature. It supports the four
selectable GT cars and does not add Archipelago items, unlocks or locations.
The studio stores primary and secondary body colors, finish, rim color and
race number locally for each car.

The garage integration identifies the relevant body sections in the game's
CPU vertex stream and marks only the supported paint materials. The paint
shader preserves the game's lighting and reflections while leaving protected
materials, including glass, trim, lamps, logos and decals, unchanged. A
separate card mask applies the selected colors to the four 2D selection
thumbnails while retaining the original shading and selection effects.

Each car has five local preset slots. A validated paint code can be copied,
pasted or imported without sharing account, ROM or seed data. Sharing is
separate and opt-in: **Items → Team garage** publishes one code per car and
player slot under a seed-and-team-scoped DataStorage key. Another member of
the same team can retrieve and apply that design locally. Team garage sharing
does not overwrite another player's paint settings.

## Flow of a location check

1. The reader detects the start of a race and records the course variant, car
   and transmission.
2. During the race, completed-lap, overtake and finish-count milestones are
   evaluated. At the finish, the saved finishing position authorizes placement
   checks; transient rank changes during cooldown do not.
3. The client maps earned location names to IDs from the Archipelago
   DataPackage and sends \`LocationChecks\`.
4. Outgoing check IDs remain queued within the seed and slot until the server
   acknowledges them in a \`RoomUpdate\` or a subsequent \`Connected\` packet.
5. Goal completion is reported with \`StatusUpdate\`.

## Connection reliability and shared progress

Public server endpoints prefer secure WebSockets (\`wss://\`). Local and LAN
endpoints can use ordinary WebSockets (\`ws://\`), and explicit endpoint
overrides remain available. Unexpected socket closes trigger reconnection
whether they occur before or after authentication. Retry delay uses
exponential backoff, starting at two seconds and capped at thirty seconds.
A deliberate disconnect cancels the retry loop.

Race history and cumulative progress are scoped to the Archipelago seed, team
and player slot and stored with DataStorage. Each installation writes its own
history key, so two clients do not replace one another's complete history.
Records carry unique IDs and are merged by ID. Cumulative laps, overtakes and
race finishes use separate monotonic counters per installation; merging each
device counter avoids losing concurrent progress from two computers. A
migration baseline preserves totals from earlier client versions.

Coin purchases are also stored under installation-specific keys and merged
by player/location identity. Team garage designs use their own seed-and-team
key and remain opt-in. Ordinary paint, HUD, theme and controller preferences
remain local unless included in a settings backup or explicitly shared by
their feature.

## Local tools and Android behavior

The race benchmark measures up to thirty seconds of active Single Player
rendering. It excludes menus, pauses and background time. Its summary includes
FPS, simulation rate, frame-time percentiles, CPU submission time, render
dimensions and target/draw-buffer memory. The report remains local until the
player explicitly exports its JSON diagnostics.

On Windows, the optional OBS source is disabled by default and publishes only
a short-lived snapshot containing the current course, car and transmission,
race position, laps, passes, checked-location count and goal progress. It is
served from the local loopback origin; it does not publish chat, seed names,
passwords, ROM data or a player list. See the
[OBS guide](streaming.md).

The Android package reuses the pinned game's touch controls and phone
DeviceOrientation tilt steering. Its toolbar includes an **AP** shortcut and
a fullscreen control where the WebView supports the Fullscreen API. The
integration adds adaptive race resolution, device-local race profiles,
thermal-aware scaling and optional haptic feedback for passes, laps and
finishes. Android custom memory maps are stored on the app's own origin
because the desktop writable \`/ap-user\` route is not available there.

## Validation boundaries

The automated client suite uses fixtures and controlled renderer stubs. It
checks the pinned integration hooks, race logic, UI behavior, themes, HUD,
paint rendering and desktop startup. The Android bundle has a separate
\`npm run test:android\` validation. Automated checks do not replace an
in-game smoke test with the player's own legal ROM, a physical controller
when testing motion input, an Android device for WebView and sensor behavior,
or a live Archipelago room for multiplayer synchronization.

# Architecture

## Runtime components

The portable Windows application is an Electron shell around the pinned
Scud Race Plus web port. The main process serves the game and integration from
\`127.0.0.1:47811\`. The local origin is required for cross-origin isolation,
\`SharedArrayBuffer\` and the game's WebAssembly workers. The ROM is selected
by the player and stored locally by the web port; it is not part of this
repository or the distributed application.

The page-side integration is split into these responsibilities:

| Component | Responsibility |
|---|---|
| \`ap-inject.js\` and \`engine-patch.js\` | Observe the game worker's startup messages and expose the shared memory needed by the integration. |
| \`ap-mem.js\` | Read the arcade RAM region and apply the input/menu guards used for locked content. |
| \`ap-game.js\` | Interpret race state, enforce inventory locks, evaluate checks and goals, and control DeathLink effects. |
| \`ap-client.js\` | Maintain the Archipelago WebSocket session, protocol packets, checks, hints and shared DataStorage. |
| \`ap-ui.js\` | Render the F9 panel, tabs, chat, connection controls and notifications. |
| \`hud.js\` | Render the optional in-race HUD and its local widget, layout and color settings. |
| \`stats-renderer.js\` and \`stats-tools.js\` | Present session history, aggregate statistics, exports and multiworld comparisons. |
| \`engagement.js\` | Group completed and remaining Archipelago locations into collapsible check categories. |
| \`themes.js\` | Apply the selected local theme to the Archipelago panel. |
| \`preset-manager.js\` | Save, import, export and apply local YAML presets. |
| \`settings-backup.js\` | Validate and import/export supported local client preferences. |

The Electron main process also owns the local HTTP server, WebHID permission
handling and the desktop window. The game engine and worker are not modified
at runtime beyond the small, pinned integration hooks.

## Shared memory and automatic race checks

The engine worker announces its WebAssembly memory and arcade RAM pointer in
its startup message. The page retains that shared memory and reads live values
while the game is running. The RAM pointer is probed again after engine
startup because it may not be ready in the initial message.

The bundled memory map identifies the menu phase, course and vehicle cursors,
transmission, active-race state, final finish result, current lap and live
position. The game reader supplies this information to \`ap-game.js\`; the
integration does not require the player to trigger a manual scan. See the
[RAM reference](memory-mapping.md) for offsets, field meanings and limits.

In single-player, the integration applies menu input guards while the game is
choosing locked courses, cars or transmissions. It steers the selection toward
an available choice and prevents confirmation of locked content. Linked arcade
sessions bypass these single-player guards and automatic race checks.

## Flow of a location check

1. The reader detects the start of a race and records the course variant, car
   and transmission.
2. During the race, completed lap, overtake and finish-count milestones are
   evaluated. At the finish, the saved finishing position authorizes placement
   checks; transient rank changes during cooldown do not.
3. The client maps earned location names to the IDs from the Archipelago
   DataPackage and sends \`LocationChecks\`.
4. Outgoing check IDs remain queued within the seed and slot until the server
   acknowledges them in a \`RoomUpdate\` or a subsequent \`Connected\` packet.
5. Goal completion is reported with \`StatusUpdate\`.

## Connection reliability

Public server endpoints prefer secure WebSockets (\`wss://\`). Local and LAN
endpoints can use ordinary WebSockets (\`ws://\`), and explicit endpoint
overrides remain available. Unexpected socket closes trigger reconnection
whether they occur before or after authentication. Retry delay uses exponential
backoff, starting at two seconds and capped at thirty seconds. A deliberate
disconnect cancels the retry loop.

## Cross-device progress

Race history and cumulative progress are scoped to the Archipelago seed, team
and player slot and stored with DataStorage. Each installation writes its own
history key, so two clients do not replace one another's complete history.
Records carry unique IDs and are merged by ID; each installation retains a
bounded history of recent races.

Cumulative laps, overtakes and race finishes use separate monotonic counters
for each installation. On retrieval, the client merges each device counter by
taking its maximum observed value and then aggregates the device totals. This
avoids last-writer-wins loss when two computers race at the same time. A
migration baseline preserves totals from earlier client versions.

Coin purchases are also stored under installation-specific keys and merged by
player/location identity. Shared progress is refreshed periodically while
connected. The client tracks whether a progress event originated locally or
arrived from another installation before showing a synchronization notice.

## Scud Coin hints

The client selects an eligible missing progression location, accounting for
the active goal, then sends the Archipelago \`CreateHints\` command with
priority status. The server creates the official hint record, distributes the
standard Hint packet to the relevant slots and saves it for the multiworld
tracker.

Because the server's Hint packet is delivered to the receiving and finding
slots rather than every player, the client mirrors the server-rendered wording
into ordinary room chat for the rest of the room. The local echo is suppressed
when the same announcement returns from the server, avoiding duplicate lines.
The purchase record is synchronized independently per installation.

## Interface and local preferences

The F9 panel is resizable. Its dimensions are stored locally. The in-race HUD
supports a configurable set of widgets, drag-and-drop ordering, optional
elements, primary/accent colors, position, size, opacity and notification
preferences. Its next-check widget calculates the closest unfinished lap,
overtake and race-finish milestones, draws progress bars and fades removed
entries from view.

HUD settings, interface theme, controller preferences, paint colors, YAML
presets and the compatible game memory map can be included in a settings
backup. Credentials, queued checks, race progress and synchronized history
are excluded. These preferences remain local unless separately synchronized
by the feature that owns the data.

# Architecture

```
┌──────────────────────────── ScudRaceAP.exe (Electron) ─────────────────────────────┐
│                                                                                      │
│  main.js (Node)                                                                      │
│   └─ HTTP server 127.0.0.1:47811  (COOP/COEP => SharedArrayBuffer + WebGPU OK)       │
│        /            -> client/game/  (oLucasRFA/scudrace-plus-web, pinned fork commit)                 │
│        /index.html  -> + <script src="/ap/ap-inject.js"> injected into <head>        │
│        /ap/*        -> client/src/overlay/                                           │
│        /ap-user/*   -> %APPDATA%/ScudRaceAP/addresses.json                           │
│                                                                                      │
│  BrowserWindow (Chromium) — page main thread                                         │
│   ├─ ap-inject.js   Worker hook: observes engine-worker.js messages                  │
│   │                 ready{memory, ram, control, input} · start{env} · link racing    │
│   ├─ ap-data.js     item/location names (mirror of data.py)                          │
│   ├─ ap-mem.js      reads/writes the engine's SharedArrayBuffer directly:            │
│   │                 arcade RAM region, scanner, guards, ctl diagnostics              │
│   ├─ ap-client.js   Archipelago protocol (WebSocket) ────────────────┐               │
│   ├─ ap-game.js     rules, Reverse lock, locks, race detection, goals │               │
│   ├─ stats-renderer.js statistics view rendering                      │               │
│   ├─ ap-ui.js       F9 panel + notifications                          │               │
│   ├─ hud.js         in-race HUD + alert preferences                     │               │
│   ├─ stats-tools.js history export + multiworld championship             │               │
│   ├─ engagement.js  daily challenges + local achievements               │               │
│   ├─ themes.js      local Archipelago panel themes                      │               │
│   ├─ preset-manager.js custom YAML presets                              │               │
│   ├─ diagnostics.js memory-map report                                   │               │
│   └─ settings-backup.js local settings import/export                    │               │
│                                                                       │               │
│  engine-worker.js + pthreads (the game, untouched) ── shared memory ──┤               │
└───────────────────────────────────────────────────────────────────────┼───────────────┘
                                                                        │ wss://
                                                               Archipelago server
```

## Why a local HTTP server instead of `file://`?

The game needs *cross-origin isolation* (SharedArrayBuffer) and runs in
workers/WebAssembly. That does not work over `file://`. The port is fixed
because the ROM is stored in the IndexedDB of the `http://127.0.0.1:47811`
origin.

## Why the page, not a hook inside the engine worker?

`engine-worker.js` says it in its header: once `main()` runs, the worker never
returns to its event loop, so it can no longer receive messages. Up to v0.4 the
client injected a hook into that worker and talked to it by messages — that
could only work before the engine started. Since v0.5 the client keeps the
`WebAssembly.Memory` the engine announces in its `ready` message and reads it
from the page: the memory is a SharedArrayBuffer, so the page sees the live
values while the engine runs.

## How the locks work

- **Reverse** is an engine option of the whole session (`DAYTO_REVERSE`). The
  client disables it in the game's own menus while it is locked and, as a last
  resort, rewrites the option in the `start` message before the engine boots.
- In single-player with the bundled map, `ap-game.js` filters steering
  and accelerator input after the host samples the controller. During phase
  17 a locked choice suppresses confirmation and triggers steering pulses
  toward an available choice. Only the game changes its menu state.
- The overlay draws badges over the locked cards in the centered 496 × 384
  game area. Inventory updates refresh the badges and allowed choices.
  Disconnecting releases the controls and hides both overlays.
- Linked play skips the single-player input filter and race checks.
- As a safety net, a race started with locked content never sends checks.

## Flow of a check (memory mode)

1. `inRace` goes up → the client records the course (+ session direction),
   car and transmission at the start.
2. During play the client sends cumulative milestones. At the finish it reads `finishPosition` for every placement check.
3. It builds location names (`Medium: Finish the Race`, `Medium: Top 3`…),
   converts them to IDs through the DataPackage and sends `LocationChecks`.
4. If the goal is reached, it sends `StatusUpdate` (CLIENT_GOAL = 30).

## Shared data

Race records are stored under a per-installation history key inside the
seed/team/slot DataStorage record. Each installation keeps a bounded history,
so concurrent computers do not overwrite the same array. Cumulative milestones
use per-installation monotonic counters. A merge takes the maximum value for
each installation and sums the counters, while a migration baseline preserves
totals written by earlier client versions.

The client keeps outgoing location checks in a seed-and-slot-scoped queue until
the server confirms them in `RoomUpdate` or the next `Connected` packet.
The in-race HUD and Stats tools subscribe to client events; they do not read
memory independently.

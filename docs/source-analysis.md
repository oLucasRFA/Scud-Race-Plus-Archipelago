# Source analysis: mobile-touch-layout fork

Game source: [oLucasRFA/scudrace-plus-web](https://github.com/oLucasRFA/scudrace-plus-web/tree/feat/mobile-touch-layout), pinned to commit `8c0e87b9e846fc14cb1e6c2f6568bdc50120c925` by `client/game-source.json`.

This document separates facts visible in the source from runtime values that
still require captures from the running game. The Archipelago client must be
revalidated whenever this pin changes.

## Engine and Archipelago hook compatibility

| Finding | Evidence | Status |
|---|---|---|
| The engine worker stops processing incoming messages after `main()` starts; live memory must be read from the page through shared memory. | `engine-worker.js` header and `M.callMain([])` | Confirmed |
| The worker's `ready` message exposes shared `WebAssembly.Memory` plus `control`, `input`, `audio`, `ram` and optional `ffb` pointers. | `engine-worker.js` | Confirmed |
| The worker still has the `present(packet, field) {` insertion point used by `client/src/engine-patch.js`. | `engine-worker.js` | Confirmed by source inspection; CI's patch test must still run |
| The worker still receives session options through `{t:'start', env}`. | `engine-worker.js` and `engine-host.js` | Confirmed |
| Mobile touch UI and touch steering are part of the fork's page/module loading path. | `index.html`, `main.js`, `d1/touch-layout.js`, `d1/touch.js` | Present in pinned source |
| Sony DS4-compatible tilt decoding includes Bluetooth report ID 17, product IDs `0x05c4` and `0x09cc`, and a guarded 546-byte padded report path. | `d1/controller-tilt.js` | Present in pinned source; physical controller behaviour still requires testing |

The 546-byte Bluetooth path is accepted only when the bytes after the standard
77-byte report are zero. This matches the padded report shape observed during
the Prism Dazz troubleshooting, but it does not by itself prove that every
controller firmware emits valid sensor data or calibration reports.

The Electron main process now configures the WebHID permission check, restricts
device access to the local application origin and supported Sony product IDs,
and handles `select-hid-device` with a native controller picker. This closes
the permission/selection gap between browser WebHID and the packaged desktop
client. Runtime testing is still required to confirm that the controller emits
usable motion reports after selection.

## Memory access

The AP client captures the shared `WebAssembly.Memory` and the arcade RAM
pointer from the worker. The RAM pointer is re-read after engine startup by the
`engine-patch.js` probe, because it may be zero in the initial `ready` event.

The AP memory reader treats the arcade RAM as an 8 MiB region relative to that
pointer. Its current typed reader supports big-endian and little-endian values.
The existing project has confirmed guest byte order by finding game text in
RAM, including `FREE PLAY` and `COURSE`; candidate fields still need to be
mapped and tested against visible game behaviour.

## Session options and linked-race data

| Finding | Evidence | Status |
|---|---|---|
| Reverse is a session option (`DAYTO_REVERSE`) and is rewritten before the worker starts when the Reverse item is locked. | `main.js`, `engine-host.js`, `ap-game.js` | Confirmed |
| Secret vehicles are controlled by `DAYTO_SECRET_CARS`. | `main.js` | Confirmed |
| The control block exposes engine field counter at word 8 and linked-game phase at word 20. | `engine-host.js`, `ap-mem.js` | Confirmed for the documented linked-play layout; single-player semantics remain unverified |
| Linked-play car records contain phase, lap/finish flags, race timer, position, progress and racing state. | `race-order.js` | Source-defined; usefulness for single-player checks is unverified |

## Fields still requiring runtime mapping

The authoritative checklist and Guided finder workflow are in
[`docs/memory-mapping.md`](memory-mapping.md). The currently exported
`addresses.json` deliberately leaves these fields null:

- `courseCursor`
- `carCursor`
- `carVariant`
- `transmissionCursor`
- `inRace`
- `finishedFlag`
- `finishPosition`

Do not infer or hardcode offsets from linked-play records as substitutes for
single-player RAM captures. Each candidate must be verified by changing the
corresponding in-game state and, for cursor locks, testing whether writing the
candidate actually moves the visible selection.

## Automatic Archipelago flow

Once the fields are mapped, the existing client is designed to:

1. Capture course, direction, car and transmission when a race starts.
2. Detect a legitimate finish and read the final position.
3. Submit the matching course / podium / victory locations through
   `LocationChecks`.
4. Send `StatusUpdate(CLIENT_GOAL)` when the configured goal is satisfied.

Until the finish and position fields are verified, automatic submission must
remain disabled or guarded. Manual reporting remains the safe fallback.

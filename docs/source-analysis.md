# What the game's source tells us (scudrace-plus-web v0.11.3)

Findings from reading the web game's JavaScript (`engine-host.js`,
`engine-worker.js`, `main.js`, `room.js`, `race-order.js`, `input.js`,
`nvram.js`). File names refer to the upstream repository. "Confirmed" means
written in the code; "unverified" means it still has to be checked with the
game running.

## Engine and memory

| Finding | Where | Status |
|---|---|---|
| The engine worker never returns to its event loop after `main()`: no message reaches it any more | `engine-worker.js` header | Confirmed |
| The worker's `ready` message carries the shared `WebAssembly.Memory` and pointers: `control`, `input`, `audio`, `ram` (`_dayto_web_ram_ptr`), `ffb` | `engine-worker.js` (`post({t:'ready', …})`) | Confirmed |
| `ramPtr` is stored by the host but not used by any page code | `engine-host.js` `load()` | Confirmed |
| RAM size / byte order inside it | not exported | **Unverified** (client assumes 8 MiB; scan both endiannesses) |
| `window.__scud = { host, renderer, controls, room, audio }` (debugging aid) | `main.js` `startEngine()` | Confirmed |

## Session options

| Finding | Where | Status |
|---|---|---|
| Reverse is an engine option for the whole session: `DAYTO_REVERSE` ("Course direction"); Super Beginner stays forward; changing it restarts the page | `main.js` `raceEnv`, `index.html` | Confirmed |
| Secret cars are an engine option: `DAYTO_SECRET_CARS` = 1 makes them selectable **on every course** (arcade: Off) | `main.js`, `index.html` | Confirmed |
| Options travel in the `{t:'start', env}` message to the worker | `engine-host.js` `start()` | Confirmed |

## Control block (`engine-host.js` `CTL`, 32-bit words)

| Word | Meaning | Status |
|---|---|---|
| 8 | engine field counter | Confirmed |
| 20 | link game phase: bit 24 valid, byte 0 = game phase (link block byte 4; 137–145 results), byte 1 = racing (block byte 211), byte 2 = block byte 19 (0 = attract) | Confirmed for **linked** play; single play **unverified** (shown in the Memory tab) |

## Linked-play car record (1024 bytes, `race-order.js`)

Offsets the host uses to rank cars (big-endian): 4 game phase · 10 bit 0x20 =
finished the last lap · 14 field counter · 19 in game · 50 race time left ·
108/112 position x/z (float) · 162 track progress (segments, cumulative) ·
167 lap count · 211 = 1 while racing.

The comments call it the "D2 link block" (inherited from the Daytona USA 2
port). The game uses it for Scud's standings, which suggests it is valid, but it
is **unverified** here — and it only exists in linked play.

## Input record (`input.js`)

u32 buttons (COIN1 0x1, TEST 0x4, SERVICE 0x8, START1 0x10, VIEW1 0x10000 << i,
GEAR1 0x100000 << (gear − 1)), u8 steering (0x80 centre), u8 accelerator,
u8 brake. Written every field by `controls.write()`. A possible future lock:
mask START1 while a locked item is highlighted.

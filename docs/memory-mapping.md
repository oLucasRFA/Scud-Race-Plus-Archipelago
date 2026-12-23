# Memory mapping guide

The client ships one bundled single-player RAM map for the game
revision pinned in `client/game-source.json`. The memory reader uses this map
internally to enforce inventory locks and report race checks automatically.
Players do not need to edit RAM addresses for ordinary play.

A compatible user-provided `addresses.json` takes precedence over the bundled
map. Maps from an older format or another game revision are ignored without
changing the saved file. The user map is stored in the application's local
data folder; the Settings backup can include it. To return to the bundled map,
close the client and move the local `addresses.json` to a backup location.

## Bundled map (version 3)

| RAM offset | Meaning |
|---|---|
| `0x104004` | Phase. 17 enables selection guards, 19 is the rolling start, 21 is racing, 22 and 23 keep the race active while the finish settles. Time up goes to 26/27. |
| `0x180337` | Menu stage in phase 17. Stages 0–2 show courses, 3–4 show cars and 5–7 show transmissions. Hide badges at stage 8. |
| `0x1804DB`, `0x1804DC` | Course cursor and target. The displayed value at `0x10FAA4` alone cannot change the loaded course. |
| `0x1804DA`, `0x104F47` | Vehicle selector and vehicle ID. The selector holds 255 before initialization. |
| `0x1804DF`, `0x104F46` | Transmission transition flag and choice. The flag changes before the car screen disappears. Zero selects Automatic and one selects Manual in the choice byte. |
| `0x104012` | Remaining race fields (16-bit big-endian). Incoming DeathLink writes zero only in phase 21. The game decrements to 0xFFFF and enters phases 26 and 27. |
| `0x1812D4` | Live player rank, 0 to 39. It can change during the cooldown. |
| `0x10525C` | Rank saved at the line, 0 to 39. Time up also saves a rank, so only a finish phase can authorize a result. |
| `0x181298` | Completed laps. Zero during lap 1, increments on the line including the final crossing. |

The phase fields share one read per poll. Each `activeValues` array lists
the raw values that count as true. Legacy flag fields without the array
retain their nonzero semantics. The previous variant byte changed repeatedly
during a race. The bundled map now uses the car cursor directly.

The rank byte was checked against all 40 car records (stride `0x300`).
Use `npm run test:game` in `client/` to replay selected values through the
memory reader and the Archipelago packet builder without a ROM or server.
Revalidate these offsets when updating the game. Linked play and the full
set of secret vehicle choices need separate verification.

Addresses are stored **relative to the arcade RAM** the engine reports
(`{"base": "ram", "offset": …}`), so they survive restarts even if the engine
allocates its memory differently. See `source-analysis.md` for what is known.

## Fields

| Field                | Meaning                                                        | Required for |
|----------------------|----------------------------------------------------------------|--------------|
| `courseCursor`       | index of the highlighted course on the selection screen        | course locks, auto |
| `carCursor`          | index of the highlighted car                                   | car locks, auto |
| `carVariant`         | hidden vehicle flag (Start held), if it exists                 | hidden vehicles |
| `transmissionCursor` | highlighted transmission (Automatic/Manual)                    | transmission lock, auto (if transmissions are randomized or goal = `final_boss`) |
| `inRace`             | ≠ 0 during the race                                            | auto |
| `finishedFlag`       | ≠ 0 when crossing the line on the final lap (not on "time up") | auto |
| `finishPosition`     | final position (adjust `positionBase` if 0 = 1st)              | auto |
| `currentPosition`    | live HUD position (1st–40th), fallback for overtake counting   | overtake checks |
| `overtakeCounter`    | native cumulative overtake counter, if exposed by the game   | exact overtake checks |
| `currentLap`         | lap number displayed by the HUD                               | lap checks |

Plus `courseValues` (cursor value → course), `carValues` (value → car),
`transmissionValues` (value → `Automatic`/`Manual`), `positionValues` (raw HUD
value → `1st`…`40th`), `overtakeValues` (raw counter → `Overtakes N`) and
`lapValues` (raw HUD value → `Lap N`). Reverse needs no field: it
is the session's "Course direction" option, which the client reads itself.

## What each field unlocks in Archipelago

| Memory data | Archipelago behaviour |
|---|---|
| `courseCursor` + `courseValues` | Identifies the selected course, enables course locks, and records the course for automatic race checks. |
| `carCursor` + `carValues` | Identifies the selected car, enables car locks, and records the car for optional car checks. |
| `carVariant` | Optional. Use only if a hidden vehicle shares a cursor value with a GT car; the lookup key becomes `cursor:variant`. |
| `transmissionCursor` + `transmissionValues` | Identifies Automatic/Manual. Required for transmission locks when transmission randomization is enabled, and for the Final Boss goal. |
| `inRace` | Detects the transition from the selection menus into an active race. |
| `finishedFlag` | Detects crossing the final-lap finish line. It must not be triggered by time-up or by an ordinary lap. |
| `finishPosition` + `positionBase` | Converts the game's final position value into Archipelago's 1-based position. |

The automatic race capability requires `courseCursor`, `carCursor`,
`inRace`, `finishedFlag` and `finishPosition`. Optional `overtakeCounter` (preferred)
or `currentPosition` enables overtake milestones; `currentLap` enables lap
milestones. It also requires `transmissionCursor` when transmission randomization is enabled or the goal is
`final_boss`. Course and car locks can work independently as soon as their
cursor and value map are complete.

## Check timing

The client polls every 100 ms. Positive rank changes and completed laps
advance the cumulative totals. The first reading after joining a race
establishes a baseline. Only the saved final position can award a placement.
The player interface has no scanner. Validate changes to the bundled map
using `client/tools/test-race-map.js` and fresh single-player captures.


## What this map controls

The RAM map is consumed by the desktop integration. It supports course, car
and transmission selection locks, automatic race-phase detection, finish
placement checks, lap and overtake milestones, and the active-race timer write
used by incoming DeathLink. It does not change the APWorld's item or location
IDs.

The map is tied to the revision recorded in \`client/game-source.json\`.
When the pinned game source changes, revalidate all offsets against fresh
single-player captures before changing the bundled map. Keep \`addresses.json\`
compatible with the documented map format and version. The automated test
suite replays selected values through the reader and the Archipelago packet
builder; a real-game smoke test is still needed to validate changed offsets.

## Arcade race clock

On the pinned single-player build, the big-endian 32-bit word at
`0x10400C` advances once per race tick and freezes at the finish.
The saved lap durations start at `0x105284` with a four-byte stride.
Accept only phases 22 or 23 with one to six completed laps at `0x181298`
and a positive total equal to the sum of all splits. A time-out or
inconsistent snapshot never creates a time record. A four-lap test on
Beginner (Day) returned 5267, 6171, 6342 and 5934 ticks for a total of 23714.

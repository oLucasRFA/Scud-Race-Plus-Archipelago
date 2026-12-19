# Memory mapping guide

The client ships a single-player map for the game revision pinned in
`client/game-source.json`. Saved maps from an older format or another game
revision are ignored without changing the saved file. A compatible user map
takes precedence. Check **F9 → Memory**
before testing. To use the bundled map again, close the client and move the
user's `addresses.json` to a backup location.

## Bundled map (version 3)

| RAM offset | Meaning |
|---|---|
| `0x104004` | Phase. 17 enables selection guards, 19 is the rolling start, 21 is racing, 22 and 23 keep the race active while the finish settles. Time up goes to 26/27. |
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

## Overtake and lap checks

Open **F9 → Connection** during play. The game footer identifies the web
game. The panel identifies the desktop client and RAM map. It shows the
detected race, passes and completed laps, or a specific reason checks are
blocked. “Absent from slot” means the server supplied no matching locations.
Check the APWorld and the settings used when generating that seed.
The client polls every 100 ms and sends milestones during the race.
Time up preserves the earned milestones and skips the finish report.

The APWorld can add two independent sets of race-progress checks. Both options
are enabled by default and can be disabled in the YAML slot settings:

- **Overtake Checks**: 1 through 7 cars passed during a single race.
- **Lap Checks**: 1 through 5 completed laps during a single race.

The client prefers a mapped native overtake counter, if the game exposes one.
Use the Guided finder target **Native overtake counter** and capture known
totals (0, 1, 2, etc.), repeating at least one total. The finder stores the
raw-value-to-label mapping in `overtakeValues`.

If there is no native counter, map **Live race position**. The fallback counts
each upward change in HUD rank. A lost place does not subtract from the count,
so going from 8th to 7th, being passed back to 8th, and passing that CPU again
counts two gains. A jump of two places adds two. This is a rank-based estimate,
not proof of the exact number of physical passes: other CPU position changes
can affect rank, and changes faster than the 100 ms polling interval may be
missed. Prefer the native counter for exact pass totals if it is available.

For laps, map **Lap counter** to the number displayed by the HUD, not the
number of laps remaining. The highest observed lap number minus one gives the
completed count, including when connecting during a race.
Progress is reset when a new race starts. Each milestone is sent only once per
Archipelago slot, when reached during a race.

## Which checks are generated

For each enabled course variant, the APWorld creates three base checks:

- `<variant>: Finish the Race` for any valid finishing position.
- `<variant>: Top 3` for positions 1 through 3.
- `<variant>: 1st Place` for position 1.

Depending on the YAML options, it can also create one check per car, one per
course × car combination, and one per transmission. Transmission checks are
only active when transmission randomization is enabled.

The client caches the selected course, car and transmission while the game is
still in its menus because those cursor values may reset while the race loads.
When `inRace` becomes active, it validates that selection against the items
unlocked in the current Archipelago slot. A locked or unmapped race is rejected.

When `finishedFlag` changes from false to true, the client waits for a stable
`finishPosition` reading before reporting the race. It submits only locations
that exist in the current slot and have not already been checked. Once the
configured goal is satisfied, the client sends `StatusUpdate(CLIENT_GOAL)`.

This means the memory map is not just a list of offsets: each candidate must
represent the correct live game state. A false positive can submit the wrong
race result, so verify every field against the on-screen selection or result
screen before exporting the map.

## Capture persistence and automatic analysis

The Guided finder keeps an independent capture session for each field. Captures
are saved to the desktop app's IndexedDB database after every successful
capture, using compression when the Chromium build supports it. Switching
between Course, Car, Transmission, or race-state fields, closing the panel, or
restarting the client does not clear those sessions. They are separated by the
pinned `gameRef`, so captures from a different game build are not silently
mixed.

The finder restores the saved snapshots when a field is selected and reruns
the candidate analysis. **Clear** (formerly Restart) deletes only the selected
field's saved session. Undo removes the last capture and persists that change.
The finder keeps at most 12 captures per field to bound memory use. If browser
storage cannot save a capture, that capture is rolled back and an error is
shown rather than pretending it was saved.

This is automatic address discovery, not zero-interaction discovery: the
player still has to put the game in a known state and label that state
correctly (for example, highlight Medium and select "Medium" before Capture).
The finder handles snapshotting, idle-change filtering, candidate comparison,
ranking, persistence, and restoration. Candidate addresses still require
live validation before they are used for game locks or race checks.

## Fastest way: the Guided finder (Memory tab)

The **Guided finder** replaces the manual Snapshot/changed/unchanged routine.
You put the game in a known state, say which one it is and press **Capture**;
after a few captures only the RAM bytes that behave like the field are left.

1. Pick what to find (course / car / transmission / in race / finished / finish position / live race position / native overtake counter / lap counter).
2. In the game, put the cursor on an option. In the panel, pick **the same
   option** in the second box and press **Capture**. Keep the game still for
   about one second (it compares two snapshots to drop bytes that move by
   themselves).
3. Move to another option and capture it too. Needs at least 3 different
   options for course and car, 2 for transmission and for the flags.
   **Capture one option a second time** (e.g. A, B, C, then A again): it
   removes timers and counters that would otherwise look like a cursor.
4. The table lists the matching bytes. **Live** shows each one's current value
   and the option it corresponds to: move the in-game cursor and the right
   candidate follows it.
   **Test** writes a value for another captured option into that byte and
   looks at it a few frames later:
   - *"game overwrites it"*: the game recomputes this byte from the real
     cursor, so it is only a copy. Locks written there would not hold. Skip it.
   - *"stays when written"*: it may be the real one. Look at the screen: if the
     highlight moves, this is the byte to use. (Several bytes can stay without
     changing the screen; the one that moves the screen wins.)
5. **Use** maps the field, fills the value map (e.g. courseValues) and saves
   `addresses.json`.

`Car variant` is only needed if the secret vehicles reuse the cursor values of the
GT cars; mapping it disables the car lock (the cursor alone no longer identifies
the car), so skip it otherwise.

For `inRace` and `finishedFlag` the finder requires 0 in the first state and a
non-zero constant in the second: capture "Not racing" on a menu and "Racing"
with the car moving, 2 or 3 times each at different moments. For
`finishPosition`, capture the results screen after finishing in at least two
different positions (include 1st so the position base is set).

The finder's algorithm is tested without the game: `npm run test:finder`.

## Step by step by hand (F9 panel → Memory tab)

1. Load your ROM and start a **Single Player** session. The **Engine** box must
   show "RAM at 0x…" — if not, the engine memory was not captured; stop and report.
2. Leave **Region = Arcade RAM** and start with **Type = u8**.
3. **Course cursor**: highlight the 1st course, take a **Snapshot**; move to the
   2nd and click **changed**; go back to the 1st and click **changed**; stay
   still and click **unchanged** a few times. When only a few candidates are
   left, test with **= value** (e.g. 0, 1, 2…). Under "Assign to", choose
   `courseCursor` → **ok**.
4. Highlight each course and click **Map** next to "Course =", picking its name.
5. Repeat for `carCursor` (and **Map** every car, including the hidden ones on
   Super Beginner while holding Start). If the hidden vehicles reuse the GT cars'
   values, find a separate flag the same way and assign it to `carVariant`.
6. `transmissionCursor`: on the transmission choice, Snapshot → switch AT/MT →
   **changed** → switch back → **changed**; assign it and **Map** both values.
7. `inRace`: Snapshot in the menu → start a race → **changed** → back to the
   menu → **changed**…
8. `finishPosition`: during the race, filter with **= your current position**
   as you overtake / get overtaken.
9. `finishedFlag`: Snapshot before the final lap → cross the line → **changed**.
   Check once that it does NOT change on "time up".
10. Click **Save** (writes `%APPDATA%/ScudRaceAP/addresses.json`) and
    **Export** to submit a Pull Request with the file.

### Tips

- The Model 3 CPU is a PowerPC (big-endian). Checked: the recompilation keeps
  RAM in guest byte order (the game's own text such as "FREE PLAY" at 0x80814 and
  "COURSE" at 0x8188b reads in plain order), so offsets are the arcade addresses
  and 16/32-bit values use the `*be` types. A byte is NOT at its address XOR 3.
- Use **start/end (hex)** to narrow the scan.
- To confirm a candidate, write to it from the developer tools
  (menu Archipelago → Developer tools → Console):
  `ScudAP.mem.write('ram', 0x123456, 'u8', 2)` — if the cursor moves on screen,
  it is the real one.
- The **Engine** box also shows the control block's "link phase" word. If it
  reports *valid* in single play, tell us: it could replace `inRace` mapping.
- When you update the game `ref` in `game-source.json`, validate the mapping
  again — offsets may change between builds.

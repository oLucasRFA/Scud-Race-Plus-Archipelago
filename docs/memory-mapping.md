# Memory mapping guide

The client already connects to Archipelago, receives items, shows
notifications, locks Reverse and sends checks through **manual mode**. For
course/car/transmission locking and automatic race detection, a few values in
the arcade RAM must be mapped. This is done **once per game version** (the
commit pinned in `client/game-source.json`) and shared through
`client/src/overlay/addresses.json`.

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

Plus `courseValues` (cursor value → course), `carValues` (value → car) and
`transmissionValues` (value → `Automatic`/`Manual`). Reverse needs no field: it
is the session's "Course direction" option, which the client reads itself.

## Step by step (F9 panel → Memory tab)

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

- The Model 3 CPU is a PowerPC (big-endian). Depending on how the recompilation
  stores RAM, a byte may sit at its address XOR 3, and 16/32-bit values may read
  as big- or little-endian. If `u8` finds nothing, try the other types.
- Use **start/end (hex)** to narrow the scan.
- To confirm a candidate, write to it from the developer tools
  (menu Archipelago → Developer tools → Console):
  `ScudAP.mem.write('ram', 0x123456, 'u8', 2)` — if the cursor moves on screen,
  it is the real one.
- The **Engine** box also shows the control block's "link phase" word. If it
  reports *valid* in single play, tell us: it could replace `inRace` mapping.
- When you update the game `ref` in `game-source.json`, validate the mapping
  again — offsets may change between builds.

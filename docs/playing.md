# Scud Race Plus × Archipelago player guide

[Setup](../README.md#start-playing) · [Items](#items) · [Checks](#checks) · [Goals](#goals) · [YAML](#yaml-reference) · [DeathLink](#deathlink) · [RAM checks](#automatic-race-reporting)

## Your first race

Connect through **F9 → Connection** before starting Single Player. Your seed
starts you with one random course, one random GT car and, by default, Automatic.
The **Items** tab shows what you own. A badge covers each locked menu card.
The client steers past locked choices and blocks confirmation until the choice
is available. A new item takes effect as soon as the client receives it.

A **check** is a location in your world. Completing it sends the item placed
there to its owner, who can be playing a different game. You can earn several
checks in a single race. Each pays out once per seed and slot. The overlay
shows sent and received items. Check **Chat** for messages and **Connection**
for your goal and next milestones.

## Items

The names below cover the entire network item catalog. Each prefix applies
to every name in its row. Your settings determine which items exist.

| Item or prefix | Names and effects |
|---|---|
| `Course: ` | Beginner (Day), Beginner (Night), Medium, Expert, Super Beginner. Opens the corresponding course. |
| `Reverse Courses` | Enables Reverse on every reversible course you own, including future unlocks. |
| `Reverse: ` | Beginner (Day), Beginner (Night), Medium, Expert. Each opens the matching reverse direction once you own its base course. |
| `Car: ` | Porsche 911 GT2, Ferrari F40, Dodge Viper GTS-R, McLaren F1 GTR. Each GT car works on every course. |
| `Hidden Vehicle: ` | Cat, Tank, AM2 Bus, Rocket Car. Super Beginner only. Enable secret cars and hold Start during selection. |
| `Transmission: ` | Automatic, Manual. Each unlocks its corresponding gearbox. |
| `Trophy Piece` | Counts toward Trophy Hunt. Multiple pieces can be placed across worlds. |
| `Podium` | Goal-only progression item. Awarded when the configured Top N location is checked; one per distinct variant in the `podium` goal. |
| `Paint Scheme: ` | Eight optional cosmetic GT paint unlocks. They are shuffled only when `paint_unlocks: true`; each item unlocks one named palette color in GT paint studio. |
| `Scud Coin` | Pays for a progression hint. |
| `Pit Crew Cheer`, `Checkered Flag Sticker` | Cosmetic filler with no gameplay effect. |

The generator uses an internal `Victory` event for completion logic. It is
never sent as an inventory item. Choose the course direction before starting
the game session. Restart the session to switch directions. Super Beginner
always runs forward.

### Scud Coins

Open **F9 → Items → Use coins for a hint**. The default cost is two coins.
With five coins you can buy two hints and keep one coin. The generator records
where your progression items were placed. The client selects a missing item
at a location it has not already revealed and names the location and player.
Goal requirements such as Manual for Final Boss get priority.

Hints and spending are saved locally for this seed and slot. Uncheck the
chat-sharing option before purchase to keep your hint private. Scud Coins
are independent of Archipelago server hint points. When no eligible target
remains, the client leaves your coins untouched.

## Checks

A variant is one course in one direction. The five forward names are the course
names above. The other four names append ` Reverse`, as in `Expert Reverse`.
Below, replace `<variant>`, `<car>` and `<N>` with the enabled names or numbers.

| Location name | Requirement |
|---|---|
| `<variant>: Finish the Race` | Cross the finish line in any position. |
| `<variant>: Top 20`, `Top 15`, `Top 10`, `Top 5`, `Top 4`, `Top 3`, `Top 2` | Finish at or above the indicated placing. Each threshold is a separate check on that variant. |
| `<variant>: 1st Place` | Win that race. |
| `Finish a Race with <car>` | Finish with this vehicle on any eligible course in per-car mode. |
| `<variant>: Finish with <car>` | Finish with that vehicle on that specific variant in per-course-and-car mode. |
| `Finish a Race with Automatic Transmission`, `Finish a Race with Manual Transmission` | Finish with the indicated gearbox. |
| `Finish 1 Race`, `Finish <N> Races` | Finish 1, 3, 5, 7, 10, then every 5 races through 100 by default. Repeat courses and any finishing position count. |
| `Overtake <N> Cars` | Accumulate 20, 40, 60, …, 1,000 passes by default. |
| `Complete <N> Laps` | Accumulate 5, 10, 15, …, 500 completed laps by default. |

**Only the finish order counts.** Reaching fifth and finishing eighth earns
Finish, Top 20, Top 15 and Top 10. A win earns all seven course checks that
are still open. Time Up grants no finish, position, vehicle or gearbox check.

Laps and overtakes unlock during eligible races. You keep those totals after
a timeout. The client estimates passes from positive changes in rank. Losing
places never subtracts progress, and passing the same rival again counts.
Rapid exchanges between samples can be missed. Partial totals stay on this
computer per seed, team and slot. On another computer the client can recover
the highest checked milestones from the server.

With all defaults there are 63 course checks, eight vehicle checks, two
transmission checks, 50 overtake checks, 100 lap checks and 23 finish
milestones, **246 in total**. Each valid finish adds one even if the course
checks were already sent. A timeout, including DeathLink, adds none.
Existing seeds retain their original location lists. Generate with 1.1.0
or later to include finish milestones.

## Goals

Choose one value for `goal`. The client reports completion to Archipelago when
you meet its condition. Repeat wins on one variant count once.

| Goal | How to finish |
|---|---|
| `win_all_courses` | Win every enabled forward course. Reverse wins do not replace forward wins. |
| `win_count` | Win the requested number of distinct variants. Both directions count separately. |
| `trophy_hunt` | Receive the required percentage of Trophy Pieces. Ten pieces at 70% require seven. The generator lowers the total to fit available filler slots. |
| `grand_slam` | Win every enabled variant, including all enabled reverse races. |
| `podium` | Finish within the configured Top N (1st through 5th) on the requested number of distinct course variants. Each variant counts once. |
| `final_boss` | Win the required number of other variants, then win Expert Reverse with Manual. Use forward Expert if Reverse is off. An early victory must be repeated after qualifying. |
| `check_percentage` | Complete the specified fraction of your own enabled checks. At 70% of 246 you need 173. |

For `podium`, `podium_required` is the number of distinct variants that must
meet the configured finishing-position threshold. `podium_position` sets that
threshold: `1` means Top 1, `2` means Top 2, through `5` for Top 5. Each
variant counts once, regardless of repeat results. The matching position
location must be checked by the client.

Percentages round up. Win, podium and prerequisite counts are capped at the
number of eligible variants. Final Boss still requires driving Manual when
both transmissions are freely available.

## YAML presets

The F9 → YAML tab includes starter presets for common goals and difficulty
styles: **Balanced**, **Casual**, **Challenge**, **Podium Top 5**,
**Trophy Hunt**, **Grand Slam**, **Final Boss** and **Check Percentage**.
Selecting a preset fills the form, but every generated setting remains
editable before downloading the YAML. Choose **Custom** to retain the current
form values.

## YAML reference

For a new player file open **F9 → YAML** before connecting. Enter a player
name, choose a goal and select **Save player YAML**. Changing the goal hides
irrelevant goal parameters and omits them from the exported file. This
does not edit an existing YAML or change an active multiworld.

The Archipelago Launcher also generates a static template showing all
options. If you already have custom common settings, keep them and copy
the desired game-specific fields into your file. These are all
game-specific fields with their defaults. Keep the Launcher's player name,
game selection and common Archipelago options. Generate a new seed after
changing progression settings.

```yaml
Scud Race Plus:
  goal: win_all_courses
  wins_required: 4                  # 1–9, win_count
  trophy_pieces_total: 10           # 1–50, trophy_hunt
  trophy_pieces_percentage: 70      # 1–100, trophy_hunt
  podium_required: 5                # 1–9 distinct variants meeting the position threshold
  podium_position: 3                # 1–5 (Top N) that counts for the Podium goal
  
  # F9 → YAML also includes selectable presets: Balanced, Casual, Challenge,
  # Podium Top 5, Trophy Hunt, Grand Slam, Final Boss and Check Percentage.
  final_boss_wins_required: 3       # 0–8 other wins
  check_percentage_required: 70    # 10–100, check_percentage
  reverse_mode: single_item         # "off", single_item, per_course
  include_super_beginner: true
  super_beginner_can_start: false
  hidden_vehicles: true
  car_checks: per_car               # "off", per_car, per_course_and_car
  randomize_transmission: true
  starting_transmission: automatic  # automatic, manual, random
  transmission_checks: true
  finish_race_checks: true
  finish_race_limit: 100            # 1–100 finishes
  finish_race_interval: 5           # 1–90, spacing after 10
  overtake_checks: true
  overtake_interval: 1              # 1–50 blocks of 20 passes
  overtake_limit: 1000              # 20–1000 passes
  lap_checks: true
  lap_interval: 1                   # 1–100 blocks of 5 laps
  lap_limit: 500                    # 5–500 laps
  scud_coin_percentage: 40          # 0–100 chance per filler slot
  coins_per_hint: 2                 # 1–5
  paint_unlocks: false               # shuffle GT paint schemes as useful cosmetic items
  death_link: false
```

- **Courses.** Removing Super Beginner removes hidden items and checks too.
  Allowing it as a start adds it to the random draw. Turning off hidden
  vehicles removes their item locks and checks. Reverse can be excluded,
  unlocked together or unlocked separately for each course.
- **Equipment.** Choose no vehicle checks, one per vehicle, or one per legal
  vehicle and variant combination. With transmission randomization disabled,
  both gearboxes are available and the starting gearbox and transmission
  checks are ignored. Disabling only transmission checks keeps the item locks.
- **Finishes.** The first milestones are 1, 3, 5, 7 and 10. Only thresholds
  at or below the limit appear. An interval of 8 and a limit of 27 give
  1, 3, 5, 7, 10, 18 and 26. The client stores partial totals with the
  same seed, team and slot rules as laps.
- **Laps and overtakes.** Each toggle enables one series. Multiply the interval by
  its block size, then take all multiples up to the limit. For example,
  `overtake_interval: 2` and `overtake_limit: 100` produce 40 and 80.
  `lap_interval: 3` and `lap_limit: 45` produce 15, 30 and 45. An interval
  above the limit gives no checks in that series.
- **Coins.** The percentage applies independently to each remaining filler
  slot. Setting it to zero removes coin drops.
- **Paint unlocks.** `paint_unlocks: true` adds up to eight useful cosmetic items
  to the item pool. The option is off by default and does not change existing
  seeds. If a very small seed has too few filler slots, the generator reduces
  the number of paint items before reporting a progression-pool error.
- **Saved presets.** Save custom YAML settings in the YAML tab, then load,
  delete, export or import them as JSON. Presets are local to this computer;
  they never change a generated or active seed.

## DeathLink

Enable `death_link: true` or change **F9 → Connection → DeathLink** while
connected. The checkbox saves a local override for this seed, team and slot.
A local Time Up sends one death to other linked players. An incoming death
sets the active single-player race timer to zero and lets the game handle
Time Up. The overlay shows the source and the log records the cause.

Incoming deaths during menus, rolling starts or after the finish have no
effect on your next race. A received death never triggers a return death.
Leaving a race and finishing outside the podium do not send deaths.

## Automatic race reporting

The desktop client reads the pinned game's shared arcade RAM about ten times
per second. It recognizes the race phase, checks your course, vehicle and
transmission against your inventory, and tracks lap and position changes.
At the finish it waits for the saved result to settle. This avoids counting
cooldown position changes. The client maps each earned name to the server's
location ID and sends `LocationChecks`. Archipelago distributes the items.

Use single-player mode for this integration. Linked arcade sessions are
excluded. Reports are automatic. If a result is missing, check your connection,
the race status and the messages in **Chat**.
See the [RAM reference](memory-mapping.md) for offsets and the
[build guide](building.md) for local tests.

## Race HUD and statistics

Open **F9 → Stats → Race overlay and alerts** and enable **Show race HUD**.
The compact in-game panel displays the current course, mapped position and lap,
race-local overtakes, goal progress and upcoming milestones. It can be hidden
without disconnecting. Sound cues and quiet-mode preferences are local to the
computer.

The Stats tab includes synchronized race totals, recent results, win rate,
best and average finishing position, and client-observed session durations.
Duration is measured with the desktop client's wall clock. It is not the
arcade's official race or lap timer. CSV and JSON export the available race
history for analysis outside the client.

**Multiworld standings** compare Scud Race slots in the same Archipelago team.
Race records and cumulative milestone totals are synchronized through
Archipelago DataStorage. Per-installation cumulative counters are merged so
progress made on two computers can be added without overwriting either side.
Each installation keeps its most recent 200 race records, and the Stats view
shows up to 500 combined records.

**Championship** uses the point values entered in the Stats tab, in order from
P1 onward. Start, finish or reset a championship while connected. Its active
state, starting time and point schedule are shared with the other Scud Race
slots in the same seed and team. Standings are calculated from race records
after the shared start time.

The **Connection** tab also includes an exportable memory diagnostic report.
It includes the map version, mapped offsets, feature availability and current
connection context. It does not include the server password.

**Daily challenges** rotate at 00:00 UTC and are selected deterministically by
date, so players see the same three objectives on that date. Progress is
calculated from the race records available to the client. **Local achievements**
are separate from Archipelago checks and items. Once unlocked, they are saved
on this computer for the current seed and slot.

**Interface theme** offers Scud Race blue and orange, Night Circuit, Retro
Arcade and High Contrast palettes. The choice applies only to the Archipelago
panel and can be included in Settings backup.

**Settings backup** in the Stats tab exports or restores local interface
preferences, DSU configuration, GT paint colors, custom YAML presets and the
current memory map. Credentials, pending checks, race progress and synchronized
history are excluded. The memory map can only be restored when it targets the
same game revision and map version.

## Chat and commands

Press **F9 → Chat** and type a message. Press Enter or click Send. Use
`!help` for the server command list, `!hint` for server hints and `!players`
for players. The local `/help` command works offline. Chat also shows received
items, race results and connection problems.

## Motion steering

Open **Settings → Control → Steering & feedback → Motion steering**.
Controller menu navigation pauses in Control, Keyboard and Experimental
while you bind buttons or test input. Use the mouse or keyboard to leave.

1. Start a [DSU / Cemuhook](https://v1993.github.io/cemuhook-protocol/) server on
   this PC that supports your controller and publishes motion on UDP port
   26760. The client listens only on 127.0.0.1. A standard gamepad driver
   alone may expose buttons and sticks without exposing motion sensors.
2. Select the matching DSU pad (1–4). Auto blends accelerometer tilt and
   gyro roll. Choose accelerometer alone or gyro pitch, yaw or roll for
   different sensor orientations. Use Invert if necessary.
3. Hold the controller steady and press **Center**. Check the live meter.
   Lower the full-lock angle for sharper steering. Raise the deadzone for
   shaky hands. Recenter gyro-only steering if it drifts.
4. A deliberate stick movement overrides tilt. If packets stop for 400 ms
   steering returns to the stick. Set DSU to Off to use the original
   Sony WebHID option again. Wheel input takes priority over gamepad input.

## GT paint studio

Start Single Player and highlight a GT car on the selection screen. The
client reads its body geometry from your own game. Open **Settings →
Experimental → GT paint studio** and choose that vehicle. If the preview
asks for a car, highlight it in the current session first. Locked vehicles
may need to be unlocked before you can load them.

Drag the model to rotate it, or enable automatic rotation. Choose a color
or enter six hexadecimal digits such as `#2366E8`. Changes are saved on this
PC per GT model. **Factory paint** removes the override. The preview uses
the game's body geometry with simplified wheels, lighting and materials.
In-game paint affects matching rendered panels, so reflections, decals and
some other instances of the same model can look different. Hidden vehicles,
selection card images and other players' clients are unchanged.

By default the paint colors are local cosmetic settings. If the generated
player YAML enables `paint_unlocks`, the Archipelago inventory controls the
palette: each `Paint Scheme` item unlocks one swatch. The custom color and HEX
inputs become available after you receive at least one paint scheme. Factory
paint remains available. The setting is off by default and is independent of
all racing progression goals.

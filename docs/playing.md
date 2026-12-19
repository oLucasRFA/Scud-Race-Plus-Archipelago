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
shows sent and received items. Check **Log** for messages and **Connection**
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
| `<variant>: Top 20`, `Top 15`, `Top 10`, `Top 5`, `Top 3` | Finish at or above the indicated placing. Each threshold is a separate check on that variant. |
| `<variant>: 1st Place` | Win that race. |
| `Finish a Race with <car>` | Finish with this vehicle on any eligible course in per-car mode. |
| `<variant>: Finish with <car>` | Finish with that vehicle on that specific variant in per-course-and-car mode. |
| `Finish a Race with Automatic Transmission`, `Finish a Race with Manual Transmission` | Finish with the indicated gearbox. |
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
transmission checks, 50 overtake checks and 100 lap checks, **223 in total**.
Older seeds retain their original location lists and single-race thresholds.

## Goals

Choose one value for `goal`. The client reports completion to Archipelago when
you meet its condition. Repeat wins on one variant count once.

| Goal | How to finish |
|---|---|
| `win_all_courses` | Win every enabled forward course. Reverse wins do not replace forward wins. |
| `win_count` | Win the requested number of distinct variants. Both directions count separately. |
| `trophy_hunt` | Receive the required percentage of Trophy Pieces. Ten pieces at 70% require seven. The generator lowers the total to fit available filler slots. |
| `grand_slam` | Win every enabled variant, including all enabled reverse races. |
| `podium` | Finish third or better on the requested number of distinct variants. |
| `final_boss` | Win the required number of other variants, then win Expert Reverse with Manual. Use forward Expert if Reverse is off. An early victory must be repeated after qualifying. |
| `check_percentage` | Complete the specified fraction of your own enabled checks. At 70% of 223 you need 157. |

Percentages round up. Win, podium and prerequisite counts are capped at the
number of eligible variants. Final Boss still requires driving Manual when
both transmissions are freely available.

## YAML reference

Generate the player template through the Archipelago Launcher. These are all
game-specific fields with their defaults. Keep the Launcher's player name,
game selection and common Archipelago options. Generate a new seed after
changing progression settings.

```yaml
Scud Race Plus:
  goal: win_all_courses
  wins_required: 4                  # 1–9, win_count
  trophy_pieces_total: 10           # 1–50, trophy_hunt
  trophy_pieces_percentage: 70      # 1–100, trophy_hunt
  podium_required: 5                # 1–9, podium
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
  overtake_checks: true
  overtake_interval: 1              # 1–50 blocks of 20 passes
  overtake_limit: 1000              # 20–1000 passes
  lap_checks: true
  lap_interval: 1                   # 1–100 blocks of 5 laps
  lap_limit: 500                    # 5–500 laps
  scud_coin_percentage: 40          # 0–100 chance per filler slot
  coins_per_hint: 2                 # 1–5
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
- **Milestones.** Each toggle enables one series. Multiply the interval by
  its block size, then take all multiples up to the limit. For example,
  `overtake_interval: 2` and `overtake_limit: 100` produce 40 and 80.
  `lap_interval: 3` and `lap_limit: 45` produce 15, 30 and 45. An interval
  above the limit gives no checks in that series.
- **Coins.** The percentage applies independently to each remaining filler
  slot. Setting it to zero removes coin drops.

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
excluded. If a real finish was missed, use **F9 → Manual** to report the
actual result. This cannot recreate intermediate passes or laps.
See the [RAM reference](memory-mapping.md) for offsets and the
[build guide](building.md) for local tests.

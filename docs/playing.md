# Scud Race Plus × Archipelago player guide

[Setup](../README.md#start-playing) · [Items](#items) · [Checks](#checks) · [Goals](#goals) · [YAML](#yaml-reference) · [Panel and HUD](#panel-hud-and-statistics) · [Race benchmark](#race-benchmark) · [DeathLink](#deathlink) · [RAM checks](#automatic-race-reporting)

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
| `DeathLink Shield` | Block one incoming DeathLink during a race. Requires DeathLink at generation. |
| `Double Rewards` | Double cumulative lap and overtake credit for one race. Requires lap or pass checks. |
| `Scud Coin` | Pays for a progression hint. |
| `Pit Crew Cheer`, `Checkered Flag Sticker` | Cosmetic filler with no gameplay effect. |

The generator uses an internal `Victory` event for completion logic. It is
never sent as an inventory item. Choose the course direction before starting
the game session. Restart the session to switch directions. Super Beginner
always runs forward.

### Double Rewards

Set `double_rewards` to 1 through 10 in the YAML generator. The default is
zero. After Trophy Pieces and shields, only spare filler slots can be used.
The first eligible lap or pass with an outstanding milestone activates one
charge, including that event. Both counters receive double credit until the
race ends or the slot disconnects. A second charge waits for a later race.
Placement, number of finishes, personal statistics and item deliveries stay
unchanged. Uses synchronize like shields. See **Items** for the balance.

### Scud Coins

Open **F9 → Items → Create global Archipelago hint**. The default cost is two
coins. With five coins you can buy two hints and keep one coin. The generator
records where progression items were placed. The client chooses an eligible
location, prioritizes goal requirements such as Manual for Final Boss, and
asks the Archipelago server to create an official priority hint. The server
announces the hint in the multiworld chat and records it for the tracker.

Hint purchases are synchronized between computers for this seed and slot.
They use Archipelago's real hint system rather than a private message or a
custom chat line. When no eligible target remains, your coins are untouched.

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
  death_link_shields: 0             # 0 to 10, capped by remaining filler
  double_rewards: 0             # 0 to 10, capped by remaining filler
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
- **Saved presets.** Save custom YAML settings in the YAML tab, then load,
  delete, export or import them as JSON. Presets are local to this computer;
  they never change a generated or active seed.

## DeathLink

Set `death_link_shields` to 1 through 10 when generating a DeathLink seed to
replace spare filler after any Trophy Pieces. The default is zero. **Items**
shows remaining uses after inventory and progress synchronize. An incoming
DeathLink that would end an active race consumes one shield automatically.
Menus, an ordinary timeout and outgoing DeathLinks never use one. The spent
inventory index syncs to the slot. Avoid simultaneous play on the same slot
because two devices can use the same charge before the server updates.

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
location ID and sends \`LocationChecks\`. Archipelago distributes the items.

Outgoing checks remain queued until Archipelago confirms them, so a brief
connection drop does not silently discard earned locations. Unexpected
WebSocket disconnections, including drops during the login handshake, trigger
automatic reconnection with a growing retry delay.

Use single-player mode for this integration. Linked arcade sessions are
excluded. Reports are automatic. If a result is missing, check the connection
state and messages in **Chat**.
See the [RAM reference](memory-mapping.md) for offsets and the
[build guide](building.md) for local tests.

## Panel, HUD and statistics

Press **F9** to open the Archipelago panel. The complete panel can be resized
from its lower-right corner. Its dimensions are saved on this computer and
restored the next time the client opens. The panel has **Connection**, **Items**,
**Stats**, **Chat** and **YAML** tabs.

### Android touch access

The Android APK keeps the game's touch toolbar. Tap **AP** beside the game,
sound and fullscreen controls to open or close the Archipelago panel without
automatically opening the on-screen keyboard. The fullscreen control appears
when the installed WebView supports the Fullscreen API. Use the game settings
to edit the touch-button layout; the steering pad, accelerator, brake and
gear controls support simultaneous touch input.

### Session progress and race history

The **Stats** tab presents session progress in colored, icon-led tiles for
races, wins, Top 3 finishes, completed laps, overtakes and checked locations.
It also shows recent races, best finishing position, average position and
client-observed session duration. The duration uses the desktop client's clock,
not the game's official race timer. Race history can be exported as CSV or JSON
for analysis outside the client.

Scud Race slots on the same Archipelago team can be compared through the
multiworld standings. Race records and cumulative totals are stored through
Archipelago DataStorage and shared by clients using the same seed, team and
player slot. Each installation writes its own bounded race history. Records
are merged by unique ID, while cumulative counters are merged independently
per installation so concurrent progress from two computers is not lost.
Connected clients refresh shared progress periodically.

Notification preferences in **Stats** are local to each computer. Race-result,
item and goal notifications can be enabled independently. Progress messages
distinguish updates made on this computer from changes received from another
installation, so a local check is not presented as remote activity.

### Custom race HUD

The **Race HUD** settings are in **F9 → Stats**. Enable **Show race HUD** to
display the floating in-game windows. Use the individual checkboxes to choose
which windows are visible. The defaults are the race-recording indicator,
next checks, goal progress and overtakes.

Every HUD window can be moved independently by dragging its title bar and
resized from its lower-right corner. Each window remembers its own position
and dimensions on this computer. When you maximize or restore the game,
each window keeps its distance from the nearest horizontal and vertical
edges. On smaller screens, windows temporarily fit inside the available
space. If a menu overlaps a widget, that widget hides until the menu closes
or there is room for it again. The text and icons adapt to the window size. Enable **Transparent HUD backgrounds** to remove the window and
milestone-card fills, leaving the text and icons over the game. Transparent
windows wrap long labels and grow to fit the text up to the screen height.
Turning transparency off restores your chosen dimensions. While dragging
or resizing a window, a dark translucent preview appears temporarily so its
footprint remains visible; it disappears when the adjustment ends.

The **LIVE** indicator appears only while a valid race is active and the
Archipelago connection is recording it. It uses a red dot and red outlined
text. The **Goal progress** window includes a trophy icon. **Overtakes** shows
the number of passes made in the current race and uses the same rising-arrow
symbol as the Stats menu.

The **Next checks** window shows three unfinished overtake, lap and race-finish
milestones by default. Change the count from one to five in the HUD settings.
Each entry includes its current progress and a progress bar. Completed or
no-longer-relevant entries fade out as the list updates.

HUD colors can use the Scud Race palette or **Custom** colors. Custom mode
provides separate primary and accent color pickers. The opacity control,
window visibility, positions, dimensions and colors are saved locally on this
computer.

### Checks, themes and settings backup

The **Checks** view groups completed and remaining locations into collapsible
sections for race results, cars and transmissions, race milestones and other
checks. Each section shows its own completion count and progress bar. This
replaces the former separate daily-challenge and achievement presentation.

The **Interface theme** selector in **F9 → Stats** includes palettes
inspired by **Scud Race**, **Daytona USA**, **Sega Rally**, **Crazy Taxi**,
**Initial D Arcade Stage**, **OutRun**, **Virtua Racing**, **SEGA GT** and
**After Burner**. Choose **Custom** to edit the main color, its darker shade,
the accent and border/focus color. Button text automatically chooses a
readable light or dark color. The custom palette and selected theme are
saved locally and included in Settings backup. Themes affect only the
Archipelago panel, not the game's original menu or the race HUD.

Use **Settings backup** in the Stats area to export or restore supported local
preferences. The backup includes panel dimensions, interface theme, HUD
visibility, each floating HUD window's position and dimensions, custom HUD colors, notification preferences, controller
configuration, GT paint colors, finishes, wheel colors, race numbers, GT
and YAML presets and the compatible game memory map. It does not include passwords or server credentials, pending location
checks, race progress or synchronized race history. A restored memory map must
match the target game revision and map version.

## Chat and commands

Press **F9 → Chat** and type a message. Press Enter or click Send. Use
\`!help\` for the server command list, \`!hint\` for server hints and \`!players\`
for players. The local \`/help\` command works offline.

Chat styling helps separate player names, item names, locations and hint
messages. Progression, useful, filler and trap items use distinct visual
treatments. Official hints also display their hint status, making priority
hints easier to recognize. Chat includes received items, race results,
connection messages and the server-rendered announcement for Scud Coin hints.

## Android race performance

Open **Settings → Graphics → Race performance**. **Adaptive race resolution**
is on by default in Enhanced mode. It limits how many pixels the GPU draws
for the 3D scene from the starting sequence through the race. The image can
look softer, especially on high-resolution screens. Menus, the car selection
screen, touch controls and the 2D HUD keep their usual resolution.

Turn it off to use your regular render scale throughout the race. The app
remembers the setting on this device. Classic stays at 496 × 384. Explicit
dynamic resolution, manual override and energy saving take priority over
the automatic race setting.

Choose a **Race profile** on this device. At 16:9, Performance targets up
to 960 × 540, Balanced 1280 × 720 and Quality 1600 × 900. Automatic starts
at Balanced, uses the Performance budget under moderate thermal stress and
reduces it to 854 × 480 under severe or higher stress. The client samples
the Android thermal status every 15 seconds while visible with the setting on.
It returns to the usual budget as the phone cools. Unknown status uses
Balanced. The aspect ratio, arcade minimum, tilt padding and your own scale
can change the actual dimensions. Manual profiles keep their selected budget.

When comparing runs, use the **FPS** line for the number of frames drawn.
The **Hz** line shows how fast the game simulation is running. For a fair
comparison, keep the same car, course, camera and motion settings.

## Motion steering

### Phone tilt steering (Android)

The pinned mobile game source includes **Mobile Tilt Steering**. Enable it in
the game's settings, hold the phone in landscape as if it were a steering
wheel with the screen facing you, then select **Calibrate center** and keep
the phone still for the three-second calibration. Touch steering remains
available. You can adjust the full steering angle and dead zone or invert the
direction. If the browser blocks motion access, allow the site's motion
sensors in Android browser site settings and reload the game. Recalibrate
after rotating the screen.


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

Open **Settings → Experimental → GT paint studio** to customize any of the
four GT cars at any time. All swatches, the color picker and the HEX field
are always available. Paint is saved locally on this device.

You can choose colors before starting a race. To see a car in the 3D
preview, highlight it in Single Player during the current session. You
can also open Settings during a race and see your changes when you resume.

Drag the model to rotate it, or enable automatic rotation. Select
**Primary body color** or **Secondary body color**, then choose a swatch or
enter six hexadecimal digits. Each car has two independent colors. The preview uses
the game's body geometry with simplified wheels, lighting and materials.

Use **Wheel color** to tint the rims and **Race number** to choose a number
from **00** to **99**. Clear the number field to bring back the original
markings. Both changes appear on the 3D models. The flat selection cards
show only the body colors. See the [GT paint guide](paint-customization.md)
for local presets, share codes and the team garage.

All four GT cars support both colors. The selection screen shows each car's
saved paint on its thumbnail, even before you highlight it. The same colors
appear on the rotating 3D model and on your car during the race. The game
still dims unselected cards and flashes the current choice. This lighting
and the reflections on the 3D model can make the colors look different from
the swatches. **Factory paint** resets the selected car’s body, finish,
wheels, number and thumbnail. Hidden vehicles and other players' clients stay unchanged.

Factory color references are approximations from Scud Race Plus gameplay
captures: Porsche 911 GT2 yellow/red, Ferrari F40 GTE yellow/blue, Dodge Viper
GTS-R white/blue and McLaren F1 GTR blue/orange. The original paint is restored
when both overrides are cleared.

## Race benchmark

Open **F9 → Stats → Race benchmark** on Windows or use the Archipelago
button on Android. Press **Start benchmark**, close the menus and drive.
The test collects up to 30 seconds during active single-player racing.
It stops when the race ends or you press **Stop**. Keep the car, camera
and course the same when comparing two runs.

FPS measures submitted frames. Hz counts simulated fields. The 1% low
uses the slowest one percent of frame intervals. The p95 and p99 values
show how long the longer intervals take. Memory covers the render targets
and draw buffer only. Results stay local and are independent of the manual
diagnostics in Experimental.

### Diagnostic report

After measuring, choose **Export diagnostics (JSON)**. The desktop client downloads
the file. Android opens the system document picker. If the WebView message API is
unavailable the Android client tries to copy the JSON to the clipboard instead.

The report contains frame samples, percentiles, CPU submission cost, resolution,
WebAssembly memory size and available device information (including GPU, phone
model and WebView version). On Android 10 or later the thermal status is a system
severity level measured around the end of the run. It is not a temperature reading.
Review this information before sharing. Export is manual and excludes the ROM,
server credentials, chats and seed data.

## Race engineer

Open **Connection → Race engineer** after connecting. Choose **Most checks with
a win**, **Goal progress** or **Just finish**. Suggestions use the current slot,
unlocks and outstanding checks. A direction change requires restarting the arcade.
The estimate excludes lap, pass and cumulative race milestones. For goals without
a specific race target, such as Trophy Hunt, the engineer looks for more checks
without revealing item placements. It never sends a check or changes your setup.

## Post-race results

An accepted automatic finish shows your place, laps, passes, best position for
that course, car and transmission in the available history, and confirmed seed
progress. Turn off **Stats → Notifications → Race results** to hide the popup.
**Stats → Last race** keeps the full list until disconnect, including new
milestone checks, pending confirmations and recipients reported by the server.
No scouting is requested. A check with no delivery message has no recipient label.

## Personal records

**Stats → Personal records** lists best race and lap times for each course
direction, car, transmission and lap count in the synchronized race history.
The results card shows individual laps and a comparison to the previous best.
Only consistent arcade finish records qualify. Comparisons use raw ticks.
Displayed times use 57 ticks per second truncated to hundredths. An individual
split can differ by a hundredth from the cabinet display. History exports retain
`raceTicks` and `lapTicks` separately from the observed wall time `durationMs`.

### Android race vibration

Enable **Settings → Graphics → Race performance → Archipelago race vibration**
for a short pulse on an overtake, a medium pulse for completing a lap and a
longer pulse at the finish. This device preference starts off. It needs a phone
with vibration support and a valid Archipelago race. Closely spaced pass pulses
are throttled. The app does not vibrate while the game is in the background.

## Team time trials

Connect two or more Scud Race slots on the same Archipelago team. Open
**Stats → Time trials** to compare one best finish per slot. Select a class
by course, direction, vehicle, gearbox and lap count. Equal times share
a rank. The gap is relative to the leader. Best lap can come from another
race in that class. The comparison uses the existing synchronized history
and refreshes every 30 seconds while Stats is visible. It awards no checks.

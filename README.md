<a name="top"></a>
<p align="center">
<img src="readme/ScudRacePlusArchipelagoLogo.png" width="400" height="400">
</p>
<img src="readme/divider.svg" width="100%" alt>

<h1 align="center">Scud Race Plus × Archipelago</h1>

Archipelago mod by **LucasRFA** and **DesertCoach**. The in-game Donate link supports the creator of the original web port.

Integration of **Scud Race Plus** (Sega Model 3, 1997) with
[Archipelago Multiworld](https://archipelago.gg), using the mobile-touch-layout fork of the web recompilation
[oLucasRFA/scudrace-plus-web](https://github.com/oLucasRFA/scudrace-plus-web)
(commit 8c0e87b) embedded in a desktop executable (Electron/Chromium).

<p align="center">
  <a href="#en-whats-in-here">What's in here</a> ·
  <a href="#en-how-it-works">How it works</a> ·
  <a href="#en-status">Status</a> ·
  <a href="#en-getting-started">Getting started</a> ·
  <a href="#en-playing">Playing</a> ·
  <a href="#en-contributing">Contributing</a> ·
  <a href="#en-licenses">Licenses</a>
</p>

> [!WARNING]
> **No ROM is included.** Every player needs their own dump of the MAME
> `scudplus` set (one non-merged ZIP). Scud Race is a Sega trademark; this is an
> unofficial fan project.

<a name="en-whats-in-here"></a>

### What's in here

| Part | Folder | Purpose |
|---|---|---|
| **APWorld** | `apworld/scudrace/` | Generation logic: items, locations, rules, YAML options |
| **Desktop client** | `client/` | `ScudRaceAP.exe`: web game + AP connection + locks + notifications |
| **Tools** | `tools/` | Build the `.apworld`, check Python × JS names |
| **Docs** | `docs/` | [Architecture](docs/architecture.md), [source analysis](docs/source-analysis.md), [memory mapping guide](docs/memory-mapping.md) |

<a name="en-how-it-works"></a>

### How the randomizer works

- **Start:** 1 random course + 1 random GT car + 1 transmission (Automatic by
  default). Transmission randomization is optional (`randomize_transmission`).
- **Scud Coins:** part of the filler; spend them in the client (Items tab) to
  reveal where your next missing progression item is.
- **In game:** Reverse (the game's "Course direction" option) stays locked until
  you own a Reverse item. Locked courses, cars and
  transmissions are skipped on the single-player selection screen. The in-game
  overlay places an Archipelago badge directly on each locked card and
  lists the locked choices below. The game handles the selection animations. A notification appears when
  something is unlocked (🔓) or sent to another player (📦).

<details>
<summary><b>Items</b></summary>
<br>

- **Courses:** `Course: Medium`…
- **Reverse mode:** `Reverse Courses` or `Reverse: <course>`
- **GT cars:** `Car: McLaren F1 GTR`…
- **Super Beginner hidden vehicles:** `Hidden Vehicle: Cat`, `Tank`, `AM2 Bus`, `Rocket Car`
- **Transmissions:** `Transmission: Automatic`, `Transmission: Manual`

</details>

<details>
<summary><b>Checks and progression settings</b></summary>

Each enabled course and direction has its own **Finish the Race**, **Top 20**,
**Top 15**, **Top 10**, **Top 5**, **Top 3** and **1st Place** checks.
Only the final position counts. Finishing eighth earns Top 20, Top 15 and
Top 10 even if you reached fifth earlier. A win earns every remaining
placement for that variant. Time up earns no finish or placement checks.

**Overtakes and completed laps** accumulate across eligible races, even
when time runs out. The client sends checks during play and stores partial
totals locally per seed, team and slot. The next target appears under
**F9 → Connection**. A new computer can recover checked milestones from
the server, but progress between milestones stays on the original device.
Overtakes are estimated from gains in rank. Passing the same car again
counts again. Changes between samples can be missed.

Use these defaults under the game name in your player YAML.

```yaml
Scud Race Plus:
  overtake_checks: true
  overtake_interval: 1  # 20 cars per block
  overtake_limit: 1000
  lap_checks: true
  lap_interval: 1       # 5 laps per block
  lap_limit: 500
```

With the defaults there are 50 overtake checks and 100 lap checks.
An interval of 2 gives checks every 40 cars or 10 laps. Only complete
intervals at or below the limit generate checks. Set each interval low
enough to fit at least once under its limit. Generate a new seed with the
0.6.0 APWorld to use these options. Older seeds retain their original
checks. Optional vehicle and transmission checks still require a finish.

</details>

<details>
<summary><b>Goals (7)</b></summary>
<br>

| Goal | How to complete it |
|---|---|
| `win_all_courses` (default) | Win every base course |
| `win_count` | Win N different variants |
| `trophy_hunt` | Collect X% of the Trophy Pieces shuffled across the multiworld |
| `grand_slam` | Win every variant, Reverse included |
| `podium` | Finish Top 3 on N different variants |
| `final_boss` | Win N other variants, then win Expert Reverse with the Manual transmission |
| `check_percentage` | Complete X% of your own checks |

</details>

<a name="en-status"></a>

### Project status

| Item | Status |
|---|---|
| APWorld (items, locations, rules, options, 7 goals, tests) | ✅ validated with stubs on 2,016 option combinations; the official Archipelago 0.6.4 test suite runs in CI on every push (`apworld-tests` job) |
| AP client (connection, DataPackage, items, checks, goals, hints, reconnection, offline queue) | ✅ tested against a simulated server |
| Engine integration (memory, RAM pointer, session options from `start`) | ✅ checked with the real game in a headless run: the RAM pointer only becomes valid after the engine's `main()` (the client re-reads it every field), RAM is in guest byte order, the game's own text is visible in it; ⏳ not yet checked on a real screen |
| Reverse lock (menus + engine option) | ✅ implemented and tested (simulated) |
| Scanner, guards, automatic race detection | ✅ tested on simulated shared memory |
| **Memory map (`addresses.json`)** | [Bundled single-player map](docs/memory-mapping.md) for the pinned game build |
| Lap and overtaking checks | Completed laps and estimated passes from position gains |
| DeathLink | 💡 future idea |

> [!NOTE]
> **F9 → Connection** shows live race checks. Compatible saved maps override the bundled map.
> Use **Manual** if you need to report a race by hand.

<a name="en-getting-started"></a>

### Getting started (development)

Requirements: **Node.js 20+**, **Git**, **Python 3.12+** and
[Archipelago 0.6.x](https://github.com/ArchipelagoMW/Archipelago/releases).

```bash
# 1. Client
cd client
npm install
npm run fetch-game     # downloads the web game (no ROM) into client/game
npm test               # rules and finder tests (no game needed)
npm start              # opens ScudRaceAP

# 2. APWorld (from the repository root)
python tools/check_names.py      # ensures identical Python × JS names
python tools/build_apworld.py    # builds dist/scudrace.apworld
```

Install the `.apworld` by double-clicking it (or copy it to
`Archipelago/custom_worlds`), generate the YAML template in the Launcher
(*Generate Template Options*) or use `examples/Scud Race Plus.yaml`.

<details>
<summary><b>Building the .exe</b></summary>
<br>

```bash
cd client
npm run dist           # client/dist/ScudRaceAP-<version>-portable.exe and -setup.exe
```

The `.github/workflows/build.yml` workflow does this automatically on GitHub
Actions; when you push a `v*` tag, it publishes the `.apworld` and the `.exe`
files to a Release.

</details>

<details>
<summary><b>Running the official APWorld tests</b></summary>
<br>

Copy `apworld/scudrace` to `worlds/scudrace` in an Archipelago clone and run:

```bash
python -m pytest worlds/scudrace/test
```

The CI already runs them on every push (`apworld-tests` job).

</details>

<a name="en-playing"></a>

### Playing

1. Open `ScudRaceAP.exe` and choose your `scudplus.zip` on the game page
   (it is stored only on your PC).
2. Press **F9**, enter the server, slot and password, then click **Connect**
   — before starting a Single Player session.
3. Play! Unlocks show up at the top of the screen.

<details>
<summary><b>Useful environment variables</b></summary>
<br>

| Variable | Purpose |
|---|---|
| `SCUDAP_PORT` | Local server port (default 47811) |
| `SCUDAP_UNSAFE_WEBGPU=1` | For GPUs outside Chromium's allowlist |

</details>

<a name="en-contributing"></a>

### Memory map

See the [single-player RAM reference](docs/memory-mapping.md) for offsets and validation.

<a name="en-licenses"></a>

### Licenses

This repository's code: MIT ([`LICENSE`](LICENSE)). The web game bundled in the
`.exe` is Apache-2.0 and keeps its `LICENSE`/`NOTICE` files — see
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

<p align="right"><a href="#top">↑ Back to top</a></p>

<a name="top"></a>
<p align="center">
<img src="readme/ScudRacePlusArchipelagoLogo.png" width="400" height="400">
</p>
<img src="readme/divider.svg" width="100%" alt>

<h1 align="center">Scud Race Plus × Archipelago</h1>

Race to unlock courses, cars and transmissions for yourself and other
players in [Archipelago Multiworld](https://archipelago.gg). Complete laps,
overtake rivals and finish races to send items across games.

**[Download the latest release](https://github.com/oLucasRFA/Scud-Race-Plus-Archipelago/releases/latest)** ·
[Player guide and YAML reference](docs/playing.md) ·
[Build and contribute](docs/building.md)

## Start playing

1. Download the Windows portable executable and `scudrace.apworld` from the same
   release. The portable client runs without installation.
2. Install the APWorld in Archipelago 0.6.4 or later. Double-click the file or
   copy it to `custom_worlds`. Use **F9 → YAML** in the portable client to
   choose a goal and export a player file. Give it to the host for generation.
   The [YAML reference](docs/playing.md#yaml-reference) covers all settings.
3. Launch the portable client and select your own MAME `scudplus` dump
   in a single non-merged ZIP. **No ROM is included.**
4. Press **F9 → Connection**, enter the server, slot and password, and connect
   before starting **Single Player**. The Archipelago badge marks locked choices.
5. Check progress under **Connection** and spend Scud Coins under **Items**.
   Enable **DeathLink** if you want to share timeouts with other players.

## New in 1.5.0

- **Customizable in-race HUD:** choose which widgets appear, drag to reorder them, add or remove elements, set two custom colors and display the nearest unfinished race milestones with progress bars. Completed entries fade away as new checks move into view.
- **Race history exports:** export available results to CSV or JSON, including car, transmission, position, laps, overtakes and client-observed session duration.
- **Multiworld standings:** compare race totals, wins, Top 3 finishes, laps and overtakes across Scud Race players in the same team.
- **Global Scud Coin hints:** spend coins to create official Archipelago priority hints. The server distributes them to the multiworld chat and records them in the tracker.
- **GT paint progression:** optionally shuffle eight cosmetic paint scheme items into the multiworld. The setting is disabled by default and existing item IDs remain unchanged. Custom paint changes the dominant primary body color while preserving secondary materials and trim.
- **Custom YAML presets:** save, load, delete, import and export local configuration presets. The Podium YAML generator preserves the selected Top 1 through Top 5 threshold.
- **Settings backup:** export and restore local interface, resizable panel, customizable HUD, controller, paint, preset and game memory-map preferences without including credentials, pending checks or race progress.
- **Checks progress:** track completed and remaining Archipelago locations in collapsible groups instead of separate daily challenges and local achievements.
- **Interface themes:** Scud Race, Night Circuit, Retro Arcade and High Contrast color schemes for the Archipelago panel.
- **Chat styling:** player names, progression/useful/filler/trap items, locations and official hints receive distinct colors and labels.
- **Connection and progress reliability:** unexpected WebSocket drops during the handshake reconnect automatically; location checks remain queued until acknowledged; DataStorage histories are bounded per installation and cumulative progress uses per-device mergeable counters.
- **Memory map validation and build improvements:** stricter and atomic user-map saves, shallow fetching of the pinned game revision, source caching in CI, and version consistency checks.

The HUD, history tools and multiworld standings are client-side features. The optional paint items require a newly generated seed with `paint_unlocks: true`. Session duration is measured by the client and is not the game's official timer.

## New in 1.2.0

- **Configurable Podium goal:** choose Top 1 through Top 5 and the number of distinct course variants required. The APWorld keeps existing location IDs intact and adds the missing Top 2 and Top 4 checks.
- **Cross-computer race history:** race records are stored in Archipelago DataStorage, merged with local records and refreshed periodically while connected. No external account or synchronization service is required.
- **Progress and personal statistics:** the Stats tab shows synchronized race totals, wins, podiums, laps, overtakes, distinct variants, best and average finishing position, recent races and checked-location completion.
- **Notification preferences:** independently enable or disable race-result, item and goal notifications on each computer.
- **Update checks:** the client checks the latest published GitHub release at startup and provides a manual check in Stats.
- **YAML presets:** choose Balanced, Casual, Challenge, Podium Top 5, Trophy Hunt, Grand Slam, Final Boss or Check Percentage, then adjust the generated settings.
- **Archipelago compatibility checks:** CI tests the APWorld against Archipelago 0.6.4 and the current development branch.

Existing seeds remain compatible with the client-side history, statistics, notification and update features. To use the configurable Podium position, generate a new seed with the 1.2.0 APWorld.

## New in 1.1.1

- **Podium goal fix:** `podium_required` now counts actual Top 3 results on
  distinct course variants. Each Top 3 location awards one Podium progression
  item when checked, so unlocking courses or repeating a podium on the same
  variant cannot complete the goal. Generate a new seed with the updated APWorld.
- **Podium hints:** Scud Coin hints prioritize missing Podium progression items
  when the `podium` goal is selected.

## New in 1.1.0

- **Finish Races** rewards repeated finishes on any eligible course. Generate a
  new seed with the updated APWorld for these additional checks.
- **F9 → Chat** sends messages and commands such as `!hint`. Race reporting
  is fully automatic.
- **Control → Steering & feedback** supports [DSU motion](docs/playing.md#motion-steering)
  alongside the original Sony WebHID option. Use the mouse or keyboard while
  configuring controls so controller input goes to the bindings and meters.
- **Experimental → GT paint studio** provides a [live 3D preview](docs/playing.md#gt-paint-studio),
  a color picker and HEX entry. Highlight a car during selection to load its model.

The [player guide](docs/playing.md) explains every item, check, goal and
game-specific YAML option, along with automatic race reporting and DeathLink.
For a fork or a contribution, start with the [build guide](docs/building.md).

## Credits and support

- [Sponsor johannruiz](https://github.com/sponsors/johannruiz) for the original web port.
- [Sponsor oLucasRFA](https://github.com/sponsors/oLucasRFA) for the Archipelago mod by LucasRFA and DesertCoach.

The desktop client embeds the [web port fork](https://github.com/oLucasRFA/scudrace-plus-web).
This unofficial fan project is unaffiliated with Sega. Scud Race belongs to Sega.
The integration uses the [MIT license](LICENSE). The web port retains its
Apache-2.0 license and notices. See [third-party credits](THIRD_PARTY_NOTICES.md).

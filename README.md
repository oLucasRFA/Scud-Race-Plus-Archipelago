<a name="top"></a>
<p align="center">
<img src="readme/ScudRacePlusArchipelagoLogo.png" width="400" height="400">
</p>
<img src="readme/divider.svg" width="100%" alt>

<h1 align="center">Scud Race Plus × Archipelago</h1>

Race to unlock courses, cars and transmissions for yourself and other
players in [Archipelago Multiworld](https://archipelago.gg). Complete races,
earn checks and send items across games while playing Scud Race Plus.

**[Download the latest release](https://github.com/oLucasRFA/Scud-Race-Plus-Archipelago/releases/latest)** ·
[Player guide and YAML reference](docs/playing.md) ·
[OBS browser source](docs/streaming.md) ·
[Build and contribute](docs/building.md)

## Start playing

1. Download the Windows portable executable or Android APK, together with scudrace.apworld, from the
   [latest release](https://github.com/oLucasRFA/Scud-Race-Plus-Archipelago/releases/latest).
   The portable client runs without installation.
2. Install the APWorld in Archipelago 0.6.4 or later. Double-click the file or
   copy it to the custom_worlds folder. Use **F9 → YAML** in the portable client
   to choose a goal and export a player file. Give it to the host for generation.
3. Launch the portable client and select your own legal MAME scudplus dump
   in a single non-merged ZIP. **No ROM is included.**
4. Press **F9 → Connection**, enter the server, slot and password, and connect
   before starting **Single Player**. The Archipelago badge marks locked choices.
5. Check your inventory, race history and goal progress in the panel. Scud Coins
   can be spent on official Archipelago priority hints. Enable **DeathLink**
   to share timeouts with other linked players.

## Documentation

- [Player guide](docs/playing.md): items, checks, goals, YAML options, race HUD,
  statistics, settings backup, DeathLink and motion steering.
- [Build guide](docs/building.md): local development, tests, packaging and releases.
- [Architecture](docs/architecture.md): client components, protocol flow and
  cross-device synchronization.
- [Memory mapping reference](docs/memory-mapping.md): the bundled RAM map and
  automatic race-check requirements.
- [Third-party notices](THIRD_PARTY_NOTICES.md): upstream components and licenses.

## Credits and support

- [Sponsor johannruiz](https://github.com/sponsors/johannruiz) for the original web port.
- [Sponsor oLucasRFA](https://github.com/sponsors/oLucasRFA) for the Archipelago mod by LucasRFA and DesertCoach.

## Disclaimers

- This project HEAVILY utilizes AI. Several models were used.
- The desktop client embeds the [web port fork](https://github.com/oLucasRFA/scudrace-plus-web).
- This unofficial fan project is unaffiliated with Sega. Scud Race belongs to Sega.
- The integration uses the [MIT license](LICENSE). The web port retains its Apache-2.0 license and notices. See [third-party credits](THIRD_PARTY_NOTICES.md).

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
[Player guide](docs/playing.md) ·
[GT paint studio](docs/paint-customization.md) ·
[OBS browser source](docs/streaming.md) ·
[Android client](client/android/README.md) ·
[Build and contribute](docs/building.md)

## Start playing

1. Download the Windows portable executable or Android APK, together with
   \`scudrace.apworld\`, from the [latest release](https://github.com/oLucasRFA/Scud-Race-Plus-Archipelago/releases/latest).
   The Windows client runs without installation. See the [Android guide](client/android/README.md)
   for WebView requirements and device-specific behavior.
2. Install the APWorld in Archipelago 0.6.4 or later. Double-click the file or
   copy it to the \`custom_worlds\` folder. Use **F9 → YAML** in the desktop
   client to choose a goal and export a player file. On Android, use the **AP**
   button in the game toolbar to open the Archipelago panel.
3. Launch the client and select your own legal MAME \`scudplus\` dump in a
   single non-merged ZIP. **No ROM is included.**
4. Connect to the server before starting **Single Player**. The Archipelago
   badge marks locked content and the client reports eligible races automatically.
5. Check inventory, race history and goal progress in the panel. Scud Coins
   can be spent on official Archipelago Priority hints. Enable **DeathLink**
   to share timeouts with other linked players.

## Included features

- **Archipelago Multiworld:** randomized courses, GT cars, transmissions and
  Reverse access; configurable goals and race checks; DeathLink; optional
  DeathLink Shields and Double Rewards; synchronized progress and official
  Scud Coin hints.
- **GT paint studio:** customize primary and secondary body colors on all four
  GT cars, choose Standard, Matte or Metallic finish, tint wheel rims and set
  race numbers. Save five local presets per car, exchange validated paint codes,
  and optionally share designs with the team through **Items → Team garage**.
  Paint is cosmetic and does not affect randomized unlocks or race checks.
- **Interface and race tools:** nine SEGA-inspired panel themes plus a custom
  palette editor; configurable in-race HUD; race recommendations and post-race
  results; personal race and lap records; team time trials; CSV/JSON history
  exports; a local race benchmark and optional OBS browser source.
- **Android client:** native WebView APK with the pinned mobile touch layout,
  an Archipelago toolbar shortcut, phone tilt steering, adaptive race resolution,
  device-aware race profiles and optional haptic feedback.

## Documentation

- [Player guide](docs/playing.md): items, checks, goals, YAML options, panel,
  race HUD, interface themes, Android controls, statistics, benchmark and records.
- [GT paint customization](docs/paint-customization.md): factory references,
  local presets, share codes, team garage, finishes, rims, race numbers and backups.
- [OBS browser source](docs/streaming.md): publish a minimal live race overlay
  from the Windows client to OBS on the same computer.
- [Android APK guide](client/android/README.md): build instructions, touch
  controls, WebView requirements, race performance and device features.
- [Build guide](docs/building.md): local development, tests, packaging and releases.
- [Architecture](docs/architecture.md): client components, rendering hooks,
  Archipelago protocol, local tools and cross-device synchronization.
- [Memory mapping reference](docs/memory-mapping.md): the bundled RAM map and
  automatic race-check requirements.
- [Third-party notices](THIRD_PARTY_NOTICES.md): upstream components and licenses.

## Credits and support

- [Sponsor johannruiz](https://github.com/sponsors/johannruiz) for the original web port.
- [Sponsor oLucasRFA](https://github.com/sponsors/oLucasRFA) for the Archipelago mod by LucasRFA and DesertCoach.

## Disclaimers

- This project HEAVILY utilizes AI. Several models were used.
- The desktop client embeds the [web port fork](https://github.com/oLucasRFA/scudrace-plus-web), pinned in \`client/game-source.json\`.
- This unofficial fan project is unaffiliated with Sega. Scud Race belongs to Sega.
- The integration uses the [MIT license](LICENSE). The web port retains its Apache-2.0 license and notices. See [third-party credits](THIRD_PARTY_NOTICES.md).

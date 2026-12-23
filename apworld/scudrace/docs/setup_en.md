# Scud Race Plus — Setup Guide

## Required software

- [Archipelago](https://github.com/ArchipelagoMW/Archipelago/releases) 0.6.4 or later
- \`scudrace.apworld\` from this repository's releases
- \`ScudRaceAP\` desktop client (Windows portable \`.exe\`) or Android APK from this repository's releases
- **Your own legal dump** of the MAME \`scudplus\` set as one non-merged ZIP.
  No ROM is distributed with this project.

## Installing

1. Double-click \`scudrace.apworld\` or copy it to
   \`Archipelago/custom_worlds\`.
2. In the Archipelago Launcher, use **Generate Template Options** to create
   a YAML file, or use **F9 → YAML** in the desktop client to create a player
   file with a selected goal and preset.
3. On Windows, run \`ScudRaceAP.exe\` and select your \`scudplus.zip\` on the game page.
   On Android, install the release APK and import the same ZIP through the document picker.
   The ROM remains on your computer or device.

## Connecting

On Windows, press **F9** to open the Archipelago panel. On Android, tap the
**AP** button in the game's top toolbar. In **Connection**, enter the server
address, player slot and optional password, then click **Connect**.
Connect before starting a Single Player session so the client can enforce
inventory locks and the Reverse option. Public servers use secure WebSockets
when available. Unexpected disconnects trigger automatic reconnection;
outgoing location checks remain queued until the server acknowledges them.

## Playing and checking progress

The F9 panel has five tabs:

- **Connection** shows the server session and DeathLink toggle.
- **Items** shows unlocked content and Scud Coins. Spend coins to create
  official Archipelago Priority hints that are stored by the server and shown
  in room chat.
- **Stats** shows synchronized race totals and recent history, exports CSV
  or JSON, grouped check progress, notification preferences, race HUD settings
  and Settings backup.
- **Chat** sends messages and displays player, item, location and hint styling.
- **YAML** creates a new player file for a future seed.

The F9 panel can be resized and remembers its dimensions. The optional
in-race HUD can be enabled and customized from **Stats**. Its widgets can be
reordered, added or removed, with separate primary and accent colors.

Race checks are automatic in Single Player. Race records and cumulative
milestones are shared by clients connected to the same seed, team and slot
through Archipelago DataStorage. Progress notifications distinguish local
updates from progress received from another computer.

## DeathLink

Set \`death_link: true\` in your YAML or toggle DeathLink under
**F9 → Connection**. Running out of time sends a death. Receiving one sets
the active single-player race timer to zero. Deaths outside races are never
carried to the next start.

**DeathLink Shield** is optional. Set `death_link_shields` to 0 through 10 (default 0). Block one incoming DeathLink during a race. Requires DeathLink at generation. Only spare filler slots are used.

**Double Rewards** is optional. Set `double_rewards` to 0 through 10 (default 0). Double cumulative lap and overtake credit for one race. Requires lap or pass checks. Only spare filler slots are used.

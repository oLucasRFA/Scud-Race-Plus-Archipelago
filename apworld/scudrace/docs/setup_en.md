# Scud Race Plus — Setup Guide

## Required software

- [Archipelago](https://github.com/ArchipelagoMW/Archipelago/releases) (0.6.x)
- `scudrace.apworld` (this repository's releases)
- `ScudRaceAP` desktop client (this repository's releases, Windows `.exe`)
- **Your own legal dump** of the MAME `scudplus` set as one non-merged ZIP.
  No ROM is distributed with this project.

## Installing

1. Double-click `scudrace.apworld` (or copy it to `Archipelago/custom_worlds`).
2. In the Archipelago Launcher use *Generate Template Options* to get a YAML.
3. Run `ScudRaceAP.exe`, choose your `scudplus.zip` on the game page (it is stored
   only on your computer).

## Connecting

Press **F9** to open the Archipelago panel, type the server (`archipelago.gg:38281`),
your slot name and password, then click **Connect**. Connect **before** starting a
Single Player session, so the client can enforce the Reverse option.

## Race reporting

Open **F9 → Connection** to check your current totals. The client reports
finishes automatically. Use **F9 → Chat** for messages, `!hint` and `/help`.
**F9 → YAML** exports a new player file with only the selected goal's settings.

## DeathLink

Set `death_link: true` in your YAML or toggle DeathLink under F9 > Connection.
Running out of time sends a death. Receiving one sets the active single-player
race timer to zero. Deaths outside races are never carried to the next start.

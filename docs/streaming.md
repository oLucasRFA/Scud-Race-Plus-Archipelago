# OBS browser source

The OBS browser source is available in the Windows desktop client. It is
disabled by default and publishes a small live snapshot only while the player
has enabled it and is connected to Archipelago.

1. Open the Windows client and connect to your slot.
2. Enable **F9 → Stats → OBS**. Copy the local address shown there.
3. Add a **Browser** source in OBS. Use the copied address (normally
   \`http://127.0.0.1:47811/ap/obs.html\`). Start at 720 × 300 with a
   transparent background and resize the source in your scene.

The source displays the current course, car and transmission, observed race
position, completed laps, passes, confirmed check count and goal progress. It
refreshes about once a second. Disabling the option or disconnecting clears
the display; stale snapshots expire after four seconds.

The feed is served by the desktop client's loopback HTTP server. Keep the
client and OBS running on the same computer. Other local applications can
read the snapshot while it is enabled, but it is not published to an external
web server. The feed does not include chat, seed names, passwords, ROM data or
a player list. The Android APK does not currently provide this browser source.

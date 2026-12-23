# OBS browser source

1. Open the Windows client and connect to your slot.
2. Enable **F9 → Stats → OBS**. Copy the local address shown there.
3. Add a **Browser** source in OBS. Use the copied address (normally
   `http://127.0.0.1:47811/ap/obs.html`). Start at 720 × 300 with a
   transparent background and resize the source in your scene.

The game publishes the course, car, transmission, observed place, laps, passes,
confirmed check count and goal progress about once a second. The source is
readable by other local applications. There is no chat, seed, ROM, password or
player list in the feed. The overlay is off at launch. Disabling it or
disconnecting clears the display. Stale data expires after four seconds.
Keep the desktop client running on the same computer as OBS.

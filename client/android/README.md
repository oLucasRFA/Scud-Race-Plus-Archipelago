# Android APK

The Android app is a native WebView shell around the exact pinned Scud Race Plus
web client and the existing Archipelago overlay. It reuses the mobile touch
layout and phone tilt steering from the pinned web source.

## Build locally

Install Node.js 24, Git, JDK 17, Android SDK Platform 36 and Android Build Tools
36.0.0. Then run:

```sh
cd client
npm ci
npm run fetch-game
npm run build:android
npm run test:android
cd android
gradle --no-daemon -PscudapVersion=1.6.0 assembleDebug
```

The installable debug APK is written to
`client/android/app/build/outputs/apk/debug/app-debug.apk`. Debug builds are
signed with the standard Android debug key and can be installed directly.
They are not production release signatures for Google Play.

## Android runtime

- In Enhanced mode, **Settings → Graphics → Adaptive race resolution** limits the 3D target during race phases 19–23. The initial budget is 1280 × 720 pixels including tilt padding, scaled to the display aspect ratio. The existing cadence controller can lower the scale in 5% steps under sustained load and raise it after recovery. The visible scene retains at least 384 lines unless the selected scale is already lower. The canvas and 2D layers keep their normal dimensions. Explicit dynamic resolution, manual override, energy saving and Classic mode take priority.
- The cold launch no longer allocates the WebAssembly engine or compiles the WebGPU renderer until a ROM is selected. A saved ROM can be opened via **Use saved ROM**; intentional in-game restarts still restore it automatically.
- The normal profile retains GPU tile rendering. The optional Android compatibility profile keeps WebGPU for 3D, but uses the existing CPU tile compositor and a 50% default 3D render scale (saved preferences take precedence). This is not a software-only rendering mode.
- If the WebView renderer exits, the app detaches and destroys it, then shows a shareable diagnostic with the Android/WebView version and last startup stage. Retry or switch the graphics profile from that screen. No automatic crash loop.
- The packaged Android client serves WASM, JavaScript and shader files with explicit MIME types. Missing optional assets return a valid HTTP 404 instead of copying the asset loader's unset status and reason into the WebView response. The hosting-only COI reload script is removed; native isolation headers are used instead.

- AndroidX WebViewAssetLoader serves the app from a stable HTTPS origin.
- A narrow WebView profile allowlist plus Document-Isolation-Policy enables
  SharedArrayBuffer for the trusted app origin. Wildcard origins are not used.
- The app adds the COOP/COEP and Document-Isolation-Policy headers required by the game and its workers. Cleartext networking is enabled so the existing Archipelago client can connect to user-selected local/LAN ws:// servers; public endpoints without an explicit scheme still use secure WebSockets.
- The Android document picker imports the player's own ROM ZIP.
- The original touch layout and DeviceOrientationEvent tilt steering are
  included from the pinned game source. Its top toolbar includes an **AP**
  shortcut beside the game, sound and fullscreen controls. It opens and closes
  the Archipelago panel without automatically opening the Android keyboard;
  F9 remains available when a hardware keyboard is connected.
- The pinned mobile layout's fullscreen button and touch activation are kept
  in the APK; the game displays it when the WebView reports Fullscreen API
  support.
- Custom RAM maps fall back to origin-local storage when the desktop
  /ap-user writable route is unavailable.

The APK does not contain a ROM. Users must select their own legally obtained
MAME scudplus dump. The installed Android System WebView must expose the
cross-origin-isolated allowlist API, and the device GPU driver must support
the WebGPU features required by the recompilation. The app displays an update
message if the required WebView API is not available.

## Race profile and haptic feedback

In **Settings → Graphics → Race performance**, choose a device-local race
profile:

- **Performance** targets up to 960 × 540 at 16:9.
- **Balanced** targets up to 1280 × 720.
- **Quality** targets up to 1600 × 900.
- **Automatic** starts at Balanced and lowers its pixel budget under moderate
  or severe thermal stress. It returns to the normal budget as the device cools.

The existing adaptive cadence controller can lower or restore the render scale
within the selected budget. The actual dimensions also depend on the display
aspect ratio, tilt padding, minimum scene size and other graphics overrides.
Thermal status is sampled while the relevant setting is active; it is a system
severity level, not a direct temperature measurement.

Enable **Archipelago race vibration** in the same settings area for optional
haptic feedback: a short pulse on an overtake, a medium pulse on a completed
lap and a longer pulse at the finish. It is off by default, requires a device
with vibration support and an active Archipelago race, and does not vibrate
while the app is in the background.

The Android client also includes the Archipelago panel, synchronized history,
personal records, team time trials, post-race results, paint customization and
the configurable race HUD. The desktop-only OBS browser source is not part of
the Android package.

## CI

GitHub Actions builds the APK on every branch push and pull request after the
game asset preparation checks. The artifact is named android-apk. Version tags
also attach the APK to the generated GitHub Release draft.

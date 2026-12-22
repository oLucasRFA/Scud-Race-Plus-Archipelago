# Build or contribute to Scud Race Plus × Archipelago

Forks and improvements are welcome under the [MIT license](../LICENSE).
Keep the [third-party notices](../THIRD_PARTY_NOTICES.md) with redistributed
builds. Never include a ROM, player data or credentials in a commit.

## Local development

Install Git, Node.js 24, Python 3.12 and an Archipelago checkout. The committed
\`client/package-lock.json\` pins desktop dependencies; use \`npm ci\` for
reproducible installs. The package postinstall step explicitly downloads the pinned Electron binary (Electron 42 and newer no longer download it during dependency installation). CI validates the world against Archipelago 0.6.4 and
the current development branch. Clone your fork and run these commands from
its root.

\`\`\`sh
cd client
npm ci
npm run fetch-game
npm run check
npm test
npm start
\`\`\`

The fetch script uses the revision in [game-source.json](../client/game-source.json)
and fetches only that pinned commit, not the entire upstream Git history. The
fetched game is ignored by Git. CI caches it using the source manifest as the
cache key. Make persistent changes to the integration in \`client/src\`. A ROM
is only needed to play. The Windows CI also launches the packaged executable in a hidden smoke-test mode and checks that the game canvas, Archipelago client and paint utilities initialize. The client tests replay race samples and check that
the host and worker patches still match the pinned game.

The test command runs the finder, protocol client, game and race-map,
engine-patch, desktop integration and Electron runtime-version smoke tests, YAML and Stats renderer tests. These
automated tests use fixtures and stubs where possible; they do not replace a
smoke test with your own legal ROM, a physical controller when testing motion
input, and a live Archipelago server when validating multiplayer behavior.

The local HTTP server uses port 47811. Set \`SCUDAP_PORT\` to change it.
Changing the origin can require importing the ROM again. The optional
\`SCUDAP_UNSAFE_WEBGPU=1\` override bypasses Chromium's GPU allowlist.

## Package the world and client

From the repository root run

\`\`\`sh
python tools/check_names.py
python tools/check_versions.py
python tools/build_apworld.py --container-version 7
cd client
npm run dist
\`\`\`

The Python scripts compare item and location names across Python and JavaScript,
verify that \`VERSION\`, the desktop package and both APWorld version declarations
match, and produce \`dist/scudrace.apworld\`. The \`--container-version 7\` flag
adds the APContainer metadata required by Archipelago 0.6.4. Use the container
version supported by the Archipelago release you target. Build the portable
client on Windows. The window uses \`client/src/icon.png\`. Keep the transparent
padding when regenerating the Windows icon. Electron Builder uses
\`client/build/icon.ico\` for \`client/dist/ScudRaceAP-<version>-portable.exe\`.

## Test the APWorld

Use an Archipelago checkout compatible with the APWorld (0.6.4 or later) and
copy \`apworld/scudrace\` to its \`worlds/scudrace\` directory. From that checkout,
in a Python virtual environment, run

\`\`\`sh
python -m pip install colorama "websockets>=13.0.1,<14" PyYAML jellyfish jinja2 schema platformdirs certifi orjson typing_extensions pytest bsdiff4 cymem pathspec
python -m pytest worlds/scudrace/test -q -p no:cacheprovider
\`\`\`

## Submit a change

Start a branch in your fork. Update the [player guide](playing.md) for
user-facing changes. Keep existing item and location IDs stable. Add regression
tests for changed protocol, check, YAML, synchronization or rendering behavior,
and describe the settings and races you tested in your pull request.
See the [architecture](architecture.md) and [RAM reference](memory-mapping.md).

## Publish a release

Update \`VERSION\`, \`client/package.json\`,
\`apworld/scudrace/archipelago.json\` (\`world_version\`) and
\`apworld/scudrace/__init__.py\` (\`WORLD_VERSION\`) to the same release number.
Run \`python tools/check_versions.py\` before packaging. The CI workflow runs
this check automatically. The client UI reads its version from Electron's
\`app.getVersion()\`, so it follows \`client/package.json\` without a separate
hard-coded UI constant.

After the checks on \`main\` pass, create and push an annotated tag for that
version. For example:

\`\`\`sh
git switch main
git pull --ff-only origin main
git tag -a v1.5.0 -m "Scud Race Plus × Archipelago v1.5.0"
git push origin v1.5.0
\`\`\`

The workflow runs checks on normal pushes to \`main\`, but the **Publish the
release** job is intentionally skipped for those runs. It runs only when a tag
matching \`v*\` is pushed. That tag push starts a new workflow run; after the
APWorld tests, client checks and Windows build all pass, the job creates a
GitHub Release **draft** and uploads \`scudrace.apworld\` and the portable
Windows \`.exe\`. Review the generated notes and both assets in the draft, then
publish it from GitHub when you are ready. The workflow keeps the release as a
draft so it will not publish automatically.

The [build workflow](../.github/workflows/build.yml) also runs for pull
requests and supports manual validation through \`workflow_dispatch\`.

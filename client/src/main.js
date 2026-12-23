/*
 * main.js — Electron main process (ScudRaceAP).
 *
 * What it does:
 *  1. Starts a local HTTP server (127.0.0.1, FIXED port) that serves:
 *       /            -> the Scud Race Plus web version ("game/" folder)
 *       /ap/...      -> the Archipelago layer ("src/overlay/" folder)
 *       /ap-user/... -> user files (addresses.json) in %APPDATA%
 *  2. Sends the COOP/COEP headers the game needs (SharedArrayBuffer +
 *     WebAssembly threads). With them, the game's coi-register.js sees a
 *     cross-origin isolated page and never installs its service worker.
 *  3. Injects <script src="/ap/ap-inject.js"> at the top of index.html's
 *     <head>. Nothing else of the game is modified: the overlay observes the
 *     engine worker's messages and reads its shared memory from the page.
 *  4. Opens a Chromium window (BrowserWindow) pointing at that server.
 *
 * Why a fixed port? The game stores the ROM in the IndexedDB of the *origin*
 * (http://127.0.0.1:PORT). If the port changed, the ROM would be requested again.
 */
'use strict';

const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { patchEngineWorker, patchEngineHost } = require('./engine-patch');
const { patchRaceShader } = require('./race-shader');
const { patchCardShader } = require('./card-paint');

// ----------------------------------------------------------------------------
// Configuration
// ----------------------------------------------------------------------------
const PORT = Number(process.env.SCUDAP_PORT) || 47811;
const HOST = '127.0.0.1';
const SMOKE_TEST = process.env.SCUDAP_SMOKE_TEST === '1';
function writeSmokeResult(exitCode, message) {
  const resultPath = process.env.SCUDAP_SMOKE_RESULT;
  if (!SMOKE_TEST || !resultPath) return;
  try {
    fs.writeFileSync(resultPath, JSON.stringify({ exitCode, message, timestamp: new Date().toISOString() }), 'utf8');
  } catch (error) {
    console.error('[ScudAP] could not write smoke-test result:', error);
  }
}
const ORIGIN = `http://${HOST}:${PORT}`;

// Development: client/game ; packaged: resources/game
const GAME_DIR = app.isPackaged
  ? path.join(process.resourcesPath, 'game')
  : path.join(__dirname, '..', 'game');
const OVERLAY_DIR = path.join(__dirname, 'overlay');
const USER_DIR = app.getPath('userData');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wgsl': 'text/plain; charset=utf-8',
  '.glsl': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};

// Chromium command-line switches
app.commandLine.appendSwitch('disable-renderer-backgrounding');
if (process.env.SCUDAP_UNSAFE_WEBGPU === '1') {
  // Only for GPUs/drivers outside Chromium's allowlist.
  app.commandLine.appendSwitch('enable-unsafe-webgpu');
}

// ----------------------------------------------------------------------------
// Single instance (prevents two windows fighting over the same port)
// ----------------------------------------------------------------------------
if (!app.requestSingleInstanceLock()) {
  app.quit();
}

let mainWindow = null;

// ----------------------------------------------------------------------------
// Local HTTP server
// ----------------------------------------------------------------------------
/** Resolves a URL path inside a base folder, blocking "../" traversal. */
function safeJoin(baseDir, urlPath) {
  let decoded;
  try { decoded = decodeURIComponent(urlPath); } catch (_) { return null; }
  const base = path.resolve(baseDir);
  const full = path.resolve(base, '.' + path.sep + decoded);
  if (full !== base && !full.startsWith(base + path.sep)) return null;
  return full;
}

function securityHeaders(extra = {}) {
  return {
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'require-corp',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    ...extra,
  };
}

function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, securityHeaders({ 'Content-Type': type }));
  res.end(body);
}

function serveFile(req, res, filePath) {
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'Not found');
    const ext = path.extname(filePath).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';

    // Use this desktop release number for the embedded game's version and room compatibility.
    if (filePath.startsWith(GAME_DIR) && path.basename(filePath) === 'version.js') {
      const { patchVersion } = require('./menu-patch');
      const src = patchVersion(fs.readFileSync(filePath, 'utf8'), app.getVersion());
      return send(res, 200, src, type);
    }

    if (filePath.startsWith(GAME_DIR) && path.basename(filePath) === 'engine-host.js') {
      return send(res, 200, patchEngineHost(fs.readFileSync(filePath, 'utf8')), type);
    }

    if (filePath.startsWith(GAME_DIR) && ['main.js', 'input.js', 'webgpu-renderer.js'].includes(path.basename(filePath))) {
      const src = require('./menu-patch').patch(path.basename(filePath), fs.readFileSync(filePath, 'utf8'));
      return send(res, 200, src, type);
    }

    if (filePath === path.join(GAME_DIR, 'shaders', 'compose.wgsl') ||
        filePath === path.join(GAME_DIR, 'shaders', 'r3d.wgsl')) {
      // This stat callback runs after the HTTP handler's try/catch has returned.
      const name = path.basename(filePath);
      const transform = name === 'r3d.wgsl' ? patchRaceShader : patchCardShader;
      let shader;
      try {
        shader = transform(fs.readFileSync(filePath, 'utf8'));
      } catch (error) {
        console.error('[ScudAP] Failed to prepare ' + name, error);
        return send(res, 500, 'Failed to prepare ' + name);
      }
      return send(res, 200, shader, type);
    }

    // Game engine-worker.js: re-report the arcade RAM pointer once main() has set it up
    // (the stock worker only sends it in 'ready', before main(), when it is still 0).
    if (filePath.startsWith(GAME_DIR) && path.basename(filePath) === 'engine-worker.js') {
      const src = fs.readFileSync(filePath, 'utf8');
      return send(res, 200, patchEngineWorker(src), type);
    }

    // Game index.html: inject the Archipelago layer at the top of <head>.
    if (filePath.startsWith(GAME_DIR) && ext === '.html') {
      let html = fs.readFileSync(filePath, 'utf8');
      // Replace the stale upstream placeholder before the menu is rendered.
      html = require('./menu-patch').patchBuildVersionHtml(html, app.getVersion());
      const tag = `<script src="/ap/ap-inject.js" data-client-version="${app.getVersion()}"></script><link rel="stylesheet" href="/ap/menu.css"><style id="scudap-build-version-style">#buildVersion time{display:none!important}</style><script defer src="/ap/motion.js"></script>`;
      html = /<head[^>]*>/i.test(html)
        ? html.replace(/<head[^>]*>/i, (m) => `${m}\n${tag}`)
        : tag + html;
      html = html.replace(/<aside id="projectSupport"[^>]*>[\s\S]*?<\/aside>/, `
        <aside id="projectSupport" class="project-support" aria-label="Support this project">
          <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:8px">
            <a class="ui-button ui-secondary" href="https://github.com/sponsors/johannruiz"
               target="_blank" rel="noopener noreferrer">Donate to johannruiz · Web port</a>
            <a class="ui-button ui-secondary" href="https://github.com/sponsors/oLucasRFA"
               target="_blank" rel="noopener noreferrer" style="color:#ffac59">Donate to oLucasRFA · Archipelago</a>
          </div>
          <p id="projectSupportText" style="white-space:normal">Original web port by johannruiz.
            Archipelago mod by LucasRFA and DesertCoach.</p>
        </aside>`);
      return send(res, 200, html, type);
    }

    res.writeHead(200, securityHeaders({ 'Content-Type': type, 'Content-Length': st.size }));
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filePath).pipe(res);
  });
}

/** Validate the editable memory map before it can affect live RAM access. */
function validateAddressDocument(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a JSON object.');
  if (!Number.isInteger(value.version) || value.version < 1 || value.version > 100) throw new Error('Invalid map version.');
  if (typeof value.gameRef !== 'string' || !/^[a-f0-9]{7,40}$/i.test(value.gameRef)) throw new Error('Invalid gameRef.');
  if (!value.fields || typeof value.fields !== 'object' || Array.isArray(value.fields)) throw new Error('Missing fields object.');
  const types = new Set(['u8','i8','u16le','u16be','i16le','i16be','u32le','u32be','i32le','i32be','f32le','f32be']);
  for (const [name, field] of Object.entries(value.fields)) {
    if (field === null) continue;
    if (!field || typeof field !== 'object' || !['ram','heap'].includes(field.base)
        || !Number.isSafeInteger(field.offset) || field.offset < 0 || !types.has(field.type)) {
      throw new Error(`Invalid memory field: ${name}`);
    }
    if (field.activeValues !== undefined && (!Array.isArray(field.activeValues)
        || !field.activeValues.every(Number.isFinite))) throw new Error(`Invalid activeValues: ${name}`);
  }
  for (const key of ['courseValues','carValues','transmissionValues','positionValues','overtakeValues','lapValues']) {
    if (value[key] !== undefined && (!value[key] || typeof value[key] !== 'object' || Array.isArray(value[key])
        || !Object.values(value[key]).every(v => typeof v === 'string'))) throw new Error(`Invalid ${key} map.`);
  }
  if (value.positionBase !== undefined && !Number.isFinite(value.positionBase)) throw new Error('Invalid positionBase.');
  return value;
}

/** /ap-user/ routes: read/write the user's addresses.json. */
function handleUserRoute(req, res, rel) {
  if (rel !== 'addresses.json') return send(res, 404, 'Not found');
  const file = path.join(USER_DIR, 'addresses.json');

  if (req.method === 'GET') {
    if (!fs.existsSync(file)) return send(res, 404, 'Not found');
    return serveFile(req, res, file);
  }

  if (req.method === 'PUT') {
    // Protection against other websites in the user's browser: requires the
    // same origin and a custom header (which forces a CORS preflight that we
    // never approve).
    if (req.headers.origin !== ORIGIN || req.headers['x-scudap'] !== '1') {
      return send(res, 403, 'Forbidden');
    }
    let body = '';
    let tooLarge = false;
    req.on('data', (chunk) => {
      if (tooLarge) return;
      body += chunk.toString('utf8');
      if (Buffer.byteLength(body, 'utf8') > 1_000_000) {
        tooLarge = true;
        send(res, 413, 'Address map exceeds the 1 MB limit.');
        req.destroy();
      }
    });
    req.on('end', () => {
      if (tooLarge) return;
      let temporary = null;
      try {
        validateAddressDocument(JSON.parse(body));
        fs.mkdirSync(USER_DIR, { recursive: true });
        temporary = file + '.tmp-' + process.pid + '-' + Date.now();
        fs.writeFileSync(temporary, body, { encoding: 'utf8', flag: 'wx' });
        fs.renameSync(temporary, file); // atomic replacement on the same volume
        send(res, 200, 'ok');
      } catch (e) {
        if (temporary) { try { fs.unlinkSync(temporary); } catch (_) { /* already moved */ } }
        send(res, 400, `Invalid address map: ${e.message}`);
      }
    });
    return undefined;
  }
  return send(res, 405, 'Method not allowed');
}

const obs = require('./obs')(ORIGIN, send);

function startServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const url = new URL(req.url, ORIGIN);
        let p = url.pathname;

        if (p === '/obs.json') return obs(req, res);
        if (p.startsWith('/ap-user/')) return handleUserRoute(req, res, p.slice('/ap-user/'.length));
        if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');

        // Reuse the same app icon shown by the Windows executable and window.
        if (p === '/ap/arcade-wheel.png') {
          return serveFile(req, res, path.join(__dirname, 'icon.png'));
        }

        if (p.startsWith('/ap/')) {
          const f = safeJoin(OVERLAY_DIR, p.slice(4));
          return f ? serveFile(req, res, f) : send(res, 403, 'Forbidden');
        }

        if (p.endsWith('/')) p += 'index.html';
        const f = safeJoin(GAME_DIR, p);
        return f ? serveFile(req, res, f) : send(res, 403, 'Forbidden');
      } catch (e) {
        return send(res, 500, String(e));
      }
    });
    server.on('error', reject);
    server.listen(PORT, HOST, () => resolve(server));
  });
}

// ----------------------------------------------------------------------------
// Window
// ----------------------------------------------------------------------------
function buildMenu() {
  const template = [
    {
      label: 'Game',
      submenu: [
        { role: 'reload', label: 'Reload' },
        { role: 'forceReload', label: 'Force reload' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Full screen' },
        { type: 'separator' },
        { role: 'quit', label: 'Quit' },
      ],
    },
    {
      label: 'Archipelago',
      submenu: [
        {
          label: 'Show/hide panel (F9)',
          click: () => mainWindow?.webContents.executeJavaScript('window.ScudAP && ScudAP.ui && ScudAP.ui.toggle()'),
        },
        {
          label: 'Open user data folder',
          click: () => shell.openPath(USER_DIR),
        },
        { type: 'separator' },
        { role: 'toggleDevTools', label: 'Developer tools' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// WebHID is not automatically granted by Electron. The game uses it for
// Sony controller motion input (USB/Bluetooth); select-hid-device is the
// native device-picker bridge for navigator.hid.requestDevice().
function configureHidPermissions() {
  const ses = mainWindow.webContents.session;
  const grantedDevices = new Set();
  const supportedProducts = new Set([0x05c4, 0x09cc, 0x0ce6, 0x0df2]);
  const isAppOrigin = (origin) => {
    try { return new URL(origin).origin === ORIGIN; } catch (_) { return false; }
  };
  const isSupportedHid = (device) =>
    device?.vendorId === 0x054c && supportedProducts.has(device.productId);

  ses.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
    if (webContents !== mainWindow?.webContents || !isAppOrigin(requestingOrigin)) return false;
    // Keep permission scope narrow. Notifications are used by the local game UI.
    return permission === 'hid' || permission === 'notifications';
  });

  ses.setDevicePermissionHandler((details) =>
    details.deviceType === 'hid' &&
    isAppOrigin(details.origin) &&
    isSupportedHid(details.device) &&
    grantedDevices.has(details.device.deviceId)
  );

  ses.on('select-hid-device', (event, details, callback) => {
    event.preventDefault();
    if (!mainWindow || !isAppOrigin(details.frame?.url || '')) {
      callback();
      return;
    }

    const devices = (details.deviceList || []).filter(isSupportedHid);
    if (!devices.length) {
      callback();
      return;
    }

    const labels = devices.map((device) => {
      const vendor = device.vendorId.toString(16).padStart(4, '0');
      const product = device.productId.toString(16).padStart(4, '0');
      return `${device.productName || 'Sony controller'} (VID ${vendor} / PID ${product})`;
    });

    dialog.showMessageBox(mainWindow, {
      type: 'question',
      title: 'Select controller',
      message: 'Choose the Sony controller to use for tilt steering.',
      buttons: [...labels, 'Cancel'],
      defaultId: 0,
      cancelId: labels.length,
      noLink: true,
    }).then(({ response }) => {
      const selected = devices[response];
      if (!selected) {
        callback();
        return;
      }
      grantedDevices.add(selected.deviceId);
      callback(selected.deviceId);
    }).catch(() => callback());
  });
}

let stopMotion;
function resetMotion() {
  stopMotion?.();
  stopMotion = null;
}
require('electron').ipcMain.on('scud-motion-select', (event, slot) => {
  if (event.sender !== mainWindow?.webContents || event.senderFrame?.url !== ORIGIN + '/') return;
  resetMotion();
  if (Number.isInteger(slot) && slot >= 0 && slot < 4) {
    stopMotion = require('./dsu').listen(slot, sample => {
      if (!event.sender.isDestroyed()) event.sender.send('scud-motion-data', sample);
    });
  }
});

function createWindow() {
  mainWindow = new BrowserWindow({
    show: !SMOKE_TEST,
    icon: path.join(__dirname, 'icon.png'),
    width: 1280,
    height: 820,
    minWidth: 640,
    minHeight: 480,
    title: `Scud Race Plus — Archipelago v${app.getVersion()}`,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false, // the game must not slow down when unfocused
    },
  });

  mainWindow.webContents.on('did-start-loading', resetMotion);
  mainWindow.on('closed', resetMotion);
  configureHidPermissions();

  // External links open in the default browser; everything local stays in the window.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith(ORIGIN)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(ORIGIN)) {
      e.preventDefault();
      shell.openExternal(url);
    }
  });

  mainWindow.loadURL(`${ORIGIN}/`);
  mainWindow.on('closed', () => { mainWindow = null; });

  if (SMOKE_TEST) {
    let finished = false;
    const finish = (code, message) => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      if (code === 0) console.log('[ScudAP] packaged Electron smoke test passed:', message);
      else console.error('[ScudAP] packaged Electron smoke test failed:', message);
      writeSmokeResult(code, message);
      app.exit(code);
    };
    const timeout = setTimeout(() => finish(1, 'renderer did not finish loading within 30 seconds'), 30000);
    mainWindow.webContents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
      if (isMainFrame) finish(1, `main frame failed (${code}): ${description} (${url})`);
    });
    mainWindow.webContents.on('render-process-gone', (_event, details) => {
      finish(1, `renderer exited: ${details.reason} (exit code ${details.exitCode})`);
    });
    mainWindow.webContents.once('did-finish-load', () => {
      const deadline = Date.now() + 20000;
      const verify = async () => {
        if (finished) return;
        try {
          const state = await mainWindow.webContents.executeJavaScript(`(async () => {
            // A working overlay alone does not mean the game shaders were served.
            const shader = await fetch('/shaders/r3d.wgsl');
            if (!shader.ok || !(await shader.text()).includes('@fragment fn fs_depth(')) {
              throw new Error('Real3D shader unavailable or unpatched (HTTP ' + shader.status + ')');
            }
            const host = document.getElementById('scudap-host');
            const root = host && host.shadowRoot;
            const expected = ['live', 'checks', 'goal', 'overtakes'];
            return {
              origin: location.origin,
              title: document.title,
              gameCanvas: !!document.getElementById('screen'),
              overlayHost: !!host,
              apClient: !!window.ScudAP?.client,
              apGame: !!window.ScudAP?.game,
              paintUtilities: !!window.ScudAPPaint,
              themeUtilities: !!window.ScudAPThemeUtils,
              themeSelector: !!root?.querySelector('#uiTheme'),
              hudLayer: !!root?.querySelector('#scudapHudLayer'),
              hudWindows: expected.every(id => !!root?.querySelector('.scud-hud-window[data-widget="' + id + '"]')),
              hudSettings: expected.every(id => !!root?.querySelector('#hudWidget_' + id))
            };
          })()`);
          const ready = state.origin === ORIGIN && state.gameCanvas && state.overlayHost
            && state.apClient && state.apGame && state.paintUtilities
            && state.themeUtilities && state.themeSelector
            && state.hudLayer && state.hudWindows && state.hudSettings;
          if (ready) return finish(0, JSON.stringify(state));
          if (Date.now() >= deadline) return finish(1, `renderer initialized incompletely: ${JSON.stringify(state)}`);
        } catch (error) {
          if (Date.now() >= deadline) return finish(1, `renderer check failed: ${error.message}`);
        }
        setTimeout(verify, 250);
      };
      verify();
    });
  }
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(async () => {
  if (!fs.existsSync(path.join(GAME_DIR, 'index.html'))) {
    const message = `Could not find the game at: ${GAME_DIR}`;
    if (SMOKE_TEST) {
      writeSmokeResult(1, message);
      app.exit(1);
      return;
    }
    dialog.showErrorBox(
      'Game not found',
      `Could not find the game at:\n${GAME_DIR}\n\nRun "npm run fetch-game" in the client/ folder before starting.`,
    );
    app.quit();
    return;
  }
  try {
    await startServer();
  } catch (e) {
    const message = `Port ${PORT} unavailable (${e.code || e.message}).`;
    if (SMOKE_TEST) {
      writeSmokeResult(1, message);
      app.exit(1);
      return;
    }
    dialog.showErrorBox('Failed to start local server',
      `Port ${PORT} unavailable (${e.code || e.message}).\nSet another one with the SCUDAP_PORT environment variable.`);
    app.quit();
    return;
  }
  buildMenu();
  createWindow();
});

app.on('window-all-closed', () => app.quit());

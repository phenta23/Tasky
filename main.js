// Tasky – Electron main process
const { app, BrowserWindow, ipcMain, screen, shell, Tray, Menu, nativeImage, net } = require("electron");
const crypto = require("crypto");
const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");
const http = require("http");

// Google sign-in returns to this local address (add it to Supabase → Auth → URL Configuration)
const OAUTH_PORT = 47821;
const OAUTH_REDIRECT = `http://127.0.0.1:${OAUTH_PORT}/callback`;

const SIZES = {
  small: { width: 1000, height: 680 },
  medium: { width: 1280, height: 800 },
  large: { width: 1500, height: 940 }
};

const DEFAULTS = {
  autostart: true,
  size: "medium",          // small | medium | large | maximized | custom
  width: 1280,             // used when size === "custom"
  height: 800,
  position: "center",      // center | top-left | top-right | bottom-left | bottom-right | last
  lastBounds: null,
  firstRunDone: false
};

let win = null;
let slider = null;     // edge tab shown while Tasky is minimized
let tray = null;
let quitting = false;
let hiding = false;
let closeAnimated = false;
let theme = "graphite";
let settings = { ...DEFAULTS };
const settingsFile = () => path.join(app.getPath("userData"), "window-settings.json");

function loadSettings() {
  try { settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(settingsFile(), "utf8")) }; }
  catch { settings = { ...DEFAULTS }; }
}
function saveSettings() {
  try { fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch (e) { console.error(e); }
}

// ---------- Autostart (Windows login item) ----------
function applyAutostart() {
  const opts = { openAtLogin: !!settings.autostart, name: "com.phenta23.tasky" };
  if (!app.isPackaged) {
    // Development: start electron.exe with this project folder
    opts.path = process.execPath;
    opts.args = [path.resolve(__dirname)];
  }
  app.setLoginItemSettings(opts);
}

// ---------- Window size & position ----------
function computeBounds() {
  const area = screen.getPrimaryDisplay().workArea;
  if (settings.position === "last" && settings.lastBounds) {
    const b = settings.lastBounds;
    const visible = screen.getAllDisplays().some(d =>
      b.x < d.workArea.x + d.workArea.width && b.x + b.width > d.workArea.x &&
      b.y < d.workArea.y + d.workArea.height && b.y + b.height > d.workArea.y);
    if (visible) return b;
  }
  let { width, height } = settings.size === "custom"
    ? { width: Number(settings.width) || 1280, height: Number(settings.height) || 800 }
    : SIZES[settings.size] || SIZES.medium;
  width = Math.min(Math.max(width, 860), area.width);
  height = Math.min(Math.max(height, 560), area.height);

  const m = 24; // margin to screen edge
  const pos = {
    "center": [area.x + (area.width - width) / 2, area.y + (area.height - height) / 2],
    "top-left": [area.x + m, area.y + m],
    "top-right": [area.x + area.width - width - m, area.y + m],
    "bottom-left": [area.x + m, area.y + area.height - height - m],
    "bottom-right": [area.x + area.width - width - m, area.y + area.height - height - m]
  }[settings.position] || [area.x + (area.width - width) / 2, area.y + (area.height - height) / 2];

  return { x: Math.round(pos[0]), y: Math.round(pos[1]), width, height };
}

function applyLayout() {
  if (!win) return;
  if (win.isMaximized()) win.unmaximize();
  if (settings.size === "maximized") { win.maximize(); return; }
  win.setBounds(computeBounds());
}

function createWindow() {
  const bounds = computeBounds();
  win = new BrowserWindow({
    ...bounds,
    minWidth: 860,
    minHeight: 560,
    frame: false,
    show: false,
    backgroundColor: "#15171c",
    title: "Tasky",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false                 // no red squiggly lines
    }
  });
  win.setMenuBarVisibility(false);
  try { win.webContents.session.setSpellCheckerEnabled(false); } catch {}
  win.loadFile(path.join(__dirname, "renderer", "index.html"));

  win.once("ready-to-show", () => {
    if (settings.size === "maximized") win.maximize();
    popIn("pop");
  });

  const sendMax = () => win && win.webContents.send("win:maximized", win.isMaximized());
  win.on("maximize", sendMax);
  win.on("unmaximize", sendMax);

  // minimizing (button, taskbar, Win+D …) hides Tasky to the edge tab + tray
  win.on("minimize", () => { if (!quitting) hideToSlider(); });

  win.on("close", e => {
    if (win.isVisible() && !win.isMaximized() && !win.isMinimized()) settings.lastBounds = win.getBounds();
    saveSettings();
    // play a short close animation first, then really close
    if (!closeAnimated && win.isVisible() && !win.isMinimized()) {
      e.preventDefault();
      closeAnimated = true;
      animate("close", 1, 0, 170).then(() => win && win.close());
    }
  });
  // closing the window quits Tasky completely
  win.on("closed", () => { win = null; quitting = true; app.quit(); });

  // open external links in the normal browser, never inside the app
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) require("electron").shell.openExternal(url);
    return { action: "deny" };
  });
}

// ---------- Minimize → edge tab (top right) + tray ----------
const TAB_W = 22, TAB_OPEN_W = 168, TAB_H = 70;

function sliderBounds(width) {
  const area = screen.getPrimaryDisplay().workArea;
  const top = Math.min(Math.max(0, settings.sliderTop ?? 64), area.height - TAB_H);   // the user can drag it up/down
  return { x: area.x + area.width - width, y: area.y + top, width, height: TAB_H };
}

// ---------- Keep the edge tab "on the desktop": directly above the wallpaper/icons,
// below every normal program window. So it is only visible where the desktop shows. ----------
let win32 = null;
function user32() {
  if (win32 !== null || process.platform !== "win32") return win32;
  try {
    const koffi = require("koffi");
    const lib = koffi.load("user32.dll");
    win32 = {
      FindWindowW: lib.func("intptr_t __stdcall FindWindowW(str16 cls, str16 name)"),
      FindWindowExW: lib.func("intptr_t __stdcall FindWindowExW(intptr_t parent, intptr_t after, str16 cls, str16 name)"),
      GetWindow: lib.func("intptr_t __stdcall GetWindow(intptr_t hWnd, uint32_t cmd)"),
      SetWindowPos: lib.func("bool __stdcall SetWindowPos(intptr_t hWnd, intptr_t after, int x, int y, int cx, int cy, uint32_t flags)")
    };
  } catch (e) { console.warn("desktop pin unavailable:", e.message); win32 = false; }
  return win32;
}
const hwndOf = w => {
  const b = w.getNativeWindowHandle();
  return b.length >= 8 ? Number(b.readBigUInt64LE(0)) : b.readUInt32LE(0);
};
function pinToDesktop() {
  if (!slider || !slider.isVisible()) return;
  const api = user32();
  if (!api) return;
  try {
    const me = hwndOf(slider);
    // the window that shows the desktop icons: Progman itself, or a WorkerW on some systems
    let desktop = api.FindWindowW("Progman", null);
    if (desktop && !api.FindWindowExW(desktop, 0, "SHELLDLL_DefView", null)) {
      let w = 0;
      while ((w = api.FindWindowExW(0, w, "WorkerW", null))) {
        if (api.FindWindowExW(w, 0, "SHELLDLL_DefView", null)) { desktop = w; break; }
      }
    }
    if (!desktop) return;
    const above = api.GetWindow(desktop, 3);                   // GW_HWNDPREV: the window just above the desktop
    const SWP = 0x0001 | 0x0002 | 0x0010;                      // NOSIZE | NOMOVE | NOACTIVATE
    if (above && above !== me) api.SetWindowPos(me, above, 0, 0, 0, 0, SWP);   // place right under it = on the desktop
  } catch (e) { console.warn(e.message); }
}
let pinTimer = null;
function keepPinned(on) {
  clearInterval(pinTimer);
  if (on && process.platform === "win32") pinTimer = setInterval(pinToDesktop, 1500);
}

function createSlider() {
  slider = new BrowserWindow({
    ...sliderBounds(TAB_W),
    frame: false, transparent: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, fullscreenable: false,
    skipTaskbar: true, alwaysOnTop: false, show: false, focusable: false, hasShadow: false,
    backgroundColor: "#00000000",
    webPreferences: { preload: path.join(__dirname, "slider-preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  slider.loadFile(path.join(__dirname, "renderer", "slider.html"), { query: { theme } });
  slider.on("closed", () => { slider = null; keepPinned(false); });
  slider.on("show", () => keepPinned(true));
  slider.on("hide", () => keepPinned(false));
}

async function hideToSlider() {
  if (!win || hiding) return;
  hiding = true;
  const visible = win.isVisible() && !win.isMinimized();
  if (visible && !win.isMaximized()) settings.lastBounds = win.getBounds();
  if (visible) await animate("minimize", 1, 0, 210);   // shrink toward the top-right corner
  if (!win) { hiding = false; return; }
  win.hide();                         // keeps size, position and maximized state
  hiding = false;
  if (!slider) createSlider();
  slider.setBounds(sliderBounds(TAB_W));
  slider.showInactive();
  pinToDesktop();
  slider.webContents.send("slider:theme", theme);   // also triggers the slide-in
}

function showMain() {
  if (!win) return;
  if (slider) slider.hide();
  if (win.isVisible() && !win.isMinimized()) { win.focus(); return; }
  if (win.isMinimized()) { win.setOpacity(0); win.restore(); }   // back to the size it had before
  popIn("restore");
}

// ---------- Window animations (fade the window, scale the content) ----------
let animTimer = null;
function animate(kind, from, to, ms) {
  return new Promise(resolve => {
    if (!win) return resolve();
    clearInterval(animTimer);
    win.webContents.send("win:anim", kind);
    const start = Date.now();
    const ease = t => kind === "minimize" || kind === "close" ? t * t : 1 - Math.pow(1 - t, 3);
    win.setOpacity(from);
    animTimer = setInterval(() => {
      if (!win) { clearInterval(animTimer); return resolve(); }
      const t = Math.min(1, (Date.now() - start) / ms);
      win.setOpacity(from + (to - from) * ease(t));
      if (t >= 1) { clearInterval(animTimer); resolve(); }
    }, 10);
  });
}
function popIn(kind) {
  if (!win) return;
  win.setOpacity(0);
  win.show();
  win.focus();
  animate(kind, 0, 1, kind === "restore" ? 280 : 260);
}

ipcMain.on("slider:hover", (_e, open) => {
  if (!slider) return;
  slider.setBounds(sliderBounds(open ? TAB_OPEN_W : TAB_W));
  pinToDesktop();
});
ipcMain.on("slider:open", () => showMain());
// hold the left mouse button on the tab and move it up or down along the screen edge
ipcMain.on("slider:drag", (_e, y, done) => {
  if (!slider || typeof y !== "number" || !isFinite(y)) return;
  settings.sliderTop = Math.round(y - screen.getPrimaryDisplay().workArea.y);
  slider.setBounds(sliderBounds(slider.getBounds().width));
  if (done) saveSettings();
});

function createTray() {
  const icon = nativeImage.createFromPath(path.join(__dirname, "build", process.platform === "win32" ? "icon.ico" : "icon.png"));
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon.resize({ width: 16, height: 16 }));
  tray.setToolTip("Tasky");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Open Tasky", click: () => showMain() },
    { type: "separator" },
    { label: "Quit Tasky", click: () => { quitting = true; app.quit(); } }
  ]));
  tray.on("click", () => showMain());
  tray.on("double-click", () => showMain());
}

// ---------- IPC ----------
ipcMain.on("win:minimize", () => hideToSlider());
ipcMain.on("app:theme", (_e, t) => {
  theme = String(t || "graphite");
  if (slider) slider.webContents.send("slider:theme", theme);
  if (settings.theme !== theme) { settings.theme = theme; saveSettings(); }      // the updater window uses it at the next start
});
ipcMain.on("win:toggle-maximize", () => { if (!win) return; win.isMaximized() ? win.unmaximize() : win.maximize(); });
ipcMain.on("win:close", () => win && win.close());
ipcMain.handle("win:is-maximized", () => !!(win && win.isMaximized()));

ipcMain.handle("settings:get", () => ({ ...settings, autostart: app.getLoginItemSettings().openAtLogin }));
ipcMain.handle("settings:set", (_e, patch) => {
  const allowed = ["autostart", "size", "width", "height", "position"];
  for (const k of allowed) if (k in patch) settings[k] = patch[k];
  saveSettings();
  if ("autostart" in patch) applyAutostart();
  return { ...settings, autostart: app.getLoginItemSettings().openAtLogin };
});
ipcMain.handle("settings:apply-layout", () => { applyLayout(); return true; });
ipcMain.handle("app:info", () => ({ version: app.getVersion(), oauthRedirect: OAUTH_REDIRECT }));

// ---------- Google sign-in: open the browser, wait for the redirect ----------
let oauthServer = null;
ipcMain.handle("auth:oauth", (_e, url) => new Promise((resolve, reject) => {
  if (!/^https:\/\//.test(url)) return reject(new Error("Invalid sign-in URL"));
  if (oauthServer) { try { oauthServer.close(); } catch {} }

  const page = msg => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Tasky</title></head>
    <body style="margin:0;height:100vh;display:grid;place-items:center;background:#15171c;color:#eef0f4;font-family:Segoe UI,sans-serif">
    <div style="text-align:center"><div style="font-size:26px;font-weight:600;margin-bottom:8px">Tasky</div>
    <div style="opacity:.7">${msg}</div></div></body></html>`;

  const timer = setTimeout(() => finish(new Error("Sign-in timed out")), 5 * 60 * 1000);
  const finish = (err, code) => {
    clearTimeout(timer);
    if (oauthServer) { oauthServer.close(); oauthServer = null; }
    if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
    err ? reject(err) : resolve(code);
  };

  oauthServer = http.createServer((req, res) => {
    const u = new URL(req.url, `http://127.0.0.1:${OAUTH_PORT}`);
    if (u.pathname !== "/callback") { res.writeHead(404); return res.end(); }
    const code = u.searchParams.get("code");
    const error = u.searchParams.get("error_description") || u.searchParams.get("error");
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(page(code ? "You are signed in. You can close this tab and go back to Tasky." : "Sign-in failed. You can close this tab."));
    finish(code ? null : new Error(error || "Sign-in cancelled"), code);
  });
  oauthServer.on("error", e => finish(new Error("Could not start sign-in: " + e.message)));
  oauthServer.listen(OAUTH_PORT, "127.0.0.1", () => shell.openExternal(url));
}));

// ---------- Auto updater (GitHub Releases of phenta23/Tasky) ----------
// At every start: check the latest release. If it is newer, show the updater window,
// download the installer, verify it, install silently and restart. Tasky cannot be used meanwhile.
const UPDATE_REPO = "phenta23/Tasky";
let updaterWin = null;
let keepAlive = false;          // don't quit while switching from the updater window to Tasky

const verParts = v => String(v).replace(/^v/i, "").split(/[.-]/).slice(0, 3).map(n => parseInt(n, 10) || 0);
function isNewer(remote, local) {
  const a = verParts(remote), b = verParts(local);
  for (let i = 0; i < 3; i++) { if (a[i] !== b[i]) return a[i] > b[i]; }
  return false;
}
function getJson(url, ms) {
  return new Promise((resolve, reject) => {
    const req = net.request({ url, redirect: "follow" });
    req.setHeader("User-Agent", "Tasky-Updater");
    req.setHeader("Accept", "application/vnd.github+json");
    const timer = setTimeout(() => { req.abort(); reject(new Error("timeout")); }, ms);
    req.on("response", res => {
      let body = "";
      res.on("data", d => { body += d; });
      res.on("end", () => {
        clearTimeout(timer);
        if (res.statusCode === 404) return resolve(null);                // no release yet
        if (res.statusCode !== 200) return reject(new Error("GitHub answered " + res.statusCode));
        try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
      });
    });
    req.on("error", e => { clearTimeout(timer); reject(e); });
    req.end();
  });
}
function download(url, dest, total, onProgress) {
  return new Promise((resolve, reject) => {
    const req = net.request({ url, redirect: "follow" });
    req.setHeader("User-Agent", "Tasky-Updater");
    req.setHeader("Accept", "application/octet-stream");
    let stall = setTimeout(() => req.abort(), 60000);
    req.on("response", res => {
      if (res.statusCode !== 200) { clearTimeout(stall); return reject(new Error("Download failed (" + res.statusCode + ")")); }
      const out = fs.createWriteStream(dest);
      out.on("error", e => { clearTimeout(stall); req.abort(); reject(e); });   // e.g. file locked → no crash
      const hash = crypto.createHash("sha256");
      let got = 0;
      res.on("data", chunk => {
        clearTimeout(stall); stall = setTimeout(() => req.abort(), 60000);
        out.write(chunk); hash.update(chunk); got += chunk.length;
        onProgress(got, total);
      });
      res.on("end", () => { clearTimeout(stall); out.end(() => resolve({ size: got, sha256: hash.digest("hex") })); });
      res.on("error", e => { clearTimeout(stall); out.destroy(); reject(e); });
    });
    req.on("abort", () => reject(new Error("Download stalled")));
    req.on("error", e => { clearTimeout(stall); reject(e); });
    req.end();
  });
}
function showUpdater() {
  updaterWin = new BrowserWindow({
    width: 420, height: 230, frame: false, resizable: false, maximizable: false, fullscreenable: false,
    show: false, center: true, backgroundColor: "#15171c", title: "Tasky Updater", skipTaskbar: false,
    icon: path.join(__dirname, "build", "icon.ico"),
    webPreferences: { preload: path.join(__dirname, "updater-preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
  });
  updaterWin.loadFile(path.join(__dirname, "renderer", "updater.html"));
  updaterWin.once("ready-to-show", () => updaterWin && updaterWin.show());
  updaterWin.on("closed", () => { updaterWin = null; });
  return new Promise(r => updaterWin.webContents.once("did-finish-load", r));
}
const sendStatus = s => { if (updaterWin && !updaterWin.isDestroyed()) updaterWin.webContents.send("updater:status", s); };
ipcMain.handle("updater:theme", () => settings.theme || "graphite");
const wait = ms => new Promise(r => setTimeout(r, ms));

// returns true when an update is being installed (Tasky will restart by itself)
async function runUpdater() {
  if (!app.isPackaged || process.platform !== "win32") return false;
  keepAlive = true;
  const started = Date.now();
  await showUpdater();
  sendStatus({ state: "checking" });
  const finish = async (minMs = 700) => {
    await wait(Math.max(0, minMs - (Date.now() - started)));
    if (updaterWin) updaterWin.destroy();
    return false;
  };
  let rel;
  try { rel = await getJson(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, 6000); }
  catch (e) { console.warn("update check:", e.message); return finish(); }     // offline → just start Tasky
  const asset = rel && (rel.assets || []).find(a => /^Tasky-Setup-.*\.exe$/i.test(a.name));
  if (!rel || rel.draft || rel.prerelease || !asset || !isNewer(rel.tag_name, app.getVersion())) {
    sendStatus({ state: "uptodate", current: app.getVersion() });
    return finish();
  }
  const version = String(rel.tag_name).replace(/^v/i, "");
  try {
    // own file name per download: an installer that is still running keeps its file locked
    const dest = path.join(app.getPath("temp"), `Tasky-Setup-${version}-${Date.now()}.exe`);
    const totalMb = (asset.size / 1048576).toFixed(0);
    let lastPct = -1;
    const res = await download(asset.browser_download_url, dest, asset.size, (got, total) => {
      const pct = Math.min(100, Math.floor(got / (total || 1) * 100));
      if (pct !== lastPct) { lastPct = pct; sendStatus({ state: "downloading", version, pct, mb: (got / 1048576).toFixed(0), totalMb }); }
    });
    // make sure the file is complete and exactly the one GitHub has
    if (asset.size && res.size !== asset.size) throw new Error("Download incomplete");
    const digest = String(asset.digest || "");
    if (digest.startsWith("sha256:") && digest.slice(7).toLowerCase() !== res.sha256) throw new Error("Checksum mismatch");
    sendStatus({ state: "installing", version });
    await wait(600);
    // silent install into the same folder; --force-run makes the installer start Tasky again when it is done
    spawn(dest, ["/S", "--force-run"], { detached: true, stdio: "ignore" }).unref();
    quitting = true;
    setTimeout(() => app.exit(0), 300);
    return true;
  } catch (e) {
    console.warn("update failed:", e.message);
    sendStatus({ state: "error", message: e.message });
    await wait(2500);
    return finish(0);
  }
}

// ---------- App lifecycle ----------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => showMain());
  app.on("before-quit", () => { quitting = true; if (tray) { tray.destroy(); tray = null; } });

  app.whenReady().then(async () => {
    app.setAppUserModelId("com.phenta23.tasky");
    loadSettings();
    theme = settings.theme || theme;
    if (!settings.firstRunDone) {       // autostart is on by default
      settings.firstRunDone = true;
      saveSettings();
      applyAutostart();
    }
    if (await runUpdater()) return;            // updating → Tasky restarts after the install
    createWindow();
    createTray();
    keepAlive = false;
  });

  app.on("window-all-closed", () => { if (!keepAlive) app.quit(); });
}

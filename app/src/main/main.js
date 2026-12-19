// Padshift main process: window + tray, runs VIIPER (virtual controllers) and padshift-core
// (reads the real controllers), installs the two Windows drivers on request, and keeps settings.
const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, dialog, shell, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const net = require('net');
const { spawn, execFile, execFileSync } = require('child_process');

const DEMO = process.argv.includes('--demo') || process.env.PADSHIFT_DEMO === '1';
const START_HIDDEN = process.argv.includes('--hidden');
const TOUR = 4;   // raise this to show the welcome tour once more to everyone after an update
const WIN = process.platform === 'win32';
const VIIPER_API = 3242;
const VIIPER_USB = 3241;

if (DEMO && process.env.PADSHIFT_DEMO_DIR) app.setPath('userData', process.env.PADSHIFT_DEMO_DIR);
const BOOT_DATA = app.getPath('userData');
const BOOT_LOG = path.join(BOOT_DATA, 'padshift.log');
function bootLog(msg) {
  try { fs.mkdirSync(BOOT_DATA, { recursive: true }); fs.appendFileSync(BOOT_LOG, `[${new Date().toISOString()}] ${msg}\n`); } catch (_) { /* ignore */ }
}
bootLog(`process start ${app.getVersion()} pid ${process.pid} on ${os.type()} ${os.release()} ${process.arch}: ${process.argv.slice(1).join(' ')}`);

// ------------------------------------------------------------------ one Padshift at a time
// The running Padshift writes a heartbeat file every few seconds once its window is up. A new start
// that finds Padshift already running normally just brings that window forward. But if the one
// running is stuck (it never opened its window, or it is an old version without a heartbeat), the
// new start ends it and takes its place, instead of silently closing and leaving nothing on screen.
const HEARTBEAT = path.join(BOOT_DATA, 'instance.json');
let heartbeat = { pid: process.pid, version: app.getVersion(), started: Date.now(), ok: false };
function beat() {
  try { fs.writeFileSync(HEARTBEAT, JSON.stringify({ ...heartbeat, t: Date.now() })); } catch (_) { /* ignore */ }
}
function holderHealthy() {
  try {
    const h = JSON.parse(fs.readFileSync(HEARTBEAT, 'utf8'));
    if (!h || h.pid === process.pid || Date.now() - (h.t || 0) > 12000) return false;   // gone quiet
    if (!h.ok && Date.now() - (h.started || 0) > 20000) return false;                  // never got its window up
    return true;
  } catch (_) {
    return false;   // nothing written: an older Padshift, or one that never got going
  }
}
function endOtherPadshifts() {
  const name = path.basename(process.execPath);
  const found = [];
  try {
    if (WIN) {
      const ps = `Get-CimInstance Win32_Process -Filter "Name='${name.replace(/'/g, "''")}'" | ForEach-Object { [string]$_.ProcessId + '|' + $_.CommandLine }`;
      try {
        // encoded, so no quote can get lost on the way to PowerShell
        const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], { encoding: 'utf8', timeout: 15000, windowsHide: true });
        for (const line of out.split(/\r?\n/)) {
          const m = line.trim().match(/^(\d+)\|(.*)$/);
          if (m && Number(m[1]) !== process.pid && !/--type=/.test(m[2])) found.push(Number(m[1]));
        }
        for (const pid of found) { try { execFileSync('taskkill.exe', ['/F', '/T', '/PID', String(pid)], { timeout: 10000, windowsHide: true, stdio: 'ignore' }); } catch (_) { /* already gone */ } }
      } catch (e) {
        // Windows' process list did not answer: end every other Padshift by name (this one restarts anyway)
        bootLog(`process list failed (${e.message.split('\n')[0]}); ending by name`);
        try { execFileSync('taskkill.exe', ['/F', '/T', '/IM', name, '/FI', `PID ne ${process.pid}`], { timeout: 15000, windowsHide: true, stdio: 'ignore' }); } catch (_) { /* none left */ }
        found.push('by-name');
      }
    } else {
      const out = execFileSync('ps', ['-eo', 'pid=,args='], { encoding: 'utf8' });
      for (const line of out.split('\n')) {
        const m = line.trim().match(/^(\d+)\s+(\S+)(.*)$/);
        if (m && path.basename(m[2]) === name && Number(m[1]) !== process.pid && !/--type=/.test(m[3])) found.push(Number(m[1]));
      }
      for (const pid of found) { try { process.kill(pid, 'SIGKILL'); } catch (_) { /* already gone */ } }
    }
  } catch (e) { bootLog(`could not end the stuck Padshift: ${e.message}`); }
  return found;
}
// The one starting tells the running one its version: a newer copy (an update unzipped somewhere
// else) takes over instead of the old window simply coming back.
if (!app.requestSingleInstanceLock({ version: app.getVersion(), exe: process.execPath, args: process.argv.slice(1) })) {
  if (holderHealthy() || process.argv.includes('--takeover')) {
    bootLog('Padshift is already running; showing that one');
    app.quit();
    process.exit(0);
  }
  const ended = endOtherPadshifts();
  bootLog(`a stuck Padshift was running (${ended.join(', ') || 'not found'}); ended it, starting again`);
  app.relaunch({ args: process.argv.slice(1).concat('--takeover') });
  app.exit(0);
  process.exit(0);
}
beat();
setInterval(beat, 4000).unref();
if (WIN) app.setAppUserModelId('Padshift');

// ------------------------------------------------------------------ files
const ROOT = path.join(__dirname, '..', '..');
function binDir() {
  if (app.isPackaged) return path.join(process.resourcesPath, 'bin');
  return path.join(ROOT, '..', 'core', 'bin', `${process.platform}-x64`);
}
const exe = (n) => path.join(binDir(), WIN ? `${n}.exe` : n);
const CORE = exe('padshift-core');
const VIIPER = exe('viiper');
const GCDB = () => path.join(binDir(), 'gamecontrollerdb.txt');
// the two Windows drivers ship inside the zip, so nothing has to be downloaded
const DRIVERS_DIR = app.isPackaged ? path.join(process.resourcesPath, 'drivers') : path.join(ROOT, '..', 'drivers', 'win32-x64');
const HIDHIDE_FILE = 'HidHide_1.5.230_x64.exe';
const HIDHIDE_SHA256 = 'F4BBBCB82E6258641B887C74BC81C4C5F66E4AA811808DFC304347687B7605F6';
const USBIP_SHA256 = '38CAD6D4432B52D5BB9409D9AD03B72FDFFC4ADA4CD3A48FBECA1A2752A8518A';   // SDL_GameControllerDB: layouts for thousands of pads
const ART_DIR = path.join(ROOT, 'src', 'renderer', 'controllers');
const DATA = app.getPath('userData');
// Graphics safe mode: when this PC's graphics driver crashed Padshift's drawing, or the window never
// got drawn, the next start draws without the graphics card (slower, but it always works).
const GPU_SAFE_FILE = path.join(DATA, 'gpu-safe');
const GPU_SAFE = process.argv.includes('--safe-gpu') || fs.existsSync(GPU_SAFE_FILE);
if (GPU_SAFE) app.disableHardwareAcceleration();
// some security programs stop Chromium's sandboxed window process from starting at all
const SANDBOX_OFF_FILE = path.join(DATA, 'no-sandbox');
const SANDBOX_OFF = fs.existsSync(SANDBOX_OFF_FILE);
if (SANDBOX_OFF) app.commandLine.appendSwitch('no-sandbox');
let readyFired = false;
// Electron never got ready (on some PCs the graphics driver hangs right at the start): start again
// without the graphics card, which always works
const readyWatch = setTimeout(() => {
  if (readyFired || GPU_SAFE) { if (!readyFired) bootLog('still not ready after 15 s, even in graphics safe mode'); return; }
  bootLog('not ready after 15 s; restarting in graphics safe mode');
  try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(GPU_SAFE_FILE, 'no-ready'); } catch (_) { /* ignore */ }
  app.relaunch({ args: process.argv.slice(1).filter((a) => a !== '--takeover').concat('--safe-gpu', '--takeover') });
  app.exit(0);
}, Number(process.env.PADSHIFT_TEST_READY_WATCH) || 15000);
function markGpuSafe(why) {
  if (GPU_SAFE) return;
  try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(GPU_SAFE_FILE, why); } catch (_) { /* ignore */ }
}
const SETTINGS_FILE = path.join(DATA, 'settings.json');
const LOG_FILE = path.join(DATA, 'padshift.log');

function log(...a) {
  const line = `[${new Date().toISOString()}] ${a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}\n`;
  try {
    fs.mkdirSync(DATA, { recursive: true });
    fs.appendFileSync(LOG_FILE, line);
  } catch (_) { /* ignore */ }
  if (!app.isPackaged) process.stdout.write(line);
}

// ------------------------------------------------------------------ settings
const DEFAULTS = {
  welcomeDone: false,
  greetName: '',        // first name for the welcome, remembered so it shows instantly next time
  tourSeen: 0,          // which welcome tour was shown (3 = the 0.3 tour)
  lang: null,
  theme: 'midnight',    // midnight | purple | glow | neutral | light
  wallpaper: 'grid',
  motion: 'full',       // full | calm (Padshift's own setting: Windows' animation switch no longer turns it off)
  view3d: false,        // 3D controller view (optional; moves with the controller's gyro)
  customWallpaper: null,
  perfHz: 1000,
  ps4Rate: 4,           // ms between PS4 Bluetooth reports (4 = 250 Hz, 2 = 500, 1 = 1000)
  autostart: false,
  autoUpdate: true,     // download new versions in the background and install them on the next start
  autoTried: '',        // the version an automatic install was last tried for (never loops on a failure)
  notesSeen: '',        // the version whose "What's new" card was last shown (shown once after each update)
  keepInTray: true,
  autoConvert: true,    // a new controller starts converting on its own (plug and play)
  defaultTarget: 'xboxseries',   // what games see for a new controller
  autoHide: false,      // hide a converted controller's real self from games (asks Windows once per controller)
  sounds: true,
  soundVol: 0.7,
  devices: {},          // key -> { name, type, cfg, hide, nick }
  hidden: {},           // key -> instance path hidden with HidHide
};
let settings = { ...DEFAULTS };
function loadSettings() {
  try {
    settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')) };
  } catch (_) {
    settings = { ...DEFAULTS };
  }
  // settings from 0.1: light/dark/system mode became five themes; unknown languages fall back to English
  if (!THEMES[settings.theme]) settings.theme = settings.theme === 'light' ? 'light' : 'midnight';
  delete settings.palette;
  if (settings.lang && !['en', 'ar', 'es', 'pt', 'fr', 'de', 'ru', 'tr', 'zh', 'ja'].includes(settings.lang)) settings.lang = 'en';
  // a newer tour than the one last seen plays once (not when Windows starts Padshift quietly); profiles are kept
  if (settings.welcomeDone && (settings.tourSeen || 0) < TOUR && !START_HIDDEN) settings.welcomeDone = false;
}
const THEMES = { midnight: '#0a0f1e', purple: '#100b1c', glow: '#050d14', neutral: '#121212', light: '#eef1f6' };
let saveTimer = null;
function saveSettings() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(DATA, { recursive: true });
      fs.writeFileSync(SETTINGS_FILE + '.tmp', JSON.stringify(settings, null, 1));
      fs.renameSync(SETTINGS_FILE + '.tmp', SETTINGS_FILE);
    } catch (e) {
      log('save settings failed', e.message);
    }
  }, 200);
}

// ------------------------------------------------------------------ window + tray
let win = null;
let tray = null;
let quitting = false;

function createWindow() {
  win = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 1060,
    minHeight: 680,
    show: false,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: THEMES[settings.theme] || THEMES.midnight,
    icon: path.join(ROOT, 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: true,
    },
  });
  win.loadFile(path.join(ROOT, 'src', 'renderer', 'index.html'));
  // Shown when its first picture is ready, but never later than 2.5 s: on some PCs that signal
  // never comes, and Padshift used to sit in Task Manager with no window.
  let shown = false;
  const firstShow = (why) => {
    if (shown || !win || win.isDestroyed()) return;
    shown = true;
    heartbeat.ok = true;
    beat();
    log('window shown', why, `${Math.round(process.uptime() * 1000)} ms`);
    if (!START_HIDDEN || !settings.welcomeDone) win.show();
  };
  if (!process.env.PADSHIFT_TEST_NO_READY) win.once('ready-to-show', () => firstShow('ready'));   // (test: simulate a PC where it never comes)
  setTimeout(() => firstShow('timeout'), 2500);

  let reloads = 0;
  win.webContents.on('render-process-gone', (_e, d) => {
    log('window process gone:', d.reason, d.exitCode);
    if (d.reason === 'launch-failed' && !SANDBOX_OFF && !quitting) {
      log('window process could not start; restarting without the sandbox');
      try { fs.writeFileSync(SANDBOX_OFF_FILE, 'launch-failed'); } catch (_) { /* ignore */ }
      quitting = true;
      app.relaunch({ args: process.argv.slice(1).filter((a) => a !== '--takeover').concat('--takeover') });
      app.exit(0);
      return;
    }
    if (d.reason !== 'clean-exit' && reloads++ < 2 && !quitting) setTimeout(() => { if (win && !win.isDestroyed()) win.reload(); }, 300);
  });
  win.on('close', (e) => {
    if (!quitting && settings.keepInTray && tray) {
      e.preventDefault();
      win.hide();
    }
  });
  win.on('show', () => coreSend({ cmd: 'ui', visible: true }));
  win.on('hide', () => coreSend({ cmd: 'ui', visible: false }));
  win.on('minimize', () => coreSend({ cmd: 'ui', visible: false }));
  win.on('restore', () => coreSend({ cmd: 'ui', visible: true }));
  win.on('maximize', () => send('win:state', { maximized: true }));
  win.on('unmaximize', () => send('win:state', { maximized: false }));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

app.on('child-process-gone', (_e, d) => {
  log('helper process gone:', d.type, d.reason, d.exitCode);
  if (d.type === 'GPU' && d.reason !== 'clean-exit' && !quitting) markGpuSafe(`gpu-${d.reason}`);
});

function createTray() {
  try {
    const img = nativeImage.createFromPath(path.join(ROOT, 'assets', WIN ? 'tray.ico' : 'tray.png'));
    tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img);
    tray.setToolTip('Padshift');
    tray.on('click', () => showWindow());
    updateTrayMenu();
  } catch (e) {
    log('tray failed', e.message);
  }
}
function updateTrayMenu(labels) {
  if (!tray) return;
  const t = labels || trayLabels;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: t.open, click: showWindow },
    { type: 'separator' },
    { label: t.quit, click: () => { quitting = true; app.quit(); } },
  ]));
}
let trayLabels = { open: 'Open Padshift', quit: 'Quit Padshift' };
function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function send(channel, data) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, data);
}

// ------------------------------------------------------------------ VIIPER (virtual controllers)
let viiperProc = null;
let viiperOwned = false;

function portOpen(port) {
  return new Promise((resolve) => {
    const s = net.connect({ host: '127.0.0.1', port }, () => {
      s.destroy();
      resolve(true);
    });
    s.on('error', () => resolve(false));
    s.setTimeout(400, () => {
      s.destroy();
      resolve(false);
    });
  });
}

async function startViiper() {
  if (await portOpen(VIIPER_API)) {
    log('VIIPER already running (another app or a service); using it');
    viiperOwned = false;
    return;
  }
  if (!fs.existsSync(VIIPER)) {
    log('VIIPER not found at', VIIPER);
    return;
  }
  const args = ['server', `--api.addr=127.0.0.1:${VIIPER_API}`, `--usb.addr=127.0.0.1:${VIIPER_USB}`, '--no-tray', '--update-notify=none',
    '--log.level=info', `--log.file=${path.join(DATA, 'viiper.log')}`];
  if (!WIN) args.push('--api.auto-attach-local-client=false'); // Linux test runs: nothing attaches
  viiperProc = spawn(VIIPER, args, { windowsHide: true, stdio: 'ignore' });
  viiperOwned = true;
  viiperProc.on('exit', (code) => {
    log('VIIPER exited', code);
    viiperProc = null;
    if (!quitting) setTimeout(startViiper, 2000);
  });
  log('VIIPER started', VIIPER);
}

// ------------------------------------------------------------------ core (reads the real controllers)
let coreProc = null;
let coreBuf = '';
let coreRestarts = 0;
const stateBatch = new Map();
let batchTimer = null;

function coreSend(obj) {
  if (coreProc && coreProc.stdin.writable) coreProc.stdin.write(JSON.stringify(obj) + '\n');
}

function startCore() {
  if (!fs.existsSync(CORE)) {
    log('core not found at', CORE);
    send('core', { t: 'fatal', msg: 'padshift-core is missing' });
    return;
  }
  const args = DEMO ? ['--selftest'] : [];
  if (fs.existsSync(GCDB())) args.push('--gcdb', GCDB());
  coreProc = spawn(CORE, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  coreProc.stdout.setEncoding('utf8');
  coreProc.stdout.on('data', (chunk) => {
    coreBuf += chunk;
    let i;
    while ((i = coreBuf.indexOf('\n')) >= 0) {
      const line = coreBuf.slice(0, i);
      coreBuf = coreBuf.slice(i + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch (_) {
        continue;
      }
      onCore(msg);
    }
  });
  coreProc.stderr.on('data', (d) => log('core:', String(d).trim()));
  coreProc.on('exit', (code) => {
    log('core exited', code);
    coreProc = null;
    if (!quitting && coreRestarts++ < 20) setTimeout(startCore, 800);
  });
  coreSend({ cmd: 'viiper', host: '127.0.0.1', port: VIIPER_API });
  coreSend({ cmd: 'perf', hz: settings.perfHz });
  coreSend({ cmd: 'ps4rate', ms: settings.ps4Rate });
  coreSend({ cmd: 'ui', visible: !!(win && win.isVisible() && !win.isMinimized()), rate: 60 });
  for (const [k, d] of Object.entries(settings.devices)) if (d.cfg) coreSend({ cmd: 'config', k, cfg: d.cfg });
  coreSend({ cmd: 'hello' });
  if (DEMO) startDemo();
}

function onCore(msg) {
  if (msg.t === 'st') {
    // live state: keep only the newest per controller, deliver at screen rate
    stateBatch.set(msg.k, msg);
    if (!batchTimer) {
      batchTimer = setTimeout(() => {
        batchTimer = null;
        // nobody is looking (tray, minimized): don't wake the window up ~80 times a second while you play
        if (win && !win.isDestroyed() && win.isVisible() && !win.isMinimized()) send('core:states', [...stateBatch.values()]);
        stateBatch.clear();
      }, 12);
    }
    return;
  }
  if (msg.t === 'devices') {
    for (const d of msg.list) {
      const s = settings.devices[d.k] || (settings.devices[d.k] = {});
      s.name = d.name;
      s.type = d.type;
      s.edge = d.edge;
      s.lastSeen = Date.now();
    }
    saveSettings();
  }
  if (msg.t === 'log') log('core', msg.msg);
  send('core', msg);
}

// ------------------------------------------------------------------ demo (no hardware): two fake pads that move
let demoTimer = null;
function startDemo() {
  coreSend({ cmd: 'selftestPad', kind: 'ps5' });
  coreSend({ cmd: 'selftestPad', kind: 'xboxone' });
  coreSend({ cmd: 'selftestPad', kind: 'xbox360' });
  let t = 0;
  clearInterval(demoTimer);
  demoTimer = setInterval(() => {
    t += 1;
    const s = t / 60;
    const v = (x) => Math.round(Math.max(-1, Math.min(1, x)) * 32767);
    const trig = (x) => Math.round(x * 65535 - 32768);
    coreSend({ cmd: 'selftestInput', pad: 0, axis: 0, value: v(Math.cos(s * 1.3) * 0.8) });
    coreSend({ cmd: 'selftestInput', pad: 0, axis: 1, value: v(Math.sin(s * 1.3) * 0.8) });
    coreSend({ cmd: 'selftestInput', pad: 0, axis: 2, value: v(Math.sin(s * 0.7) * 0.4) });
    coreSend({ cmd: 'selftestInput', pad: 0, axis: 5, value: trig((Math.sin(s * 0.9) + 1) / 2) });
    coreSend({ cmd: 'selftestInput', pad: 0, axis: 4, value: trig(Math.max(0, Math.sin(s * 0.5)) * 0.6) });
    coreSend({ cmd: 'selftestInput', pad: 0, btn: 0, down: Math.floor(s * 1.5) % 4 === 0 });
    coreSend({ cmd: 'selftestInput', pad: 0, btn: 3, down: Math.floor(s * 1.5) % 5 === 2 });
    coreSend({ cmd: 'selftestInput', pad: 0, touch: [0, Math.floor(s) % 3 === 0, 0.3 + 0.2 * Math.sin(s * 2), 0.5], });
    // a gentle rocking: pitch and roll, sent as a real controller would (gyro + gravity)
    const pitch = 0.35 * Math.sin(s * 0.9), roll = 0.25 * Math.sin(s * 0.6);
    coreSend({ cmd: 'selftestInput', pad: 0, accel: [9.81 * Math.sin(roll), 9.81 * Math.cos(roll) * Math.cos(pitch), -9.81 * Math.sin(pitch)], gyro: [0.315 * Math.cos(s * 0.9), 0, 0.15 * Math.cos(s * 0.6)] });
    coreSend({ cmd: 'selftestInput', pad: 1, axis: 0, value: v(Math.sin(s * 0.8) * 0.5) });
    coreSend({ cmd: 'selftestInput', pad: 1, axis: 5, value: trig((Math.cos(s * 0.6) + 1) / 2) });
    coreSend({ cmd: 'selftestInput', pad: 1, btn: 1, down: Math.floor(s * 2) % 3 === 1 });
  }, 1000 / 60);
}

// ------------------------------------------------------------------ drivers (Windows)
const USBIP_VERSION = '0.9.8.1';
const USBIP_KEY = 'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{199505b0-b93d-4521-a8c7-897818e0205a}_is1';

function run(file, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: opts.timeout || 20000, ...opts }, (err, stdout, stderr) => {
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

function hidHideCli() {
  const pf = process.env.ProgramFiles || 'C:\\Program Files';
  const candidates = [
    path.join(pf, 'Nefarius Software Solutions', 'HidHide', 'HidHideCLI.exe'),
    path.join(pf, 'Nefarius Software Solutions', 'HidHide', 'x64', 'HidHideCLI.exe'),
    path.join(pf, 'Nefarius Software Solutions e.U', 'HidHide', 'x64', 'HidHideCLI.exe'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

async function driverStatus() {
  if (!WIN) {
    return { platform: process.platform, usbip: { ok: true, version: DEMO ? 'demo' : 'linux' }, hidhide: { ok: DEMO, version: DEMO ? 'demo' : null }, viiper: await portOpen(VIIPER_API) };
  }
  const r = await run('reg', ['query', USBIP_KEY, '/v', 'DisplayVersion', '/reg:64']);
  const m = r.stdout.match(/DisplayVersion\s+REG_SZ\s+([\d.]+)/);
  const usbipVersion = m ? m[1] : null;
  const cmp = (a, b) => {
    const x = a.split('.').map(Number);
    const y = b.split('.').map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
    return 0;
  };
  const cli = hidHideCli();
  return {
    platform: 'win32',
    usbip: { ok: !!usbipVersion && cmp(usbipVersion, USBIP_VERSION) >= 0, version: usbipVersion, wanted: USBIP_VERSION },
    hidhide: { ok: !!cli, version: cli ? 'installed' : null },
    viiper: await portOpen(VIIPER_API),
  };
}

const INSTALL_PS1 = String.raw`
param([string]$Result, [string]$Usbip, [string]$HidHide, [string]$Dir)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$ProgressPreference = 'SilentlyContinue'
$reboot = $false
function Save($o) { $o | ConvertTo-Json -Compress | Set-Content -LiteralPath $Result -Encoding UTF8 }
function Check-Signed($file, $who) {
  $s = Get-AuthenticodeSignature -LiteralPath $file
  if ($s.Status -ne 'Valid') { throw "$who installer is not properly signed ($($s.Status))" }
}
# the copy inside Padshift's folder, if it is there and exactly the expected file
function Bundled($name, $sha) {
  if (-not $Dir) { return $null }
  $f = Join-Path $Dir $name
  if (-not (Test-Path -LiteralPath $f)) { return $null }
  if ((Get-FileHash -LiteralPath $f -Algorithm SHA256).Hash -ne $sha) { return $null }
  return $f
}
try {
  if ($Usbip -eq '1') {
    $ver = '${USBIP_VERSION}'
    $f = Bundled "USBip-$ver-x64.exe" '${USBIP_SHA256}'
    $tmp = $false
    if (-not $f) {
      $f = Join-Path $env:TEMP "padshift-usbip-win2-$ver.exe"
      Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/vadimgrn/usbip-win2/releases/download/v.$ver/USBip-$ver-x64.exe" -OutFile $f
      $tmp = $true
    }
    Check-Signed $f 'usbip-win2'
    $p = Start-Process -FilePath $f -ArgumentList '/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART' -Wait -PassThru
    if ($p.ExitCode -eq 3010) { $reboot = $true } elseif ($p.ExitCode -ne 0) { throw "usbip-win2 setup ended with code $($p.ExitCode)" }
    if ($tmp) { Remove-Item -LiteralPath $f -ErrorAction SilentlyContinue }
  }
  if ($HidHide -eq '1') {
    $done = $false
    $f = Bundled '${HIDHIDE_FILE}' '${HIDHIDE_SHA256}'
    if ($f) {
      Check-Signed $f 'HidHide'
      $p = Start-Process -FilePath $f -ArgumentList '/exenoui','/qn','/norestart' -Wait -PassThru
      if ($p.ExitCode -eq 3010) { $reboot = $true; $done = $true } elseif ($p.ExitCode -eq 0) { $done = $true } else { throw "HidHide setup ended with code $($p.ExitCode)" }
    }
    $wg = Get-Command winget -ErrorAction SilentlyContinue
    if ($wg -and -not $done) {
      $p = Start-Process -FilePath $wg.Source -ArgumentList 'install','--id','Nefarius.HidHide','-e','--silent','--accept-package-agreements','--accept-source-agreements','--disable-interactivity' -Wait -PassThru -WindowStyle Hidden
      if ($p.ExitCode -eq 0 -or $p.ExitCode -eq -1978335189 -or $p.ExitCode -eq 3010) { $done = $true; if ($p.ExitCode -eq 3010) { $reboot = $true } }
    }
    if (-not $done) {
      $rel = Invoke-RestMethod -UseBasicParsing -Uri 'https://api.github.com/repos/nefarius/HidHide/releases/latest' -Headers @{ 'User-Agent' = 'Padshift' }
      $a = $rel.assets | Where-Object { $_.name -match '\.msi$' -and $_.name -notmatch 'arm64' } | Select-Object -First 1
      if (-not $a) { $a = $rel.assets | Where-Object { $_.name -match 'x64' -and $_.name -match '\.exe$' } | Select-Object -First 1 }
      if (-not $a) { throw 'could not find the HidHide installer' }
      $f = Join-Path $env:TEMP $a.name
      Invoke-WebRequest -UseBasicParsing -Uri $a.browser_download_url -OutFile $f
      Check-Signed $f 'HidHide'
      if ($f -match '\.msi$') { $p = Start-Process msiexec.exe -ArgumentList '/i', ('"' + $f + '"'), '/qn', '/norestart' -Wait -PassThru }
      else { $p = Start-Process -FilePath $f -ArgumentList '/exenoui','/qn','/norestart' -Wait -PassThru }
      if ($p.ExitCode -eq 3010) { $reboot = $true } elseif ($p.ExitCode -ne 0) { throw "HidHide setup ended with code $($p.ExitCode)" }
      Remove-Item -LiteralPath $f -ErrorAction SilentlyContinue
    }
  }
  Save @{ ok = $true; reboot = $reboot }
} catch {
  Save @{ ok = $false; error = $_.Exception.Message; reboot = $reboot }
}
`;

async function runElevatedPs(scriptText, args, timeoutMs) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'padshift-'));
  const ps1 = path.join(dir, 'task.ps1');
  const result = path.join(dir, 'result.json');
  fs.writeFileSync(ps1, '\ufeff' + scriptText, 'utf8');
  const inner = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', ps1, '-Result', result, ...args]
    .map((a) => `'${String(a).replace(/'/g, "''")}'`).join(',');
  // one Windows "allow changes?" prompt for the whole job
  const outer = `try { Start-Process -FilePath powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList ${inner}; exit 0 } catch { exit 1223 }`;
  const r = await run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', outer], { timeout: timeoutMs || 15 * 60 * 1000 });
  let out = null;
  try {
    out = JSON.parse(fs.readFileSync(result, 'utf8').replace(/^\ufeff/, ''));
  } catch (_) {
    out = { ok: false, error: r.code === 1223 ? 'cancelled' : 'no result' };
  }
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { /* ignore */ }
  return out;
}

async function installDrivers(which) {
  if (!WIN) {
    await new Promise((r) => setTimeout(r, 1500));
    return { ok: true, reboot: false, demo: true };
  }
  const st = await driverStatus();
  const needUsbip = which.usbip !== false && !st.usbip.ok;
  const needHid = which.hidhide !== false && !st.hidhide.ok;
  if (!needUsbip && !needHid) return { ok: true, reboot: false };
  send('drivers:progress', { step: 'elevate' });
  const res = await runElevatedPs(INSTALL_PS1, ['-Usbip', needUsbip ? '1' : '0', '-HidHide', needHid ? '1' : '0', '-Dir', DRIVERS_DIR]);
  log('driver install', res);
  return res;
}

// HidHide: hide a real controller from games (our core stays allowed to see it)
function instanceFromPath(p) {
  // \\?\HID#VID_054C&PID_0CE6&MI_03#7&2d0d5a5c&0&0000#{4d1e55b2-...}  ->  HID\VID_054C&PID_0CE6&MI_03\7&2D0D5A5C&0&0000
  if (!p || !/^\\\\\?\\hid#/i.test(p)) return null;
  let s = p.slice(4);
  s = s.replace(/#\{[0-9a-f-]+\}$/i, '');
  return s.replace(/#/g, '\\').toUpperCase();
}

async function setHidden(key, devPath, hide) {
  if (!WIN) {
    if (hide) settings.hidden[key] = devPath || 'demo';
    else delete settings.hidden[key];
    saveSettings();
    return { ok: true, demo: true };
  }
  const cli = hidHideCli();
  if (!cli) return { ok: false, error: 'hidhide-missing' };
  const inst = hide ? instanceFromPath(devPath) : settings.hidden[key];
  if (!inst) return { ok: false, error: 'not-hideable' };
  const coreExe = CORE;
  const lines = hide
    ? [`& '${cli}' --app-reg '${coreExe}'`, `& '${cli}' --dev-hide '${inst}'`, `& '${cli}' --cloak-on`]
    : [`& '${cli}' --dev-unhide '${inst}'`];
  const script = `param([string]$Result)\ntry {\n${lines.join('\n')}\n@{ ok = $true } | ConvertTo-Json -Compress | Set-Content -LiteralPath $Result\n} catch { @{ ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress | Set-Content -LiteralPath $Result }\n`;
  const res = await runElevatedPs(script, [], 60000);
  if (res.ok) {
    if (hide) settings.hidden[key] = inst;
    else delete settings.hidden[key];
    saveSettings();
  }
  return res;
}

// ------------------------------------------------------------------ Windows controller check
// What Windows itself knows about controllers: Device Manager entries (including ones with no
// driver or a fault), and what HidHide hides. Read-only, no admin rights needed.
const WINCHECK_PS1 = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$vendors = @('045E','054C','057E','0E6F','24C6','0F0D','046D','0079','2DC8','1532','0738','20D6','044F','11C0','0583','0810','2563','1949','28DE','3537','2F24','146B','1BAD','12AB','0E8F','15E4','162E','1689','1430','25F0','2C22','3285','0C12','16D0','0955','413D','2E24','33DF','081F','11FF','1038','0B05','2508','2B3E')
$want = '(?i)controller|gamepad|game pad|joystick|xbox|dualsense|dualshock|xinput|game controller|pro controller'
$skip = @('Mouse','Keyboard','AudioEndpoint','MEDIA','Camera','Image','Net','Bluetooth','Printer','DiskDrive','Volume','WPD','SoftwareDevice','Monitor','Display')
$list = @()
foreach ($d in (Get-PnpDevice -PresentOnly)) {
  $id = [string]$d.InstanceId
  if ($id -notmatch '^(USB|HID|BTHENUM|BTHLEDEVICE|BTHLE|SWD\\XINPUT|ROOT\\XNA)') { continue }
  $cls = [string]$d.Class
  if ($skip -contains $cls) { continue }
  $name = [string]$d.FriendlyName
  $v = ''; $p = ''
  if ($id -match 'VID_([0-9A-Fa-f]{4})') { $v = $Matches[1].ToUpper() }
  if ($id -match 'PID_([0-9A-Fa-f]{4})') { $p = $Matches[1].ToUpper() }
  $code = [int]$d.ConfigManagerErrorCode
  $xbox = @('XnaComposite','XboxComposite','XInputClass') -contains $cls
  $named = $name -match $want
  $known = $v -and ($vendors -contains $v)
  $noDriver = (-not $cls) -or $code -eq 28
  if ($xbox -or $named -or ($known -and $cls -ne 'HIDClass') -or ($code -ne 0 -and $id -match '^USB') -or ($noDriver -and $id -match '^(USB|HID)')) {
    $list += [pscustomobject]@{ name = $name; cls = $cls; status = [string]$d.Status; code = $code; id = $id; vid = $v; pid = $p; xbox = $xbox }
  }
}
$hh = $null
$k = 'HKLM:\SYSTEM\CurrentControlSet\Services\HidHide\Parameters'
if (Test-Path $k) {
  $hh = @{}
  $props = Get-ItemProperty -Path $k
  foreach ($n in $props.PSObject.Properties) {
    if ($n.Name -like 'PS*') { continue }
    $hh[$n.Name] = @($n.Value | ForEach-Object { [string]$_ })
  }
}
@{ ok = $true; devices = @($list); hidhide = $hh; os = [string][Environment]::OSVersion.Version } | ConvertTo-Json -Depth 5 -Compress
`;

const WINCHECK_DEMO = {
  ok: true,
  demo: true,
  os: 'demo',
  devices: [
    { name: 'Xbox 360 Controller for Windows', cls: 'XnaComposite', status: 'OK', code: 0, id: 'USB\\VID_045E&PID_028E\\DEMO1', vid: '045E', pid: '028E', xbox: true },
    { name: 'Controller', cls: '', status: 'Error', code: 28, id: 'USB\\VID_0E6F&PID_0213\\DEMO2', vid: '0E6F', pid: '0213', xbox: false },
    { name: 'Unknown USB Device (Device Descriptor Request Failed)', cls: 'USB', status: 'Error', code: 43, id: 'USB\\VID_0000&PID_0002\\DEMO3', vid: '0000', pid: '0002', xbox: false },
  ],
  hidhide: { BlacklistedDevices: ['HID\\VID_054C&PID_0CE6&MI_03\\7&DEMO&0&0000'], WhitelistedApplications: ['\\Device\\HarddiskVolume3\\Old\\Padshift\\resources\\bin\\padshift-core.exe'], Active: ['1'] },
};

async function windowsCheck() {
  const core = { path: CORE };
  if (!WIN) return DEMO ? { ...WINCHECK_DEMO, core } : { ok: false, unsupported: true, core };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'padshift-'));
  const ps1 = path.join(dir, 'check.ps1');
  try {
    fs.writeFileSync(ps1, '\ufeff' + WINCHECK_PS1, 'utf8');
    const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', ps1], { timeout: 45000, maxBuffer: 8 * 1024 * 1024 });
    const line = r.stdout.trim().split(/\r?\n/).filter((l) => l.startsWith('{')).pop();
    if (!line) return { ok: false, error: (r.stderr || 'no output').slice(0, 300), core };
    const out = JSON.parse(line);
    out.core = core;
    return out;
  } catch (e) {
    return { ok: false, error: String(e.message || e).slice(0, 300), core };
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { /* ignore */ }
  }
}

// HidHide fixes the check can offer: allow this copy of the engine, or show a hidden device again
async function hidHideFix(what, inst) {
  if (!WIN) return { ok: true, demo: true };
  const cli = hidHideCli();
  if (!cli) return { ok: false, error: 'hidhide-missing' };
  let line;
  if (what === 'allow') line = `& '${cli}' --app-reg '${CORE.replace(/'/g, "''")}'`;
  else if (what === 'unhide' && typeof inst === 'string' && /^[A-Z0-9_\\&.#{}-]+$/i.test(inst)) line = `& '${cli}' --dev-unhide '${inst}'`;
  else return { ok: false, error: 'bad request' };
  const script = `param([string]$Result)\ntry {\n${line}\n@{ ok = $true } | ConvertTo-Json -Compress | Set-Content -LiteralPath $Result\n} catch { @{ ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress | Set-Content -LiteralPath $Result }\n`;
  const res = await runElevatedPs(script, [], 60000);
  if (res.ok && what === 'unhide') {
    for (const [k, v] of Object.entries(settings.hidden)) if (String(v).toUpperCase() === inst.toUpperCase()) delete settings.hidden[k];
    saveSettings();
  }
  log('hidhide fix', what, res);
  return res;
}

// ------------------------------------------------------------------ IPC
function publicSettings() {
  return { ...settings };
}

// controller pictures + their registry (read here: the window itself has no file access)
let artCache = null;
ipcMain.handle('art:load', () => {
  if (artCache) return artCache;
  const out = { manifest: null, svgs: {} };
  try {
    out.manifest = JSON.parse(fs.readFileSync(path.join(ART_DIR, 'manifest.json'), 'utf8'));
    for (const [id, sk] of Object.entries(out.manifest.skins || {})) {
      if (!/^[a-z0-9-]+\.svg$/.test(sk.file || '')) continue;
      try {
        out.svgs[id] = fs.readFileSync(path.join(ART_DIR, sk.file), 'utf8');
      } catch (e) {
        log('controller picture missing', sk.file);
      }
    }
  } catch (e) {
    log('controller manifest failed', e.message);
  }
  artCache = out;
  return out;
});

// a controller's 3D model (made in Blender) + its face picture, for the optional 3D view
ipcMain.handle('art:model', (e, id) => {
  if (typeof id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(id)) return null;
  try {
    const dir = path.join(ART_DIR, '3d');
    // the model carries its own textures inside the .glb
    return { glb: fs.readFileSync(path.join(dir, `${id}.glb`)) };
  } catch (err) {
    return null;   // no model for this one: the 3D view builds one from the picture instead
  }
});

// "Hi, Jake": the first name of the Windows account (never leaves this PC)
let greetCache = null;
function cleanName(n) {
  const first = String(n || '').trim().split(/[\s._@-]+/)[0] || '';
  const letters = first.replace(/[^\p{L}]/gu, '');
  if (letters.length < 2 || letters.length > 20) return '';
  if (/^(user|users|admin|administrator|owner|pc|guest|default|root|home|desktop|laptop|windows|microsoft|player)$/i.test(letters)) return '';
  return letters[0].toLocaleUpperCase() + letters.slice(1);
}
async function greetingName() {
  if (greetCache !== null) return greetCache;
  let name = '';
  if (DEMO) name = 'Sam';
  else if (WIN) {
    // the account's full name (local or Microsoft account), else its user name
    const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      "[Console]::OutputEncoding=[Text.Encoding]::UTF8; try { ([adsi]('WinNT://' + $env:COMPUTERNAME + '/' + $env:USERNAME + ',user')).FullName } catch { '' }"], { timeout: 6000 });
    name = cleanName(r.stdout.trim()) || cleanName(process.env.USERNAME);
  } else {
    try { name = cleanName(os.userInfo().username); } catch (_) { name = ''; }
  }
  greetCache = name;
  return name;
}
// The window never waits for the name lookup (on Windows it starts PowerShell, which can take a
// second or two). It opens with the name found last time, or the plain user name, and the full name
// is sent over when it arrives; the intro only shows the name after "Hello", so it lands in time.
let greetPromise = null;
function greetingSoon(waitMs = 150) {
  if (!greetPromise) {
    greetPromise = greetingName();
    greetPromise.then((name) => {
      if (name && name !== settings.greetName) {
        settings.greetName = name;
        saveSettings();
        send('greet', name);
      }
    });
  }
  const quick = settings.greetName || (WIN && !DEMO ? cleanName(process.env.USERNAME) : '');
  return Promise.race([greetPromise, new Promise((r) => setTimeout(() => r(quick), waitMs))]);
}

ipcMain.handle('app:greet', () => greetingSoon(1200));

// the driver check is started before the window loads, so the first screen does not wait for it
let driversEarly = null;
function takeEarlyDrivers() {
  const p = driversEarly || driverStatus();
  driversEarly = null;
  return p;
}
ipcMain.handle('app:init', async () => ({
  greet: settings.welcomeDone ? '' : await greetingSoon(),
  settings: publicSettings(),
  platform: process.platform,
  demo: DEMO,
  version: app.getVersion(),
  osLang: (app.getPreferredSystemLanguages && app.getPreferredSystemLanguages()[0]) || app.getLocale(),
  dark: nativeTheme.shouldUseDarkColors,
  drivers: await takeEarlyDrivers(),
  update: updatePublic(),
  updated: lastUpdateResult,
}));
ipcMain.handle('settings:set', (_e, patch) => {
  for (const [k, v] of Object.entries(patch || {})) {
    if (!(k in DEFAULTS)) continue;
    settings[k] = v;
  }
  if (patch && patch.welcomeDone === true) settings.tourSeen = TOUR;
  if ('perfHz' in patch) coreSend({ cmd: 'perf', hz: settings.perfHz });
  if ('ps4Rate' in patch) coreSend({ cmd: 'ps4rate', ms: settings.ps4Rate });
  if ('theme' in patch && win && THEMES[settings.theme]) win.setBackgroundColor(THEMES[settings.theme]);
  if ('autostart' in patch && app.isPackaged) app.setLoginItemSettings({ openAtLogin: !!settings.autostart, args: ['--hidden'] });
  saveSettings();
  return publicSettings();
});
ipcMain.handle('device:config', (_e, { key, cfg }) => {
  const d = settings.devices[key] || (settings.devices[key] = {});
  d.cfg = cfg;
  saveSettings();
  coreSend({ cmd: 'config', k: key, cfg });
  return true;
});
ipcMain.handle('device:rename', (_e, { key, nick }) => {
  const d = settings.devices[key] || (settings.devices[key] = {});
  d.nick = nick || null;
  saveSettings();
  return true;
});
ipcMain.handle('device:forget', (_e, { key }) => {
  delete settings.devices[key];
  saveSettings();
  return true;
});
ipcMain.on('core:send', (_e, msg) => {
  if (msg && typeof msg.cmd === 'string' && ['rumbleTest', 'trigTest', 'trigRestore', 'list', 'raw', 'unignore', 'generic'].includes(msg.cmd)) coreSend(msg);
});
ipcMain.handle('check:windows', () => windowsCheck());
ipcMain.handle('check:hidhide', (_e, { what, inst }) => hidHideFix(what, inst));
ipcMain.handle('open:devmgmt', () => {
  if (!WIN) return false;
  try {
    const c = spawn('mmc.exe', ['devmgmt.msc'], { detached: true, stdio: 'ignore' });
    c.on('error', (e) => log('device manager', e.message));
    c.unref();
    return true;
  } catch (e) {
    return false;
  }
});
ipcMain.handle('drivers:status', () => driverStatus());
ipcMain.handle('drivers:install', (_e, which) => installDrivers(which || {}));
ipcMain.handle('device:hide', (_e, { key, path: p, hide }) => setHidden(key, p, hide));
ipcMain.handle('wallpaper:pick', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  const src = r.filePaths[0];
  const ext = path.extname(src).toLowerCase();
  const dest = path.join(DATA, `wallpaper${ext}`);
  fs.copyFileSync(src, dest);
  const data = fs.readFileSync(dest);
  const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  settings.customWallpaper = `data:${mime};base64,${data.toString('base64')}`;
  settings.wallpaper = 'custom';
  saveSettings();
  return settings.customWallpaper;
});
ipcMain.handle('tray:labels', (_e, labels) => {
  trayLabels = { ...trayLabels, ...labels };
  updateTrayMenu();
  return true;
});
ipcMain.on('win', (_e, what) => {
  if (!win) return;
  if (what === 'min') win.minimize();
  else if (what === 'max') (win.isMaximized() ? win.unmaximize() : win.maximize());
  else if (what === 'close') win.close();
});
ipcMain.handle('open:logs', () => shell.openPath(DATA));
ipcMain.handle('open:url', async (_e, url) => {
  if (!/^https:\/\/(github\.com|learn\.microsoft\.com|ko-fi\.com)\//.test(String(url))) return false;
  try { await shell.openExternal(url); return true; } catch (e) { log('open link failed:', e.message); }
  // some PCs refuse the normal way (a broken default browser setting): let Windows open it instead
  if (WIN) {
    try { spawn('explorer.exe', [url], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); return true; } catch (e) { log('open link with explorer failed:', e.message); }
  }
  return false;
});

// ------------------------------------------------------------------ lifecycle
app.on('second-instance', (_e, _argv, _cwd, other) => {
  if (other && other.version && other.exe && other.exe !== process.execPath && cmpVer(String(other.version), app.getVersion()) > 0) {
    log('a newer Padshift', other.version, 'was started from', other.exe, '- handing over to it');
    quitting = true;
    app.relaunch({ execPath: other.exe, args: (other.args || []).filter((a) => a !== '--hidden') });
    app.quit();
    return;
  }
  showWindow();
});

// ------------------------------------------------------------------ updates
// For now updates come from a folder on this PC: put a newer Padshift zip in
// Documents\Padshift Updates and the window offers "Restart and update". Nothing installs by itself.
const UPDATE_DIR = process.env.PADSHIFT_UPDATE_DIR || path.join(app.getPath('documents'), 'Padshift Updates');
const UPDATE_RESULT = path.join(DATA, 'update-result.json');
const UPDATE_PENDING = path.join(DATA, 'update-pending.json');   // written just before closing for an update
const UPD_PLATFORM = WIN ? 'win32-x64' : `${process.platform}-x64`;
const PS_EXE = WIN ? 'powershell.exe' : (process.env.PADSHIFT_PWSH || 'pwsh');
let updateFound = null;      // { version, file }
let updateState = 'none';    // none | ready | preparing | failed
let updateError = '';        // why the last install failed (shown until it works)
let updateTimer = null;

function cmpVer(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}
// read one small file out of a zip without unpacking it (a half-downloaded zip just reads as nothing)
function zipEntry(file, wanted) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    if (size < 22) return null;
    const tailLen = Math.min(size, 65557);
    const tail = Buffer.alloc(tailLen);
    fs.readSync(fd, tail, 0, tailLen, size - tailLen);
    let eocd = -1;
    for (let i = tailLen - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) return null;
    const count = tail.readUInt16LE(eocd + 10);
    const cdSize = tail.readUInt32LE(eocd + 12);
    const cdOff = tail.readUInt32LE(eocd + 16);
    if (cdSize > 16 * 1024 * 1024 || cdOff + cdSize > size) return null;
    const cd = Buffer.alloc(cdSize);
    fs.readSync(fd, cd, 0, cdSize, cdOff);
    let p = 0;
    for (let n = 0; n < count && p + 46 <= cd.length; n++) {
      if (cd.readUInt32LE(p) !== 0x02014b50) return null;
      const method = cd.readUInt16LE(p + 10);
      const csize = cd.readUInt32LE(p + 20);
      const usize = cd.readUInt32LE(p + 24);
      const nl = cd.readUInt16LE(p + 28);
      const xl = cd.readUInt16LE(p + 30);
      const cl = cd.readUInt16LE(p + 32);
      const loff = cd.readUInt32LE(p + 42);
      const name = cd.toString('utf8', p + 46, p + 46 + nl).replace(/\\/g, '/');
      if (name === wanted) {
        if (usize > 65536 || csize > 65536) return null;
        const lh = Buffer.alloc(30);
        fs.readSync(fd, lh, 0, 30, loff);
        if (lh.readUInt32LE(0) !== 0x04034b50) return null;
        const start = loff + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28);
        const data = Buffer.alloc(csize);
        fs.readSync(fd, data, 0, csize, start);
        if (method === 0) return data;
        if (method === 8) return require('zlib').inflateRawSync(data);
        return null;
      }
      p += 46 + nl + xl + cl;
    }
    return null;
  } finally {
    fs.closeSync(fd);
  }
}
function updatePublic() {
  return { state: updateState, version: updateFound ? updateFound.version : null, dir: UPDATE_DIR, auto: settings.autoUpdate !== false, online: !!UPDATE_FEED, dl: dlState, error: updateState === 'failed' ? updateError : undefined, repo: UPDATE_REPO_OK ? UPDATE_REPO : null };
}

// ------------------------------------------------------------------ online updates
// The newest GitHub release of the updates repository (package.json "padshift.updateRepo"). Its zip
// is downloaded in the background into the updates folder, but only kept when it matches the
// SHA-256 published next to it; from there the folder logic above takes over.
const UPDATE_REPO = (() => { try { return (require(path.join(ROOT, 'package.json')).padshift || {}).updateRepo || ''; } catch (_) { return ''; } })();
const UPDATE_REPO_OK = /^[\w.-]+\/[\w.-]+$/.test(UPDATE_REPO);
const UPDATE_FEED = process.env.PADSHIFT_UPDATE_FEED || (/^[\w.-]+\/[\w.-]+$/.test(UPDATE_REPO) ? `https://api.github.com/repos/${UPDATE_REPO}/releases/latest` : '');
const DL_HOSTS = ['api.github.com', 'github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com'];
let dlState = null;          // null | { version, pct } while downloading
let onlineTimer = null;
function feedUrlOk(u) {
  try {
    const x = new URL(u);
    if (process.env.PADSHIFT_UPDATE_FEED) return x.protocol === 'https:' || x.hostname === '127.0.0.1';   // test feeds
    return x.protocol === 'https:' && DL_HOSTS.includes(x.hostname);
  } catch (_) { return false; }
}
async function fetchOk(u, opts) {
  if (!feedUrlOk(u)) throw new Error(`host not allowed: ${u}`);
  const { net: enet } = require('electron');
  const res = await enet.fetch(u, { headers: { 'User-Agent': 'Padshift-Updater', Accept: 'application/vnd.github+json, application/octet-stream, */*' }, ...opts });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (!feedUrlOk(res.url || u)) throw new Error(`redirected to a host that is not allowed: ${res.url}`);
  return res;
}
async function checkOnline(force) {
  if (!UPDATE_FEED || (!force && settings.autoUpdate === false) || dlState || updateState === 'preparing') return;
  let part = '';
  try {
    const rel = await (await fetchOk(UPDATE_FEED)).json();
    const plat = WIN ? 'Windows-x64' : 'Linux-x64';
    const re = new RegExp(`^Padshift-(\\d+\\.\\d+\\.\\d+)-${plat}\\.zip$`);
    const zip = (rel.assets || []).find((a) => re.test(a.name || ''));
    if (!zip) return;
    const version = zip.name.match(re)[1];
    if (cmpVer(version, app.getVersion()) <= 0) return;
    if (updateFound && cmpVer(updateFound.version, version) >= 0) return;   // already here
    const sumAsset = (rel.assets || []).find((a) => a.name === `${zip.name}.sha256`);
    if (!sumAsset) { log('online update', version, 'has no .sha256 next to it; not downloading'); return; }
    const want = ((await (await fetchOk(sumAsset.browser_download_url)).text()).match(/[a-f0-9]{64}/i) || [''])[0].toLowerCase();
    if (!want) return;
    fs.mkdirSync(UPDATE_DIR, { recursive: true });
    const final = path.join(UPDATE_DIR, zip.name);
    part = `${final}.part`;
    dlState = { version, pct: 0 };
    send('update', updatePublic());
    log('online update', version, 'downloading');
    const res = await fetchOk(zip.browser_download_url);
    const total = Number(res.headers.get('content-length')) || zip.size || 0;
    const hash = require('crypto').createHash('sha256');
    const out = fs.createWriteStream(part);
    let got = 0;
    let lastPct = -1;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const buf = Buffer.from(value);
      hash.update(buf);
      got += buf.length;
      if (!out.write(buf)) await new Promise((r) => out.once('drain', r));
      const pct = total ? Math.floor((got / total) * 100) : 0;
      if (pct !== lastPct && pct % 5 === 0) { lastPct = pct; dlState = { version, pct }; send('update', updatePublic()); }
    }
    await new Promise((r, j) => out.end((e) => (e ? j(e) : r())));
    const gotSum = hash.digest('hex');
    if (gotSum !== want) {
      fs.rmSync(part, { force: true });
      throw new Error(`checksum mismatch (${gotSum.slice(0, 12)} vs ${want.slice(0, 12)})`);
    }
    fs.renameSync(part, final);
    log('online update', version, 'downloaded and verified');
  } catch (e) {
    if (part) { try { fs.rmSync(part, { force: true }); } catch (_) {} }
    log('online update check failed:', e.message);
  } finally {
    dlState = null;
    scanUpdates();
    send('update', updatePublic());
  }
}
function startOnlineChecks() {
  if (!UPDATE_FEED) return;
  clearTimeout(onlineTimer);
  const loop = async () => {
    await checkOnline();
    onlineTimer = setTimeout(loop, 6 * 60 * 60 * 1000);
  };
  onlineTimer = setTimeout(loop, process.env.PADSHIFT_UPDATE_FEED ? 1500 : 30 * 1000);
}
// an update waiting at start installs by itself (once per version, so a failed one can't loop)
function autoApplyAtStart() {
  if (settings.autoUpdate === false || !app.isPackaged || !updateFound || updateState !== 'ready') return;
  if (settings.autoTried === updateFound.version) return;
  settings.autoTried = updateFound.version;
  saveSettings();
  log('update', updateFound.version, 'installing by itself at start');
  applyUpdate();
}
function scanUpdates() {
  if (updateState === 'preparing') return;
  let best = null;
  try {
    for (const f of fs.readdirSync(UPDATE_DIR)) {
      if (!/\.zip$/i.test(f)) continue;
      const full = path.join(UPDATE_DIR, f);
      try {
        const buf = zipEntry(full, 'Padshift/version-info.json');
        if (!buf) continue;
        const info = JSON.parse(buf.toString('utf8'));
        if (info.app !== 'Padshift' || info.platform !== UPD_PLATFORM || !/^\d+\.\d+\.\d+$/.test(String(info.version))) continue;
        if (cmpVer(info.version, app.getVersion()) > 0 && (!best || cmpVer(info.version, best.version) > 0)) best = { version: info.version, file: full };
      } catch (_) { /* not a Padshift zip, or still downloading */ }
    }
  } catch (_) { /* no folder yet */ }
  const was = updateFound ? updateFound.version : null;
  updateFound = best;
  if (best && best.version !== was) {
    updateState = 'ready';
    log('update found', best.version, best.file);
    send('update', updatePublic());
  } else if (!best && was) {
    updateState = 'none';
    send('update', updatePublic());
  }
}
function startUpdateWatch() {
  try { fs.mkdirSync(UPDATE_DIR, { recursive: true }); } catch (_) { /* read-only Documents: just no updates */ }
  scanUpdates();
  // the last install did not work: say so (with the reason) instead of simply offering it again
  const r = lastUpdateResult;
  if (r && !r.ok && updateFound && updateFound.version === r.version) {
    updateState = 'failed';
    updateError = r.error || 'files-in-use';
    send('update', updatePublic());
  }
  clearInterval(updateTimer);
  updateTimer = setInterval(scanUpdates, 15000);
  try {
    let t = null;
    fs.watch(UPDATE_DIR, () => { clearTimeout(t); t = setTimeout(scanUpdates, 1500); });
  } catch (_) { /* the timer still checks */ }
}
// unpack while Padshift still runs (so a broken zip never closes the app), then a small helper
// waits for Padshift to close, copies the new files over this folder and opens the new version
const UPDATE_EXTRACT_PS1 = String.raw`
param([string]$Zip, [string]$Out)
$ErrorActionPreference = 'Stop'
try {
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  if (Test-Path -LiteralPath $Out) { Remove-Item -LiteralPath $Out -Recurse -Force }
  [IO.Compression.ZipFile]::ExtractToDirectory($Zip, $Out)
  'ok'
} catch { 'error: ' + $_.Exception.Message }
`;
const UPDATE_APPLY_PS1 = String.raw`
param([int]$AppPid, [string]$Src, [string]$Dst, [string]$Exe, [string]$Result, [string]$Zip, [string]$Version, [string]$Stage, [string]$Hidden = '0')
$ErrorActionPreference = 'Continue'
$Log = Join-Path (Split-Path -Parent $Result) 'update-log.txt'
function L($m) { try { Add-Content -LiteralPath $Log -Value ('[' + (Get-Date -Format s) + '] ' + $m) -Encoding UTF8 } catch {} }
function Done($ok, $err) {
  try { @{ ok = $ok; version = $Version; error = $err } | ConvertTo-Json | Set-Content -LiteralPath $Result -Encoding UTF8 } catch { L ('result: ' + $_.Exception.Message) }
}
# only Padshift's own programs inside this exact folder: never a different folder whose name starts
# the same ("Padshift 2"), and never other apps when Padshift sits on the Desktop or a drive root
$Sep = [IO.Path]::DirectorySeparatorChar
$DstP = $Dst.TrimEnd($Sep) + $Sep
$Names = @(Get-ChildItem -LiteralPath $Src -Recurse -File -Filter '*.exe' -ErrorAction SilentlyContinue | ForEach-Object { $_.Name.ToLowerInvariant() })
$Names += (Split-Path -Leaf $Exe).ToLowerInvariant()
function Busy { @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($DstP, [StringComparison]::OrdinalIgnoreCase) -and ($Names -contains ([IO.Path]::GetFileName($_.Path).ToLowerInvariant())) }) }
function Installed { try { (Get-Content -LiteralPath (Join-Path $Dst 'version-info.json') -Raw | ConvertFrom-Json).version } catch { '' } }
L ('installing ' + $Version + ' into ' + $Dst)
try { Wait-Process -Id $AppPid -Timeout 60 -ErrorAction SilentlyContinue } catch {}
# Padshift's helpers (the core, VIIPER, Electron's own processes) close with it: wait for them,
# then end whatever from this folder is still running, so no file is held open
for ($i = 0; $i -lt 30; $i++) { if ((Busy).Count -eq 0) { break }; Start-Sleep -Milliseconds 500 }
$left = Busy
if ($left.Count -gt 0) {
  L ('still running, ending: ' + (($left | ForEach-Object { $_.ProcessName + ' ' + $_.Id }) -join ', '))
  $left | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 2
}
$ok = $false; $err = ''
# robocopy (part of Windows) waits and retries a file that is briefly in use; 0-7 means it worked
$rc = -1
try { & robocopy.exe $Src $Dst /E /R:10 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null; $rc = $LASTEXITCODE } catch { L ('robocopy not available: ' + $_.Exception.Message) }
L ('robocopy exit ' + $rc)
if ($rc -ge 0 -and $rc -lt 8) { $ok = $true }
else {
  for ($try = 0; $try -lt 6 -and -not $ok; $try++) {
    try { Copy-Item -Path (Join-Path $Src '*') -Destination $Dst -Recurse -Force -ErrorAction Stop; $ok = $true }
    catch { $err = $_.Exception.Message; L ('copy: ' + $err); Start-Sleep -Seconds 1 }
  }
}
# only call it installed when the folder really has the new version now
$now = Installed
if ($ok -and $now -ne $Version) { $ok = $false; $err = 'files-in-use' }
if (-not $ok -and -not $err) { $err = 'files-in-use' }
L ('installed version now ' + $now + ', ok=' + $ok + ' ' + $err)
if ($ok) {
  try {
    $done = Join-Path (Split-Path -Parent $Zip) 'Installed'
    New-Item -ItemType Directory -Force -Path $done | Out-Null
    Move-Item -LiteralPath $Zip -Destination (Join-Path $done (Split-Path -Leaf $Zip)) -Force
  } catch { L ('move zip: ' + $_.Exception.Message) }
}
Done $ok $err
try { Remove-Item -LiteralPath $Stage -Recurse -Force -ErrorAction SilentlyContinue } catch {}
# .NET starts the exe by its exact path, so folder names with [ ] or other odd characters are fine
$psi = New-Object Diagnostics.ProcessStartInfo
$psi.FileName = $Exe
$psi.Arguments = $(if ($Hidden -eq '1') { '--updated --hidden' } else { '--updated' })
$psi.WorkingDirectory = $Dst
$psi.UseShellExecute = $false
try { [Diagnostics.Process]::Start($psi) | Out-Null; L 'reopened Padshift' }
catch {
  L ('reopen: ' + $_.Exception.Message)
  try { if ($Hidden -eq '1') { Start-Process -FilePath $Exe -ArgumentList '--updated','--hidden' } else { Start-Process -FilePath $Exe -ArgumentList '--updated' }; L 'reopened Padshift' } catch { L ('reopen: ' + $_.Exception.Message) }
}
`;
async function applyUpdate() {
  if (!updateFound || updateState === 'preparing') return { ok: false, error: 'none' };
  if (!app.isPackaged) return { ok: false, error: 'dev' };
  // Padshift has to be able to write into its own folder (not true inside Program Files, for example)
  const dstDir = path.dirname(process.execPath);
  try {
    const probe = path.join(dstDir, `.padshift-write-test-${process.pid}`);
    fs.writeFileSync(probe, 'x');
    fs.rmSync(probe, { force: true });
  } catch (e) {
    log('update: folder not writable', dstDir, e.message);
    updateState = 'failed';
    updateError = 'no-write';
    send('update', { ...updatePublic(), error: 'no-write' });
    return { ok: false, error: 'no-write' };
  }
  updateState = 'preparing';
  send('update', updatePublic());
  const { version, file } = updateFound;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'padshift-update-'));
  const stage = path.join(tmp, 'files');
  const ps1x = path.join(tmp, 'extract.ps1');
  fs.writeFileSync(ps1x, '\ufeff' + UPDATE_EXTRACT_PS1, 'utf8');
  const r = await run(PS_EXE, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', ps1x, '-Zip', file, '-Out', stage], { timeout: 5 * 60 * 1000 });
  const src = path.join(stage, 'Padshift');
  const exeName = path.basename(process.execPath);
  if (!/^ok/m.test(r.stdout) || !fs.existsSync(path.join(src, exeName))) {
    updateState = 'failed';
    const err = fs.existsSync(stage) && !(r.stdout.match(/error: /)) ? 'bad-zip' : ((r.stdout.match(/error: (.*)/) || [])[1] || r.stderr.trim().slice(0, 200) || 'bad-zip');
    log('update unpack failed', err);
    updateError = err;
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) { /* ignore */ }
    send('update', { ...updatePublic(), error: err });
    return { ok: false, error: err };
  }
  const ps1 = path.join(tmp, 'apply.ps1');
  fs.writeFileSync(ps1, '\ufeff' + UPDATE_APPLY_PS1, 'utf8');
  const dst = path.dirname(process.execPath);
  const child = spawn(PS_EXE, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', ...(WIN ? ['-WindowStyle', 'Hidden'] : []), '-File', ps1,
    '-AppPid', String(process.pid), '-Src', src, '-Dst', dst, '-Exe', process.execPath, '-Result', UPDATE_RESULT,
    '-Zip', file, '-Version', version, '-Stage', tmp, '-Hidden', START_HIDDEN && !(win && win.isVisible()) ? '1' : '0'], { detached: true, stdio: 'ignore', windowsHide: true });
  // only close once the installer is really running: if Windows refuses to start it, stay open and say so
  const started = await new Promise((resolve) => {
    child.once('spawn', () => resolve(true));
    child.once('error', (e) => { log('update installer could not start:', e.message); resolve(false); });
    setTimeout(() => resolve(true), 3000);
  });
  if (!started) {
    updateState = 'failed';
    updateError = 'no-installer';
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) { /* ignore */ }
    send('update', { ...updatePublic(), error: 'no-installer' });
    return { ok: false, error: 'no-installer' };
  }
  child.unref();
  try { fs.writeFileSync(UPDATE_PENDING, JSON.stringify({ version, at: Date.now() })); } catch (_) { /* ignore */ }
  log('update', version, 'applying; closing');
  quitting = true;
  setTimeout(() => app.quit(), 300);
  return { ok: true };
}
function readUpdateResult() {
  let pending = null;
  try { pending = JSON.parse(fs.readFileSync(UPDATE_PENDING, 'utf8')); } catch (_) { /* none */ }
  try { fs.rmSync(UPDATE_PENDING, { force: true }); } catch (_) { /* ignore */ }
  try {
    const r = JSON.parse(fs.readFileSync(UPDATE_RESULT, 'utf8').replace(/^\ufeff/, ''));
    fs.rmSync(UPDATE_RESULT, { force: true });
    log('update result', JSON.stringify(r));
    return r;
  } catch (_) {
    // closed for an update but the installer never reported back
    if (pending && pending.version && Date.now() - (pending.at || 0) < 24 * 3600 * 1000 && cmpVer(pending.version, app.getVersion()) > 0) {
      log('update', pending.version, 'did not finish (no result from the installer)');
      return { ok: false, version: pending.version, error: 'no-result' };
    }
    return null;
  }
}
let lastUpdateResult = null;
ipcMain.handle('update:apply', () => applyUpdate());
// the "What's new" of a waiting update, read from WHAT'S NEW.txt inside its zip (newest section only)
ipcMain.handle('update:notes', () => {
  if (!updateFound) return null;
  try {
    const buf = zipEntry(updateFound.file, "Padshift/WHAT'S NEW.txt");
    if (!buf) return null;
    const text = buf.toString('utf8').replace(/\r/g, '').slice(0, 20000);
    return { version: updateFound.version, text: text.split(/\n-{3,}\s*\n/)[0] };
  } catch (_) { return null; }
});
ipcMain.handle('update:check', async () => {
  scanUpdates();
  if (UPDATE_FEED && !updateFound) await Promise.race([checkOnline(true), new Promise((r) => setTimeout(r, 4000))]);
  return updatePublic();
});
ipcMain.handle('update:open', () => {
  try { fs.mkdirSync(UPDATE_DIR, { recursive: true }); } catch (_) { /* ignore */ }
  return shell.openPath(UPDATE_DIR);
});

app.whenReady().then(async () => {
  readyFired = true;
  clearTimeout(readyWatch);
  log(`start Padshift ${app.getVersion()} on ${os.type()} ${os.release()} ${process.arch}${GPU_SAFE ? ' (graphics safe mode)' : ''} from ${process.execPath}`);
  loadSettings();
  lastUpdateResult = readUpdateResult();
  driversEarly = driverStatus();
  if (!settings.welcomeDone) greetingSoon();   // look the name up while the window loads
  createWindow();
  createTray();
  await startViiper();
  startCore();
  // 0.4.7 to 0.4.9 put a "safe graphics" launcher next to Padshift.exe; Padshift now switches to
  // safe graphics by itself, and an update doesn't delete old files, so remove that one here
  if (WIN && app.isPackaged) {
    try { fs.unlinkSync(path.join(path.dirname(process.execPath), 'Padshift (safe graphics).cmd')); log('removed the old safe graphics launcher'); } catch (_) { /* not there */ }
  }
  // a copied or moved Padshift folder: point 'start with Windows' at this copy
  if (WIN && app.isPackaged && settings.autostart) { try { app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] }); } catch (_) { /* ignore */ } }
  startUpdateWatch();
  startOnlineChecks();
  // give the window a moment to show its "Installing…" bar, then install a waiting update
  setTimeout(autoApplyAtStart, START_HIDDEN ? 500 : 1800);
});
// On quit: the core removes its virtual controllers first, then VIIPER stops.
let cleanedUp = false;
app.on('before-quit', (e) => {
  quitting = true;
  if (cleanedUp) return;
  e.preventDefault();
  clearInterval(demoTimer);
  const done = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    try { if (coreProc) coreProc.kill(); } catch (_) { /* ignore */ }
    try { if (viiperProc && viiperOwned) viiperProc.kill(); } catch (_) { /* ignore */ }
    app.quit();
  };
  if (coreProc) {
    coreProc.once('exit', () => setTimeout(done, 100));
    coreSend({ cmd: 'quit' });
    setTimeout(done, 2000);
  } else done();
});
app.on('window-all-closed', () => {
  if (!settings.keepInTray) app.quit();
});

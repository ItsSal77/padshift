// Installs an update. The NEW Padshift.exe runs this from the unpacked update (in the temp folder)
// with --padshift-install=<job.json>, after the old Padshift has closed:
//   1. wait until the old Padshift is gone (and its helpers, ending them if they hang on)
//   2. copy the new files over the Padshift folder, delete files the new version no longer has
//   3. write the result for the new Padshift to show, and open it
// A small window says what is going on, so Padshift never just disappears.
const { app, BrowserWindow } = require('electron');
const path = require('path');
// original-fs: Electron's normal fs treats app.asar as a folder, which would break copying it
const fs = require('original-fs');
const { spawn, execFileSync } = require('child_process');

const WIN = process.platform === 'win32';
// files older versions had that this one does not (copying alone would leave them behind)
const OBSOLETE = ['START HERE (Arabic).txt', 'Padshift (safe graphics).cmd'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function alive(pid) {
  if (!pid) return false;
  try { process.kill(pid, 0); } catch (e) { return e.code === 'EPERM'; }
  // Linux keeps an ended process listed until its parent notices; that one is gone too
  if (process.platform === 'linux') { try { if (/\)\s+Z/.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8'))) return false; } catch (_) { return false; } }
  return true;
}

function listFiles(dir, base = dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) listFiles(full, base, out);
    else if (e.isFile()) out.push(path.relative(base, full));
  }
  return out;
}

// is anything still holding this file? (opening it for writing fails while an exe or dll runs)
function locked(file) {
  try { fs.closeSync(fs.openSync(file, 'r+')); return false; } catch (e) { return e.code !== 'ENOENT'; }
}

function windowHtml(text, rtl) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<!doctype html><html dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><style>
    html,body{margin:0;height:100%;background:#15171c;color:#e8eaf0;font:14px 'Segoe UI','Microsoft YaHei UI','Yu Gothic UI',system-ui,sans-serif;-webkit-app-region:drag;user-select:none;overflow:hidden}
    body{display:flex;align-items:center;gap:16px;padding:0 24px;box-sizing:border-box;border:1px solid #2a2e38}
    i{flex:none;width:22px;height:22px;border-radius:50%;border:2.5px solid #2f3442;border-top-color:#6d8cff;animation:s .8s linear infinite}
    b{display:block;font-weight:600;margin-bottom:3px}small{color:#9aa1b2;font-size:12.5px;line-height:1.35}
    @keyframes s{to{transform:rotate(360deg)}}
  </style></head><body><i></i><div><b>Padshift</b><small>${esc(text)}</small></div></body></html>`;
}

// end Padshift's own programs still running from the Padshift folder (never anything else)
function endHelpers(dst, names, log) {
  if (!WIN) return;
  const want = names.map((n) => `'${n.replace(/'/g, "''")}'`).join(',');
  const prefix = (dst.replace(/[\\/]+$/, '') + '\\').replace(/'/g, "''");
  const ps = `$p='${prefix}'; $n=@(${want}); Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($p, [StringComparison]::OrdinalIgnoreCase) -and ($n -contains $_.Name.ToLowerInvariant()) } | ForEach-Object { [string]$_.ProcessId + '|' + $_.Name }`;
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], { encoding: 'utf8', timeout: 20000, windowsHide: true });
    for (const line of out.split(/\r?\n/)) {
      const m = line.trim().match(/^(\d+)\|(.*)$/);
      if (!m || Number(m[1]) === process.pid) continue;
      log(`still running, ending ${m[2]} ${m[1]}`);
      try { execFileSync('taskkill.exe', ['/F', '/T', '/PID', m[1]], { timeout: 10000, windowsHide: true, stdio: 'ignore' }); } catch (_) { /* already gone */ }
    }
  } catch (e) { log(`could not list running programs: ${String(e.message).split('\n')[0]}`); }
}

async function install(job, log) {
  const { src, dst } = job;
  // 1. the old Padshift closes by itself; give it up to a minute
  for (let i = 0; i < 120 && alive(job.appPid); i++) await sleep(500);
  if (alive(job.appPid)) { log('old Padshift still running, ending it'); try { process.kill(job.appPid); } catch (_) { /* gone */ } await sleep(1000); }

  const files = listFiles(src);
  const exes = [...new Set(files.filter((f) => /\.exe$/i.test(f)).map((f) => path.basename(f).toLowerCase()).concat(path.basename(job.exe).toLowerCase()))];
  const busy = () => files.map((f) => path.join(dst, f)).filter((f) => fs.existsSync(f) && locked(f));
  // 2. its helpers (core, VIIPER, Electron's own processes) close with it; wait, then end what hangs on
  let held = busy();
  for (let i = 0; i < 20 && held.length; i++) { await sleep(500); held = busy(); }
  if (held.length) {
    log(`files still in use: ${held.slice(0, 5).map((f) => path.relative(dst, f)).join(', ')}`);
    endHelpers(dst, exes, log);
    for (let i = 0; i < 20 && (held = busy()).length; i++) await sleep(500);
  }
  if (held.length) throw Object.assign(new Error(`in use: ${path.relative(dst, held[0])}`), { code: 'files-in-use' });

  // 3. keep the two files that must match (the exe checks app.asar) so a half copy can be undone
  const backup = path.join(job.stage, 'backup');
  const paired = [path.basename(job.exe), path.join('resources', 'app.asar')];
  for (const f of paired) {
    const from = path.join(dst, f);
    if (fs.existsSync(from)) { fs.mkdirSync(path.dirname(path.join(backup, f)), { recursive: true }); fs.copyFileSync(from, path.join(backup, f)); }
  }
  try {
    for (const f of files) {
      const to = path.join(dst, f);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      let tries = 0;
      for (;;) {
        try { fs.copyFileSync(path.join(src, f), to); break; } catch (e) {
          if (++tries >= 10) throw e;
          await sleep(500);
        }
      }
    }
  } catch (e) {
    log(`copy failed: ${e.message}; putting the old version back`);
    for (const f of paired) { try { fs.copyFileSync(path.join(backup, f), path.join(dst, f)); } catch (_) { /* best effort */ } }
    throw Object.assign(e, { code: 'files-in-use' });
  }
  for (const f of OBSOLETE) {
    try { fs.rmSync(path.join(dst, f), { force: true }); } catch (_) { /* ignore */ }
  }
  let now = '';
  try { now = JSON.parse(fs.readFileSync(path.join(dst, 'version-info.json'), 'utf8')).version; } catch (_) { /* none */ }
  if (now !== job.version) throw Object.assign(new Error(`folder has ${now || 'no version'} after copying`), { code: 'files-in-use' });
  log(`installed ${job.version}`);
  try {
    const done = path.join(path.dirname(job.zip), 'Installed');
    fs.mkdirSync(done, { recursive: true });
    fs.renameSync(job.zip, path.join(done, path.basename(job.zip)));
  } catch (e) { log(`move zip: ${e.message}`); }
}

function run(jobFile) {
  let job;
  try { job = JSON.parse(fs.readFileSync(jobFile, 'utf8')); } catch (e) { app.exit(1); return; }
  const logFile = path.join(path.dirname(job.result), 'update-log.txt');
  const log = (m) => { try { fs.appendFileSync(logFile, `[${new Date().toISOString()}] ${m}\n`); } catch (_) { /* ignore */ } };
  log(`installing ${job.version} into ${job.dst}`);
  app.disableHardwareAcceleration();
  app.setPath('userData', path.join(job.stage, 'profile'));
  app.on('window-all-closed', () => { /* stay until the work is done */ });
  app.whenReady().then(async () => {
    let win = null;
    if (!job.hidden) {
      try {
        win = new BrowserWindow({ width: 400, height: 96, frame: false, resizable: false, maximizable: false, minimizable: false, alwaysOnTop: true, center: true, show: false, backgroundColor: '#15171c', title: 'Padshift', webPreferences: { sandbox: true, contextIsolation: true, javascript: false } });
        win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(windowHtml(job.text || `Updating Padshift to ${job.version}…`, job.rtl)));
        win.once('ready-to-show', () => { try { win.show(); } catch (_) { /* ignore */ } });
      } catch (e) { log(`window: ${e.message}`); }
    }
    let ok = false, error = '';
    try { await install(job, log); ok = true; } catch (e) { error = e.code === 'files-in-use' ? 'files-in-use' : String(e.message || e).slice(0, 200); log(`failed: ${e.message}`); }
    try { fs.writeFileSync(job.result, JSON.stringify({ ok, version: job.version, error })); } catch (e) { log(`result: ${e.message}`); }
    // open Padshift again (the new one, or the old one if this did not work)
    try {
      const testArgs = (process.env.PADSHIFT_TEST_ARGS || '').split(' ').filter(Boolean);   // test machines only
      const child = spawn(job.exe, [...(job.hidden ? ['--updated', '--hidden'] : ['--updated']), ...testArgs], { cwd: job.dst, detached: true, stdio: 'ignore' });
      child.on('error', (e) => log(`reopen: ${e.message}`));
      child.unref();
      log('reopened Padshift');
    } catch (e) { log(`reopen: ${e.message}`); }
    setTimeout(() => app.exit(0), 1200);
  });
}

module.exports = { run, OBSOLETE };

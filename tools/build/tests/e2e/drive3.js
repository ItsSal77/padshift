const { _electron } = require('playwright');
const fs = require('fs'), path = require('path'), cp = require('child_process'), http = require('http'), crypto = require('crypto');
const E = __dirname, I = path.join(E, "inst/My Games [PC] - Player's Stuff/Padshift"), CFG = path.join(E, 'cfg'), DATA = path.join(CFG, 'Padshift');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ZIP = path.join(E, 'served/Padshift-1.0.3-Linux-x64.zip');
(async () => {
  const buf = fs.readFileSync(ZIP), sum = crypto.createHash('sha256').update(buf).digest('hex');
  const srv = http.createServer(async (req, res) => {
    const base = `http://127.0.0.1:${srv.address().port}`;
    if (req.url === '/latest') { await sleep(2500); res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ tag_name: 'v1.0.3', assets: [{ name: 'Padshift-1.0.3-Linux-x64.zip', size: buf.length, browser_download_url: `${base}/zip` }, { name: 'Padshift-1.0.3-Linux-x64.zip.sha256', browser_download_url: `${base}/sum` }] })); }
    if (req.url === '/sum') return res.end(`${sum}  Padshift-1.0.3-Linux-x64.zip\n`);
    if (req.url === '/zip') { res.setHeader('content-length', buf.length); const n = 40; for (let i = 0; i < n; i++) { res.write(buf.subarray(Math.floor(i * buf.length / n), Math.floor((i + 1) * buf.length / n))); await sleep(120); } return res.end(); }
    res.statusCode = 404; res.end();
  }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ welcomeDone: true, tourSeen: 4, notesSeen: '1.0.2', lang: 'en', autoUpdate: false }));
  const env = { ...process.env, XDG_CONFIG_HOME: CFG, PADSHIFT_UPDATE_DIR: path.join(E, 'Docs/Padshift Updates'), PADSHIFT_PWSH: process.env.PADSHIFT_PWSH, PADSHIFT_UPDATE_FEED: `http://127.0.0.1:${srv.address().port}/latest`, PADSHIFT_TEST_ARGS: '--no-sandbox --use-angle=swiftshader' };
  delete env.NODE_OPTIONS;
  const app = await _electron.launch({ executablePath: path.join(I, 'Padshift.exe'), args: ['--no-sandbox', '--use-angle=swiftshader'], env });
  const page = await app.firstWindow();
  await page.setViewportSize({ width: 1280, height: 800 }).catch(() => {});
  await sleep(1200);   // before the automatic check (1.5 s with a test feed): check by hand
  await page.click('[data-act="settings"]');
  await page.waitForSelector('[data-act="upd-check"]');
  await page.evaluate(() => document.querySelector('[data-act="upd-check"]').scrollIntoView({ block: 'center' }));
  await sleep(1200);
  await page.click('[data-act="upd-check"]');
  await sleep(400);
  console.log('button while checking:', await page.innerText('[data-act="upd-check"]'), '| disabled:', await page.$eval('[data-act="upd-check"]', (b) => b.disabled));
  await page.screenshot({ path: `${E}/s1-checking.png` });
  await sleep(2600);
  await page.screenshot({ path: `${E}/s1b-after-check.png` });
  await page.screenshot({ path: `${E}/s1-checking.png` });
  await page.keyboard.press('Escape');
  await page.waitForSelector('.updprog', { timeout: 20000 });
  await sleep(1500);
  console.log('bar while downloading:', (await page.innerText('#upd')).replace(/\n/g, ' | '));
  await page.screenshot({ path: `${E}/s2-downloading.png` });
  await page.waitForSelector('[data-act="upd-now"]', { timeout: 60000 });
  console.log('bar when ready:', (await page.innerText('#upd')).replace(/\n/g, ' | '));
  await page.screenshot({ path: `${E}/s3-ready.png` });
  const t0 = Date.now();
  page.click('[data-act="upd-now"]').catch(() => {});
  let shot = false, relaunched = false;
  for (let i = 0; i < 120 && !relaunched; i++) {
    await sleep(500);
    const ps = cp.execSync('ps -eo pid,args').toString();
    if (!shot && /--padshift-install=/.test(ps)) { await sleep(900); shot = true; try { cp.execSync(`import -window root "${E}/s4-installing.png"`); } catch (_) {} }
    relaunched = ps.split('\n').some((l) => /Padshift\.exe --updated/.test(l) && !/--type=/.test(l));
  }
  console.log('reopened by itself:', relaunched, `in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  await sleep(5000);
  try { cp.execSync(`import -window root "${E}/s5-after.png"`); } catch (_) {}
  console.log('folder version:', JSON.parse(fs.readFileSync(path.join(I, 'version-info.json'), 'utf8')).version, '| arabic file:', fs.existsSync(path.join(I, 'START HERE (Arabic).txt')));
  console.log('update-log:\n' + fs.readFileSync(path.join(DATA, 'update-log.txt'), 'utf8'));
  console.log(fs.readFileSync(path.join(DATA, 'padshift.log'), 'utf8').split('\n').filter((l) => /update|start Padshift/.test(l)).join('\n'));
  try { cp.execSync('pkill -f Padshift.exe'); } catch (_) {}
  srv.close(); process.exit(0);
})();

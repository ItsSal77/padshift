const { _electron } = require('playwright'); const fs = require('fs'), path = require('path');
const V = require(require('path').resolve(__dirname, '../../../../app/package.json')).version; // the version being tested
const EL = process.env.ELECTRON;
(async () => {
  const d = fs.mkdtempSync(path.join(__dirname, 'u7-'));
  fs.writeFileSync(path.join(d, 'settings.json'), JSON.stringify({ welcomeDone: true, tourSeen: 4, notesSeen: V, view3d: true }));
  const app = await _electron.launch({ executablePath: EL, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', process.env.APPDIR, '--demo', '--no-sandbox'], env: { ...process.env, PADSHIFT_DEMO: '1', PADSHIFT_DEMO_DIR: d } });
  const page = await app.firstWindow(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(3500);
  // the PS4 pad, like the user
  await page.click('[data-act="menu"][data-v="input"]'); await page.waitForTimeout(300);
  await page.click('[data-act="select"][data-key="test-1"]'); await page.waitForTimeout(2000);
  const toasts = new Set();
  const look = async (what) => {
    const r = await page.evaluate(() => ({ btn: !!document.querySelector('[data-act="view3d"]'), on: !!document.querySelector('[data-act="view3d"].on'),
      canvas: !!document.querySelector('#slot-in .v3d.shown canvas'), toast: [...document.querySelectorAll('.toast, [class*="toast"]')].map((x) => x.textContent).join(' | ') }));
    if (r.toast) toasts.add(r.toast);
    console.log(what.padEnd(28), '3D button:', r.btn ? (r.on ? 'ON ' : 'off') : 'GONE', '| 3D shown:', r.canvas);
  };
  await look('start');
  for (let i = 0; i < 2; i++) {
    await page.click('[data-act="view3d"]'); await page.waitForTimeout(1500); await look('3D off');
    await page.click('[data-act="view3d"]'); await page.waitForTimeout(2500); await look('3D on');
  }
  for (const sk of ['xbox360', 'ps5', 'switchpro', 'xboxseries', 'ps3', '']) {
    await page.click('[data-act="menu"][data-v="skin"]').catch(async () => { await page.click('text=Change picture'); });
    await page.waitForTimeout(400);
    if (sk === '') await page.click('.menu[data-menu="skin"] [data-act="skin"][data-v=""]'); else await page.click(`.menu[data-menu="skin"] [data-act="skin"][data-v="${sk}"]`);
    await page.waitForTimeout(2500); await look('picture -> ' + (sk || 'automatic'));
  }
  if (process.env.LOSE) {
    await page.evaluate(() => { const c = document.querySelector('#slot-in .v3d canvas'); const ev = new Event('webglcontextlost', { cancelable: true }); c.dispatchEvent(ev); });
    await page.waitForTimeout(3500); await look('GPU loss 1 (rebuilds)');
    for (let i = 2; i <= 3; i++) { await page.evaluate(() => document.querySelector('#slot-in .v3d canvas').dispatchEvent(new Event('webglcontextlost', { cancelable: true }))); await page.waitForTimeout(3500); await look('GPU loss ' + i + ' in a minute'); }
    await page.click('[data-act="view3d"]'); await page.waitForTimeout(4000); await look('press 3D to retry');
    const list = await page.$$eval('.menu[data-menu="skin"] b', (b) => b.map((x) => x.textContent)).catch(() => []);
  }
  await page.click('[data-act="menu"][data-v="skin"]').catch(async () => { await page.click('text=Change picture'); }); await page.waitForTimeout(400);
  console.log('picture list:', JSON.stringify(await page.$$eval('.menu[data-menu="skin"] .mt', (b) => b.map((x) => x.textContent.trim()))));
  await page.screenshot({ path: path.join(__dirname, 'bug3d-' + (process.env.TAG || 'x') + '.png') });
  console.log('toasts seen:', JSON.stringify([...toasts]), '| errors:', JSON.stringify(errs));
  await app.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });

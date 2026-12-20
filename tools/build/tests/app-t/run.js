const { _electron } = require('playwright');
const V = require(require('path').resolve(__dirname, '../../../../app/package.json')).version; // the version being tested
const fs = require('fs'), path = require('path');
const OUT = __dirname, APP = process.env.APPDIR || path.join(path.resolve(__dirname, '../../../..'), 'app');
const EL = process.env.ELECTRON;
async function launch(dir) {
  const app = await _electron.launch({ executablePath: EL, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', APP, '--demo', '--no-sandbox'], env: { ...process.env, PADSHIFT_DEMO: '1', PADSHIFT_DEMO_DIR: dir } });
  const page = await app.firstWindow();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  await page.setViewportSize({ width: 1280, height: 800 }).catch(() => {});
  return { app, page, errs };
}
(async () => {
  // 1) first run: greeting + tour
  const d1 = fs.mkdtempSync(path.join(OUT, 'u1-'));
  let { app, page, errs } = await launch(d1);
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${OUT}/01-welcome.png` });
  await app.close();
  console.log('welcome errors', errs);
  // 2) done with the tour, 3D on
  const d2 = fs.mkdtempSync(path.join(OUT, 'u2-'));
  fs.writeFileSync(path.join(d2, 'settings.json'), JSON.stringify({ welcomeDone: true, tourSeen: 4, notesSeen: V, view3d: true }));
  ({ app, page, errs } = await launch(d2));
  await page.waitForTimeout(5000);
  await page.screenshot({ path: `${OUT}/02-main3d.png` });
  for (let i = 0; i < 7; i++) {
    await page.click('[data-act="menu"][data-v="input"]');
    await page.waitForTimeout(300);
    await page.click(`[data-act="select"][data-key="test-${i}"]`);
    await page.waitForTimeout(2500);
    const info = await page.evaluate(() => {
      const v = document.querySelector('.v3d canvas');
      const r = v && v.getBoundingClientRect();
      return { canvas: !!v, r: r && [r.x, r.y, r.width, r.height] };
    });
    await page.screenshot({ path: `${OUT}/03-pad${i}.png` });
    // hover the middle-right of the 3D canvas (face buttons area) for a tooltip
    if (info.r) {
      const [x, y, w, h] = info.r;
      await page.mouse.move(x + w * 0.66, y + h * 0.4);
      await page.waitForTimeout(500);
      await page.mouse.click(x + w * 0.66, y + h * 0.4);
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${OUT}/04-click${i}.png` });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
    }
    console.log('pad', i, JSON.stringify(info));
  }
  console.log('main errors', errs);
  await app.close();
  // 3) 3D off: the 2D pictures
  const d3 = fs.mkdtempSync(path.join(OUT, 'u3-'));
  fs.writeFileSync(path.join(d3, 'settings.json'), JSON.stringify({ welcomeDone: true, tourSeen: 4, notesSeen: V, view3d: false }));
  ({ app, page, errs } = await launch(d3));
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${OUT}/05-main2d.png` });
  console.log('2d errors', errs);
  await app.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });

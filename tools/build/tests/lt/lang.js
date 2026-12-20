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
// buttons / labels whose text is cut off
const clipped = (page) => page.evaluate(() => [...document.querySelectorAll('button, .lbl span, .seg button, .pill, .tb-btn span, h1, h2')]
  .filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible')
  .map((e) => e.textContent.trim().slice(0, 40)));
(async () => {
  const LANGS = ['en', 'ar', 'es', 'pt', 'fr', 'de', 'ru', 'tr', 'zh', 'ja'];
  // 1) first run: the language picker on the greeting
  const d1 = fs.mkdtempSync(path.join(OUT, 'w-'));
  let { app, page, errs } = await launch(d1);
  await page.waitForTimeout(4000);
  console.log('buttons', await page.$$eval('.langbtn', (b) => b.map((x) => x.textContent)));
  await page.screenshot({ path: `${OUT}/w-en.png` });
  for (const l of ['de', 'ru', 'zh', 'ja', 'ar', 'en']) {
    await page.click(`.langbtn[data-v="${l}"]`);
    await page.waitForTimeout(900);
    const st = await page.evaluate(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir, on: document.querySelector('.langbtn.on')?.dataset.v, h: document.body.innerText.slice(0, 80).replace(/\n/g, ' | ') }));
    console.log(l, JSON.stringify(st), 'clipped', await clipped(page));
    if (l !== 'en') await page.screenshot({ path: `${OUT}/w-${l}.png` });
  }
  // the whole tour in German (long words)
  await page.click('.langbtn[data-v="de"]'); await page.waitForTimeout(800);
  for (let i = 0; i < 8; i++) {
    const nx = await page.$('[data-act="wel-next"]');
    if (!nx) break;
    await nx.click(); await page.waitForTimeout(1100);
    console.log('tour', i, 'clipped', await clipped(page));
    await page.screenshot({ path: `${OUT}/tour-de-${i}.png` });
  }
  const s = JSON.parse(fs.readFileSync(path.join(d1, 'settings.json'), 'utf8'));
  console.log('saved lang', s.lang, 'welcome errors', errs);
  await app.close();
  // 2) each language: main screen + settings, then restart keeps it
  for (const l of LANGS) {
    const d = fs.mkdtempSync(path.join(OUT, 'm-'));
    fs.writeFileSync(path.join(d, 'settings.json'), JSON.stringify({ welcomeDone: true, tourSeen: 4, notesSeen: V, view3d: false, lang: l }));
    ({ app, page, errs } = await launch(d));
    await page.waitForTimeout(3500);
    const c1 = await clipped(page);
    if (['de', 'ru', 'zh', 'ja', 'fr'].includes(l)) await page.screenshot({ path: `${OUT}/main-${l}.png` });
    await page.click('[data-act="settings"]'); await page.waitForTimeout(1200);
    const c2 = await clipped(page);
    if (['de', 'ru', 'zh', 'ja'].includes(l)) await page.screenshot({ path: `${OUT}/set-${l}.png` });
    const tray = await page.evaluate(() => [I18N.lang, I18N.t('tray.open')]);
    console.log('main', l, tray, 'clipped main', c1, 'settings', c2, 'errs', errs);
    await app.close();
  }
  // 3) a bad saved language falls back to English
  const d4 = fs.mkdtempSync(path.join(OUT, 'b-'));
  fs.writeFileSync(path.join(d4, 'settings.json'), JSON.stringify({ welcomeDone: true, tourSeen: 4, notesSeen: V, lang: 'xx' }));
  ({ app, page, errs } = await launch(d4));
  await page.waitForTimeout(3000);
  console.log('bad lang ->', await page.evaluate(() => I18N.lang), errs);
  await app.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });

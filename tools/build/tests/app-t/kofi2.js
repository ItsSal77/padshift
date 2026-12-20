const { _electron } = require('playwright');
const V = require(require('path').resolve(__dirname, '../../../../app/package.json')).version; // the version being tested
const fs = require('fs'), path = require('path');
const APP = process.env.APPDIR, EL = process.env.ELECTRON;
async function run(set, shot, w = 1280) {
  const d = fs.mkdtempSync(path.join(__dirname, 'u7-'));
  fs.writeFileSync(path.join(d, 'settings.json'), JSON.stringify({ welcomeDone: true, tourSeen: 4, notesSeen: V, ...set }));
  const app = await _electron.launch({ executablePath: EL, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', APP, '--no-sandbox', '--demo'], env: { ...process.env, PADSHIFT_DEMO: '1', PADSHIFT_DEMO_DIR: d } });
  const page = await app.firstWindow();
  const errs = []; page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  await page.setViewportSize({ width: w, height: 800 }).catch(() => {});
  await page.waitForTimeout(3500);
  await app.evaluate(({ shell }) => { global.__opened = []; shell.openExternal = async (u) => { global.__opened.push(u); }; });
  const info = await page.evaluate(() => { const b = document.querySelector('.tb-btn.kofi'); const r = b.getBoundingClientRect(); const top = document.querySelector('#top'); return { w: Math.round(r.width), txt: b.innerText, overflow: top.scrollWidth > top.clientWidth }; });
  await page.screenshot({ path: path.join(__dirname, shot), clip: { x: 0, y: 0, width: w, height: 60 } });
  await page.hover('.tb-btn.kofi'); await page.waitForTimeout(300);
  if (shot.startsWith('k-en')) await page.screenshot({ path: path.join(__dirname, 'k-hover.png'), clip: { x: 0, y: 0, width: w, height: 60 } });
  await page.click('.tb-btn.kofi'); await page.waitForTimeout(400);
  const toast = await page.evaluate(() => (document.querySelector('.toast') || {}).textContent || null);
  if (shot.startsWith('k-en')) await page.screenshot({ path: path.join(__dirname, 'k-toast.png') });
  const opened = await app.evaluate(() => global.__opened);
  console.log(shot, JSON.stringify(info), 'toast:', toast, 'opened:', opened.join(','), 'errors:', errs.length ? errs : 'none');
  await app.close();
}
(async () => {
  for (const th of ['midnight', 'purple', 'glow', 'neutral', 'light']) await run({ theme: th, lang: 'en' }, `k-en-${th}.png`);
  for (const l of ['ar', 'es', 'pt', 'fr', 'de', 'ru', 'tr', 'zh', 'ja']) await run({ lang: l }, `k-${l}.png`);
  await run({ lang: 'de' }, 'k-de-narrow.png', 1060);
})();

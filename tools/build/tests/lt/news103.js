const { _electron } = require('playwright');
const V = require(require('path').resolve(__dirname, '../../../../app/package.json')).version; // the version being tested
const NEXT = V.replace(/\d+$/, (n) => +n + 1); // a newer version for the waiting-update test
const fs = require('fs'), path = require('path');
const OUT = __dirname, APP = process.env.APPDIR || path.join(path.resolve(__dirname, '../../../..'), 'app');
const EL = process.env.ELECTRON;
async function launch(dir, extra = {}) {
  const app = await _electron.launch({ executablePath: EL, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', APP, '--demo', '--no-sandbox'], env: { ...process.env, PADSHIFT_DEMO: '1', PADSHIFT_DEMO_DIR: dir, ...extra } });
  const page = await app.firstWindow();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  await page.setViewportSize({ width: 1280, height: 800 }).catch(() => {});
  return { app, page, errs };
}
const card = (page) => page.evaluate(() => { const n = document.querySelector('#news .news'); return n ? n.innerText.replace(/\n+/g, ' | ').slice(0, 160) : null; });
(async () => {
  // 1) coming from 0.5.5: the card shows once
  for (const l of ['en', 'ar', 'ja', 'de']) {
    const d = fs.mkdtempSync(path.join(OUT, 'n-'));
    fs.writeFileSync(path.join(d, 'settings.json'), JSON.stringify({ welcomeDone: true, tourSeen: 4, lang: l }));
    let { app, page, errs } = await launch(d);
    await page.waitForTimeout(4500);
    console.log(l, 'card:', await card(page));
    await page.screenshot({ path: `${OUT}/news-${l}.png` });
    await page.click('[data-act="news-close"]'); await page.waitForTimeout(500);
    console.log(l, 'after close:', await card(page), 'errs', errs);
    if (l === 'en') {
      await page.hover('.tb-btn.kofi'); await page.waitForTimeout(400);
      await page.screenshot({ path: `${OUT}/top-kofi.png`, clip: { x: 700, y: 0, width: 580, height: 60 } });
      await page.click('[data-act="settings"]'); await page.waitForTimeout(1200);
      await page.evaluate(() => document.querySelector('.sheet-in').scrollTop = 99999); await page.waitForTimeout(400);
      await page.screenshot({ path: `${OUT}/set-about.png` });
      await page.click('.sheet-in [data-act="news"]'); await page.waitForTimeout(700);
      console.log('from settings:', !!(await card(page)));
      await page.keyboard.press('Escape'); await page.waitForTimeout(400);
      console.log('esc closes card, sheet still open:', await card(page), !!(await page.$('.sheet')));
    }
    await app.close();
    const s = JSON.parse(fs.readFileSync(path.join(d, 'settings.json'), 'utf8'));
    ({ app, page, errs } = await launch(d));
    await page.waitForTimeout(4000);
    console.log(l, 'notesSeen', s.notesSeen, '2nd start card:', await card(page), errs);
    await app.close();
  }
  // 2) fresh install: welcome, no card, notesSeen set
  const d2 = fs.mkdtempSync(path.join(OUT, 'n-'));
  let { app, page, errs } = await launch(d2);
  await page.waitForTimeout(4000);
  console.log('fresh card:', await card(page), JSON.parse(fs.readFileSync(path.join(d2, 'settings.json'), 'utf8')).notesSeen, errs);
  await app.close();
  // 3) a waiting update: the bar's "What's new" reads the zip
  const d3 = fs.mkdtempSync(path.join(OUT, 'n-')); const up = fs.mkdtempSync(path.join(OUT, 'up-'));
  fs.writeFileSync(path.join(d3, 'settings.json'), JSON.stringify({ welcomeDone: true, tourSeen: 4, lang: 'en', notesSeen: V }));
  const z = fs.mkdtempSync(path.join(OUT, 'zz-')); fs.mkdirSync(path.join(z, 'Padshift'));
  fs.writeFileSync(path.join(z, 'Padshift/version-info.json'), JSON.stringify({ app: 'Padshift', version: NEXT, platform: `${process.platform}-x64` }));
  fs.copyFileSync(path.join(path.resolve(__dirname, '../../../..'), "packaging/win/WHAT'S NEW.txt"), path.join(z, "Padshift/WHAT'S NEW.txt"));
  require('child_process').execSync(`cd ${z} && zip -qr ${up}/Padshift-${NEXT}-Linux-x64.zip Padshift`);
  ({ app, page, errs } = await launch(d3, { PADSHIFT_UPDATE_DIR: up }));
  await page.waitForTimeout(4500);
  console.log('bar:', await page.evaluate(() => document.querySelector('#upd').innerText.replace(/\n/g, ' | ')));
  await page.click('[data-act="upd-news"]'); await page.waitForTimeout(900);
  console.log('preview:', await card(page));
  await page.screenshot({ path: `${OUT}/news-preview.png` });
  console.log('errs', errs);
  await app.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });

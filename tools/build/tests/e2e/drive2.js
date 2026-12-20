// no test tool attached: start Padshift like a user would, and let the waiting update install by itself at start
const fs = require('fs'), path = require('path'), cp = require('child_process');
const E = __dirname, I = path.join(E, "inst/My Games [PC] - Player's Stuff/Padshift"), CFG = path.join(E, 'cfg'), DATA = path.join(CFG, 'Padshift');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(path.join(DATA, 'settings.json'), JSON.stringify({ welcomeDone: true, tourSeen: 4, notesSeen: '1.0.2', lang: process.env.LANGX || 'en' }));
  const env = { ...process.env, XDG_CONFIG_HOME: CFG, PADSHIFT_UPDATE_DIR: path.join(E, 'Docs/Padshift Updates'), PADSHIFT_PWSH: process.env.PADSHIFT_PWSH, PADSHIFT_TEST_ARGS: '--no-sandbox --use-angle=swiftshader' };
  delete env.NODE_OPTIONS;
  const t0 = Date.now();
  cp.spawn(path.join(I, 'Padshift.exe'), ['--no-sandbox', '--use-angle=swiftshader'], { env, detached: true, stdio: 'ignore' }).unref();
  let shot = false, relaunched = null;
  for (let i = 0; i < 90; i++) {
    await sleep(500);
    const ps = cp.execSync('ps -eo pid,stat,args').toString();
    if (!shot && /--padshift-install=/.test(ps)) { await sleep(700); shot = true; console.log(`installer window up at ${((Date.now() - t0) / 1000).toFixed(1)}s`); try { cp.execSync(`import -window root "${E}/installer-${process.env.LANGX || 'en'}.png"`); } catch (e) { console.log('no screenshot', e.message); } }
    const m = ps.split('\n').find((l) => /Padshift\.exe --updated/.test(l) && !/--type=/.test(l));
    if (m) { relaunched = m.trim(); break; }
  }
  await sleep(4000);
  console.log('relaunched:', relaunched ? 'yes' : 'NO', `after ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  console.log('folder version:', JSON.parse(fs.readFileSync(path.join(I, 'version-info.json'), 'utf8')).version, '| arabic file still there:', fs.existsSync(path.join(I, 'START HERE (Arabic).txt')));
  console.log('update-log:\n' + fs.readFileSync(path.join(DATA, 'update-log.txt'), 'utf8'));
  console.log('padshift.log:\n' + fs.readFileSync(path.join(DATA, 'padshift.log'), 'utf8').split('\n').filter((l) => /update|start Padshift|removed/.test(l)).join('\n'));
  try { cp.execSync('pkill -f Padshift.exe'); } catch (_) {}
})();

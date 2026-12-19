// Padshift window: your controller on the left, what games see on the right. Click any button on
// either picture to change it. Side panel: button map, adaptive triggers, fine tuning, light & feel.
(function () {
  const api = window.padshift;
  const t = (k, v) => I18N.t(k, v);
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const S = {
    settings: null,
    platform: 'win32',
    demo: false,
    version: '',
    drivers: null,
    viiper: false,
    live: new Map(),      // key -> device info from the core (connected)
    states: new Map(),    // key -> last live state
    out: new Map(),       // key -> { kind, state, err }
    fb: new Map(),        // key -> feedback from the game
    raw: [],              // every joystick the system reports (debug view)
    rawX: null,           // Windows: what XInput itself sees, slot by slot
    wincheck: null,       // Windows: Device Manager + HidHide check (Devices page)
    firstList: 0,         // when the first controller list arrived (no auto-switch during start-up)
    selected: null,
    sheet: null,          // 'settings' | 'raw' | null
    menu: null,           // open dropdown: 'input' | 'target' | 'skin'
    pop: null,            // open remap popover
    hover: null,          // { side, part }
    open: { map: false, adapt: false, adv: true, feel: false, hide: true },
    justAuto: null,       // a brand-new controller that just started converting by itself
    welAnim: -1,          // which welcome step has played its entrance
    welDir: 1,
    greet: '',
    update: null,         // a newer Padshift waiting in the updates folder
    updLater: null,       // the version the user said 'Later' to
    intro: false,
    stickSide: 'l',
    welcomeStep: 0,
    busy: {},
  };

  // ------------------------------------------------------------------ icons
  const I = {
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/></svg>',
    coffee: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path class="steam" d="M8.5 2.8c-.7.9.7 1.6 0 2.6M12 2.8c-.7.9.7 1.6 0 2.6"/><path d="M4.5 8.5h12v5.2a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5z"/><path d="M16.5 10h1.3a2.3 2.3 0 0 1 0 4.6h-1.6"/><path d="M4 21h13"/></svg>',
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.6" cy="6.5" r="1.1" fill="currentColor"/><circle cx="4.6" cy="12" r="1.1" fill="currentColor"/><circle cx="4.6" cy="17.5" r="1.1" fill="currentColor"/></svg>',
    min: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M3 8h10"/></svg>',
    max: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="3.5" y="3.5" width="9" height="9" rx="1"/></svg>',
    close: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M4 4l8 8M12 4l-8 8"/></svg>',
    x: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>',
    chev: '<svg class="chev" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 6.5L8 10l3.5-3.5"/></svg>',
    recenter: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2.6"/><path d="M12 3v3.2M12 17.8V21M3 12h3.2M17.8 12H21"/><path d="M5.6 8.2A7.4 7.4 0 0 1 8.2 5.6M18.4 15.8a7.4 7.4 0 0 1-2.6 2.6"/></svg>',
    power: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 3.5v8"/><path d="M6.6 6.8a7.5 7.5 0 1 0 10.8 0"/></svg>',
    arrow: '<svg class="flowarrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h13M13 6.5l5.5 5.5-5.5 5.5"/></svg>',
    reset: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 8a4.8 4.8 0 1 0 1.5-3.5"/><path d="M3 2.8v2.6h2.6"/></svg>',
    usb: '<svg class="ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 1.5v11M8 1.5l-1.6 2h3.2z"/><path d="M8 9l-3.2-2V5"/><path d="M8 7.5l3.2-1.6V4.6"/><circle cx="8" cy="13.4" r="1.3"/></svg>',
    bt: '<svg class="ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 5l7 6-3.5 3V2l3.5 3-7 6"/></svg>',
    batt: (p, charging) => `<svg class="ic batt" viewBox="0 0 20 12" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="0.8" y="1.3" width="16" height="9.4" rx="2"/><rect x="17.6" y="4" width="1.6" height="4" rx="0.6" fill="currentColor" stroke="none"/><rect x="2.4" y="2.9" width="${Math.max(0.8, (12.8 * clamp(p, 0, 100)) / 100)}" height="6.2" rx="1" fill="currentColor" stroke="none"/>${charging ? '<path d="M9.6 2.4L7 6.4h2.4L8.4 9.6 11 5.6H8.6z" fill="var(--bg)" stroke="none"/>' : ''}</svg>`,
    logo: '<svg viewBox="0 0 32 32"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--accent)"/><stop offset="1" stop-color="var(--accent-2)"/></linearGradient></defs><rect x="1" y="1" width="30" height="30" rx="9" fill="url(#lg)"/><path d="M8.5 12.5c1.2-2 3-2.6 5-2.6h5c2 0 3.8.6 5 2.6l1.6 6.6c.5 2-.9 3.4-2.4 3.4-1.2 0-1.9-.7-2.6-1.8l-.8-1.3h-6.6l-.8 1.3c-.7 1.1-1.4 1.8-2.6 1.8-1.5 0-2.9-1.4-2.4-3.4z" fill="#fff" fill-opacity=".95"/><circle cx="20.6" cy="14.4" r="1.4" fill="var(--accent)"/><path d="M10.2 14.6h3.6M12 12.8v3.6" stroke="var(--accent)" stroke-width="1.4" stroke-linecap="round"/></svg>',
  };

  // ------------------------------------------------------------------ controller knowledge
  const BTN = Art.BTN;
  const TGT_LT = Art.TGT_LT;
  const TGT_RT = Art.TGT_RT;
  const ORDER = ['south', 'east', 'west', 'north', 'up', 'down', 'left', 'right', 'lb', 'rb', 'lt', 'rt', 'ls', 'rs', 'back', 'start', 'guide', 'misc1', 'touchpad', 'lp1', 'rp1', 'lp2', 'rp2'];
  const ELITE = ['045e:02e3', '045e:0b00', '045e:0b05', '045e:0b22'];
  const THEMES = [
    ['midnight', '#0a0f1e', '#4f7cff'], ['purple', '#110b1e', '#a46bff'], ['glow', '#04101a', '#22d3ee'],
    ['neutral', '#141414', '#d4d4d8'], ['light', '#eef1f6', '#3563e9'],
  ];
  const vp = (d) => `${(d.vid || 0).toString(16).padStart(4, '0')}:${(d.pid || 0).toString(16).padStart(4, '0')}`;
  const XSERIES = ['045e:0b12', '045e:0b13', '045e:0b20', '045e:0b21', '045e:0b22'];   // Xbox Series X|S (USB, Bluetooth)

  function modelName(d) {
    if (!d) return '';
    if (d.type === 'ps5') return t(d.edge ? 'model.ps5edge' : 'model.ps5');
    if (d.type === 'xboxone' && XSERIES.includes(vp(d))) return t('model.xboxseries');
    const k = `model.${d.type}`;
    const s = t(k);
    return s === k ? (d.name || t('model.generic')) : s;
  }
  function displayName(key, d) {
    const st = S.settings.devices[key] || {};
    return st.nick || modelName(d || st);
  }
  const partIndex = (p) => (p === 'lt' ? TGT_LT : p === 'rt' ? TGT_RT : BTN.indexOf(p));
  const partOf = (i) => (i === TGT_LT ? 'lt' : i === TGT_RT ? 'rt' : i >= 0 ? BTN[i] : null);

  function sourceParts(d) {
    const s = new Set(['south', 'east', 'west', 'north', 'back', 'guide', 'start', 'ls', 'rs', 'lb', 'rb', 'up', 'down', 'left', 'right', 'lt', 'rt']);
    if (d.type === 'ps5') {
      s.add('misc1');
      s.add('touchpad');
      if (d.edge) ['lp1', 'rp1', 'lp2', 'rp2'].forEach((x) => s.add(x));
    } else if (d.type === 'ps4') s.add('touchpad');
    else if (d.type === 'xboxone') {
      s.add('misc1');
      if (ELITE.includes(vp(d))) ['lp1', 'rp1', 'lp2', 'rp2'].forEach((x) => s.add(x));
    } else if (d.type === 'switchpro') s.add('misc1');
    return ORDER.filter((p) => s.has(p));
  }
  function targetParts(out) {
    const s = new Set(['south', 'east', 'west', 'north', 'back', 'guide', 'start', 'ls', 'rs', 'lb', 'rb', 'up', 'down', 'left', 'right', 'lt', 'rt']);
    if (out === 2) s.add('touchpad');
    if (out === 3) ['misc1', 'touchpad'].forEach((x) => s.add(x));
    if (out === 5) ['misc1', 'rp1', 'lp1', 'touchpad'].forEach((x) => s.add(x));
    return ORDER.filter((p) => s.has(p));
  }
  const TARGETS = () => Art.targets();
  const targetById = (id) => TARGETS().find((x) => x.id === id) || TARGETS()[2];
  function targetFromOut(out) {
    return { 1: 'xbox360', 2: 'ps4', 3: 'ps5', 4: 'ps5', 5: 'switchpro' }[out] || 'xboxseries';
  }
  function defaultTarget(d) {
    return d && Art.family(Art.pick(d).skin) === 'xbox' ? 'ps5' : 'xboxseries';
  }

  // ------------------------------------------------------------------ settings per controller
  const EFFECTS = ['off', 'resist', 'ramp', 'bow', 'semi', 'auto', 'vibrate'];
  const defEff = (effect, force, start, speed) => ({ effect, force, start, speed: speed || 12 });
  const DEFAULT_TRIG = () => ({ mode: 'game', preset: 'custom', link: false, activation: 'always', l: defEff('resist', 4, 2), r: defEff('semi', 6, 4) });
  const DEFAULT_CFG = () => ({
    out: 0,
    map: [...Array(26).keys()],
    tmap: [TGT_LT, TGT_RT],
    swap: false,
    ls: { in: 0.05, out: 0.02, anti: 0, curve: 0, ix: false, iy: false },
    rs: { in: 0.05, out: 0.02, anti: 0, curve: 0, ix: false, iy: false },
    lt: { dead: 0, max: 1, hair: false },
    rt: { dead: 0, max: 1, hair: false },
    rumble: 1,
    rumbleOn: true,
    triggerFeel: true,
    led: { mode: 0, r: 0x3a, g: 0x6e, b: 0xff, bright: 1 },
    player: 0,
    trig: { mode: 0, l: [5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], r: [5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
    motion: true,
    touch: true,
  });
  function devStore(key) {
    const all = S.settings.devices;
    return all[key] || (all[key] = {});
  }
  const OLD_PRESET = { resist: 'resist', ramp: 'ramp', trigger: 'semi', bow: 'bow', pulse: 'vibrate', machine: 'auto', gallop: 'vibrate' };
  function cfgOf(key) {
    const st = devStore(key);
    const fresh = !st.cfg;
    if (!st.cfg) st.cfg = DEFAULT_CFG();
    const c = st.cfg;
    const def = DEFAULT_CFG();
    for (const k of Object.keys(def)) if (c[k] === undefined) c[k] = def[k];
    if (!Array.isArray(c.tmap) || c.tmap.length !== 2) c.tmap = [TGT_LT, TGT_RT];
    if (!c.ui) {
      // first time (or settings from 0.1): remember the target and on/off next to the core settings
      const d = S.live.get(key) || st;
      const tr = DEFAULT_TRIG();
      const old = c.trig || {};
      if (old.mode === 2) tr.mode = 'custom';
      else if (old.mode === 1) tr.mode = 'off';
      for (const s of ['l', 'r']) {
        const o = old[s];
        if (o && !Array.isArray(o) && OLD_PRESET[o.p]) tr[s] = defEff(OLD_PRESET[o.p], clamp(o.s || 4, 1, 8), clamp(o.z || 0, 0, 9));
      }
      let target = c.out ? targetFromOut(c.out) : defaultTarget(d);
      let on = !!c.out;
      // plug and play: a controller seen for the first time starts as the default target right away
      // (an Xbox pad already works in every game, so it stays itself when the default is Xbox)
      if (fresh && S.live.has(key) && S.settings.autoConvert !== false) {
        const want = S.settings.defaultTarget || 'xboxseries';
        const isXbox = (d.type === 'xbox360' || d.type === 'xboxone') && !d.generic;
        if (TARGETS().some((x) => x.id === want) && !(isXbox && Art.family(want) === 'xbox')) {
          target = want;
          on = true;
          S.justAuto = key;
        }
      }
      c.ui = { target, on, skin: null, trig: tr, dead: [c.lt.dead || 0, c.rt.dead || 0] };
      derive(key);
      setTimeout(() => api.configure(key, c), 0);   // keep the converted settings
    }
    // 0.5.3: Xbox One and Xbox Series are one choice (games got the same virtual controller from both)
    if (c.ui.target === 'xboxone') c.ui.target = 'xboxseries';
    if (c.ui.skin === 'xboxone') c.ui.skin = 'xboxseries';
    return c;
  }

  // adaptive-trigger effect -> the 11 bytes the DualSense takes (same encodings as the core)
  function effectBytes(e) {
    const b = new Array(11).fill(0);
    if (!e || e.effect === 'off') {
      b[0] = 0x05;
      return b;
    }
    const f = clamp(Math.round(e.force), 1, 8);
    const st = clamp(Math.round(e.start), 0, 9);
    const spd = clamp(Math.round(e.speed || 12), 1, 40);
    const zones = (z) => {
      let forces = 0;
      let active = 0;
      for (let i = 0; i < 10; i++) {
        if (z[i] > 0) {
          forces |= ((z[i] - 1) & 7) << (3 * i);
          active |= 1 << i;
        }
      }
      b[1] = active & 0xff;
      b[2] = (active >> 8) & 0xff;
      b[3] = forces & 0xff;
      b[4] = (forces >>> 8) & 0xff;
      b[5] = (forces >>> 16) & 0xff;
      b[6] = (forces >>> 24) & 0xff;
    };
    const two = (a, c) => {
      const z = (1 << a) | (1 << c);
      b[1] = z & 0xff;
      b[2] = (z >> 8) & 0xff;
    };
    const z = new Array(10).fill(0);
    switch (e.effect) {
      case 'resist':
        b[0] = 0x21;
        for (let i = st; i < 10; i++) z[i] = f;
        zones(z);
        break;
      case 'ramp':
        b[0] = 0x21;
        for (let i = st; i < 10; i++) z[i] = Math.max(1, Math.round((f * (i - st + 1)) / (10 - st)));
        zones(z);
        break;
      case 'vibrate':
        b[0] = 0x26;
        for (let i = st; i < 10; i++) z[i] = f;
        zones(z);
        b[9] = spd;
        break;
      case 'bow': {
        b[0] = 0x22;
        const s0 = clamp(st, 1, 7);
        two(s0, Math.min(8, s0 + 3));
        b[3] = ((f - 1) & 7) | (((f - 1) & 7) << 3);
        break;
      }
      case 'semi': {
        b[0] = 0x25;
        const s0 = clamp(st, 2, 7);
        two(s0, Math.min(8, s0 + 2));
        b[3] = f - 1;
        break;
      }
      case 'auto': {
        b[0] = 0x27;
        const s0 = clamp(st, 1, 7);
        two(s0, 9);
        b[3] = ((f - 1) & 7) | ((Math.max(0, f - 4) & 7) << 3);
        b[4] = spd;
        b[5] = 6;
        break;
      }
      default:
        b[0] = 0x05;
    }
    return b;
  }
  function effectStart(e) {
    if (!e || e.effect === 'off') return 0;
    const s = clamp(e.start, 0, 9);
    if (e.effect === 'semi') return clamp(s, 2, 7) / 10;
    if (e.effect === 'bow' || e.effect === 'auto') return clamp(s, 1, 7) / 10;
    return s / 10;
  }

  // what the core gets is worked out from the picture-side choices (target, on/off, triggers)
  function derive(key) {
    const c = devStore(key).cfg;
    const ui = c.ui;
    const tg = targetById(ui.target);
    c.out = ui.on && tg ? tg.out : 0;
    const tr = ui.trig;
    c.trig = c.trig || {};
    c.trig.mode = tr.mode === 'game' ? 0 : tr.mode === 'off' ? 1 : 2;
    const L = tr.l;
    const R = tr.link ? tr.l : tr.r;
    c.trig.l = effectBytes(L);
    c.trig.r = effectBytes(R);
    const thr = tr.mode === 'custom' && tr.activation === 'threshold' && (S.live.get(key) || devStore(key)).type === 'ps5';
    c.lt.dead = thr ? Math.max(ui.dead[0], effectStart(L)) : ui.dead[0];
    c.rt.dead = thr ? Math.max(ui.dead[1], effectStart(R)) : ui.dead[1];
    if (c.lt.max <= c.lt.dead + 0.05) c.lt.max = Math.min(1, c.lt.dead + 0.05);
    if (c.rt.max <= c.rt.dead + 0.05) c.rt.max = Math.min(1, c.rt.dead + 0.05);
  }
  const pushTimers = {};
  function pushCfg(key, immediate) {
    derive(key);
    clearTimeout(pushTimers[key]);
    const go = () => api.configure(key, cfgOf(key));
    if (immediate) go();
    else pushTimers[key] = setTimeout(go, 60);
  }

  // which picture to show for a controller (auto, or the one the user picked)
  function skinOf(key) {
    const d = S.live.get(key);
    const c = cfgOf(key);
    if (c.ui.skin && Art.skin(c.ui.skin)) return { skin: c.ui.skin, guessed: false, manual: true };
    return Art.pick(d);
  }
  const targetSkin = (key) => targetById(cfgOf(key).ui.target).skin;

  // remap helpers. A source part maps to a target index (button, TGT_LT/RT) or -1 (nothing).
  function srcTarget(c, part) {
    if (part === 'lt') return c.tmap[0];
    if (part === 'rt') return c.tmap[1];
    return c.map[BTN.indexOf(part)];
  }
  function setSrcTarget(c, part, tgt) {
    if (part === 'lt') c.tmap[0] = tgt;
    else if (part === 'rt') c.tmap[1] = tgt;
    else c.map[BTN.indexOf(part)] = tgt;
  }
  const isDefault = (part, tgt) => tgt === partIndex(part);
  function sourcesOf(key, tgtPart) {
    const c = cfgOf(key);
    const d = S.live.get(key);
    const ti = partIndex(tgtPart);
    return sourceParts(d).filter((p) => srcTarget(c, p) === ti);
  }

  // what the virtual controller sends, worked out from the live state (for the right picture)
  function outputState(key, st) {
    const c = cfgOf(key);
    let bits = 0;
    const outT = [0, 0];
    const b = st.b >>> 0;
    for (let i = 0; i < 26; i++) {
      if (!((b >>> i) & 1)) continue;
      const m = c.map[i];
      if (m === TGT_LT) outT[0] = 1;
      else if (m === TGT_RT) outT[1] = 1;
      else if (m >= 0 && m < 26) bits |= 1 << m;
    }
    for (let i = 0; i < 2; i++) {
      const v = st.o[4 + i];
      const m = c.tmap[i];
      if (m === TGT_LT) outT[0] = Math.max(outT[0], v);
      else if (m === TGT_RT) outT[1] = Math.max(outT[1], v);
      else if (m >= 0 && m < 26 && v >= 0.5) bits |= 1 << m;
    }
    return { bits: bits >>> 0, a: st.o, lt: outT[0], rt: outT[1], tp: c.touch ? st.tp : null };
  }

  // ------------------------------------------------------------------ look
  function applyLook() {
    const s = S.settings;
    const theme = THEMES.some((x) => x[0] === s.theme) ? s.theme : 'midnight';
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.motion = s.motion === 'calm' ? 'calm' : 'full';
    if (V3.view) V3.view.setColours(v3Colours());
    I18N.setLang(s.lang || 'en');
    api.trayLabels({ open: t('tray.open'), quit: t('tray.quit'), updating: t('upd.installing'), rtl: I18N.lang === 'ar' });
  }
  function cssVar(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
  function svgUrl(svg) { return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`; }
  function wallStyle(name) {
    const line = cssVar('--wall-line');
    const acc = cssVar('--accent');
    const a = cssVar('--stage-a');
    const b = cssVar('--stage-b');
    const grad = `radial-gradient(120% 90% at 50% 30%, ${a}, ${b})`;
    switch (name) {
      case 'grid':
        return `background-image: ${svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="34" height="34"><path d="M34 0H0V34" fill="none" stroke="${line}" stroke-width="1"/></svg>`)}, ${grad};`;
      case 'dots':
        return `background-image: ${svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22"><circle cx="11" cy="11" r="1.2" fill="${line}"/></svg>`)}, ${grad};`;
      case 'waves': {
        let p = '';
        for (let i = 0; i < 18; i++) {
          const y = 20 + i * 34;
          let d = `M0 ${y}`;
          for (let x = 0; x <= 1200; x += 40) d += ` L${x} ${(y + Math.sin(x / 120 + i * 0.6) * 10).toFixed(1)}`;
          p += `<path d="${d}" fill="none" stroke="${line}" stroke-width="1.2"/>`;
        }
        return `background-image: ${svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="640" preserveAspectRatio="none">${p}</svg>`)}, ${grad}; background-size: cover, auto;`;
      }
      case 'topo': {
        let p = '';
        for (const [cx, cy, ph] of [[300, 220, 1.3], [900, 470, 2.1], [1080, 90, 0.7]]) {
          for (let r = 30; r < 420; r += 26) {
            let d = '';
            for (let k = 0; k <= 64; k++) {
              const th = (k / 64) * Math.PI * 2;
              const rr = r * (1 + 0.12 * Math.sin(3 * th + ph + r / 90) + 0.06 * Math.sin(5 * th - ph));
              d += `${k ? 'L' : 'M'}${(cx + Math.cos(th) * rr).toFixed(1)} ${(cy + Math.sin(th) * rr * 0.75).toFixed(1)}`;
            }
            p += `<path d="${d}Z" fill="none" stroke="${line}" stroke-width="1.1"/>`;
          }
        }
        return `background-image: ${svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="640">${p}</svg>`)}, ${grad}; background-size: cover, auto; background-position: center;`;
      }
      case 'aurora':
        return `background-image: radial-gradient(60% 50% at 18% 10%, ${acc}38, transparent 70%), radial-gradient(50% 45% at 85% 90%, ${cssVar('--accent-2')}30, transparent 70%), ${grad};`;
      case 'blueprint':
        return `background-image: ${svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><path d="M120 0H0V120" fill="none" stroke="${acc}40" stroke-width="1"/><path d="M24 0V120M48 0V120M72 0V120M96 0V120M0 24H120M0 48H120M0 72H120M0 96H120" fill="none" stroke="${acc}1c" stroke-width="0.7"/></svg>`)}, ${grad};`;
      case 'custom':
        return S.settings.customWallpaper ? `background-image: url("${S.settings.customWallpaper}"); background-size: cover; background-position: center;` : `background-image: ${grad};`;
      default:
        return `background-image: ${grad};`;
    }
  }

  // ------------------------------------------------------------------ small pieces
  function connLine(d) {
    const parts = [];
    if (d.conn === 'bt') parts.push(`<span>${I.bt}${esc(t('conn.bt'))}</span>`);
    else if (d.conn === 'usb') parts.push(`<span>${I.usb}${esc(t('conn.usb'))}</span>`);
    else parts.push(`<span>${esc(t('conn.unknown'))}</span>`);
    const b = d.batt || {};
    if (b.state === 'battery' && b.pct >= 0) parts.push(`<span>${I.batt(b.pct)}<span class="num">${b.pct}%</span></span>`);
    else if (b.state === 'charging') parts.push(`<span>${I.batt(b.pct >= 0 ? b.pct : 50, true)}${b.pct >= 0 ? `<span class="num">${b.pct}%</span>` : esc(t('batt.charging'))}</span>`);
    else if (b.state === 'full') parts.push(`<span>${I.batt(100)}${esc(t('batt.full'))}</span>`);
    return parts.join('');
  }
  function slider(id, label, value, min, max, step, fmt, help, disabled) {
    const p = ((value - min) / (max - min)) * 100;
    return `<div class="slider ${disabled ? 'dis' : ''}"><div class="lbl"><span>${esc(label)}</span>${help ? `<small>${esc(help)}</small>` : ''}</div>
      <input type="range" data-slide="${id}" min="${min}" max="${max}" step="${step}" value="${value}" style="--p:${p}%" ${disabled ? 'disabled' : ''}>
      <span class="val num" data-val="${id}">${fmt(value)}</span></div>`;
  }
  const pct = (v) => `${Math.round(v * 100)}%`;
  const FMT = { pct, force: (v) => `${v}/8`, start: (v) => `${v * 10}%`, hz: (v) => `${v} Hz` };
  function toggle(id, on, disabled) { return `<button class="switch ${on ? 'on' : ''}" data-toggle="${id}" ${disabled ? 'disabled' : ''} role="switch" aria-checked="${on}"></button>`; }
  function seg(id, value, options, cls = '') { return `<div class="seg ${cls}">${options.map(([v, l, dis]) => `<button class="${String(v) === String(value) ? 'on' : ''}" data-seg="${id}" data-v="${v}" ${dis ? 'disabled' : ''}>${esc(l)}</button>`).join('')}</div>`; }
  function keyName(skin, part) { return `${Art.glyph(skin, part)}<span>${esc(Art.label(skin, part))}</span>`; }
  function tgtName(skin, ti, out) {
    if (out && ti >= 0 && !targetParts(out).includes(partOf(ti))) return `<span class="kc off">${I.x}</span><span class="muted">${esc(t('map.notOn'))}</span>`;
    if (ti === -1 || ti == null) return `<span class="kc off">${I.x}</span><span class="muted">${esc(t('map.nothing'))}</span>`;
    return keyName(skin, partOf(ti));
  }
  function driversOk() {
    const dr = S.drivers;
    return !dr || dr.platform !== 'win32' || (dr.usbip && dr.usbip.ok);
  }

  // ------------------------------------------------------------------ header
  function statusPills() {
    const n = S.live.size;
    let conv = 0;
    let starting = 0;
    let err = 0;
    for (const k of S.live.keys()) {
      const c = cfgOf(k);
      if (!c.out) continue;
      const o = S.out.get(k) || {};
      if (o.state === 'on') conv++;
      else if (o.state === 'error') err++;
      else starting++;
    }
    let h = `<span class="pill ${n ? 'ok' : ''}"><i></i>${esc(n ? t('pill.connected', { n }) : t('pill.none'))}</span>`;
    if (err) h += `<span class="pill bad"><i></i>${esc(t('pill.problem'))}</span>`;
    else if (conv) h += `<span class="pill live"><i></i>${esc(t('pill.converting'))}</span>`;
    else if (starting) h += `<span class="pill warn"><i></i>${esc(t('pill.starting'))}</span>`;
    else h += `<span class="pill idle"><i></i>${esc(t('pill.idle'))}</span>`;
    return h;
  }
  function renderTop() {
    $('#top').innerHTML = `
      <div class="brand">${I.logo}<span class="wordmark">Pad<em>shift</em></span>${S.demo ? `<span class="demo-badge">${esc(t('demo'))}</span>` : ''}</div>
      <div class="pills" id="pills" style="--ph:${phase(1600)}">${statusPills()}</div>
      <div class="tb-spacer"></div>
      <button class="tb-btn kofi" data-act="kofi" title="${esc(t('kofi.title'))}" aria-label="${esc(t('kofi.title'))}">${I.coffee}<span>${esc(t('kofi.short'))}</span></button>
      <button class="tb-btn" data-act="raw" title="${esc(t('raw.title'))}">${I.list}<span>${esc(t('raw.short'))}</span></button>
      <button class="tb-btn ${S.sheet === 'settings' ? 'active' : ''}" data-act="settings" title="${esc(t('nav.settings'))}">${I.gear}<span>${esc(t('nav.settings'))}</span></button>
      <div class="winbtns">
        <button class="tb-btn w" data-act="win-min" title="${esc(t('win.min'))}">${I.min}</button>
        <button class="tb-btn w" data-act="win-max" title="${esc(t('win.max'))}">${I.max}</button>
        <button class="tb-btn w close" data-act="win-close" title="${esc(t('win.close'))}">${I.close}</button>
      </div>`;
  }
  function refreshPills() {
    const p = $('#pills');
    if (p) { p.innerHTML = statusPills(); p.style.setProperty('--ph', phase(1600)); }
  }

  // ------------------------------------------------------------------ the two pictures
  const PADS = { in: null, out: null };
  let padKey = null;
  function padFor(side, skin) {
    let p = PADS[side];
    if (!p || p.id !== skin) {
      p = Art.mount(skin);
      PADS[side] = p;
    }
    return p;
  }
  function setInLight(rgb) {
    if (PADS.in) Art.setLight(PADS.in, rgb);
    if (V3.view) V3.view.setLight(rgb);
  }
  function ledFor(key) {
    const d = S.live.get(key);
    if (!d || !d.caps || !d.caps.rgb) return null;
    const c = cfgOf(key).led;
    if (c.mode === 2) return null;
    const fb = S.fb.get(key);
    if (c.mode === 0 && fb && fb.led) return fb.led;
    return [c.r, c.g, c.b].map((v) => Math.round(v * (c.bright ?? 1)));
  }

  function menuInput() {
    let h = '<div class="menu" data-menu="input">';
    for (const [k, d] of S.live) {
      h += `<button class="mi ${k === S.selected ? 'on' : ''}" data-act="select" data-key="${esc(k)}">${Art.img(skinOf(k).skin)}
        <span class="mt"><b>${esc(displayName(k, d))}</b><small>${connLine(d)}</small></span></button>`;
    }
    h += `<button class="mi link" data-act="raw"><span class="mt"><b>${esc(t('input.missing'))}</b><small>${esc(t('input.missing.sub'))}</small></span></button>`;
    return h + '</div>';
  }
  function menuTarget(c) {
    let h = '<div class="menu" data-menu="target">';
    for (const tg of TARGETS()) {
      const sel = c.ui.on && c.ui.target === tg.id;
      h += `<button class="mi ${sel ? 'on' : ''}" data-act="target" data-v="${tg.id}">${Art.img(tg.skin)}
        <span class="mt"><b>${esc(t(`tgt.${tg.id}`))}</b><small>${esc(t(`tgt.${tg.id}.sub`))}</small></span></button>`;
    }
    h += `<button class="mi ${c.ui.on ? '' : 'on'}" data-act="target" data-v="off"><span class="art-img offimg">${I.power}</span>
      <span class="mt"><b>${esc(t('tgt.off'))}</b><small>${esc(t('tgt.off.sub'))}</small></span></button>`;
    return h + '</div>';
  }
  function menuSkin(key) {
    const c = cfgOf(key);
    const auto = Art.pick(S.live.get(key));
    let h = `<div class="menu small" data-menu="skin"><div class="mh">${esc(t('skin.title'))}</div>
      <button class="mi ${!c.ui.skin ? 'on' : ''}" data-act="skin" data-v="">${Art.img(auto.skin)}<span class="mt"><b>${esc(t('skin.auto'))}</b><small>${esc(Art.skin(auto.skin).name)}</small></span></button>`;
    for (const id of Art.skins()) {
      if (Art.skin(id).hidden) continue;   // Xbox One shares the Xbox One / Series picture
      h += `<button class="mi ${c.ui.skin === id ? 'on' : ''}" data-act="skin" data-v="${id}">${Art.img(id)}<span class="mt"><b>${esc(Art.skin(id).name)}</b></span></button>`;
    }
    return h + '</div>';
  }

  function outStateLine(key) {
    const c = cfgOf(key);
    if (!c.out) return `<span class="state idle"><i></i>${esc(t('out.off.line'))}</span>`;
    const o = S.out.get(key) || {};
    const name = t(`tgt.${c.ui.target}`);
    if (o.state === 'on') return `<span class="state on"><i></i>${esc(t('out.on.line', { name }))}</span>`;
    if (o.state === 'error') return `<span class="state bad"><i></i>${esc(t('out.error', { err: o.err || '?' }))}</span>`;
    if (o.state === 'waiting') return `<span class="state warn"><i></i>${esc(t('out.waiting'))}</span>`;
    return `<span class="state warn"><i></i>${esc(t('out.starting'))}</span>`;
  }

  // ------------------------------------------------------------------ 3D view (optional; loaded the first time it's turned on)
  const V3 = { mod: null, view: null, failed: false, busy: null, lost: [] };
  function use3d() { return !!S.settings.view3d && !V3.failed; }
  function v3Colours() { return { accent: cssVar('--accent'), glow: cssVar('--glow'), hl: cssVar('--hl') }; }
  function off3d(failed) {
    if (V3.view) {
      V3.view.dispose();
      V3.view = null;
    }
    if (PADS.in) PADS.in.host.classList.remove('under3d');
    if (failed && !V3.failed) {
      V3.failed = true;
      toast(t('v3d.nogl'));
      renderWork();
    }
  }
  // the graphics driver dropped the 3D view: build it again; give up only if it keeps happening
  function lost3d() {
    const now = Date.now();
    V3.lost = V3.lost.filter((x) => now - x < 60000);
    V3.lost.push(now);
    if (V3.lost.length >= 3) return off3d(true);
    off3d();
    setTimeout(() => { if (use3d() && !V3.view) renderWork(); }, 400);
    return undefined;
  }
  function ensure3d() {
    if (V3.view) return Promise.resolve(V3.view);
    if (!V3.busy) {
      // (cleared once it has settled: when view3d.js is already loaded this runs without waiting,
      // and a "finally" inside would clear it before it was even set)
      const p = (async () => {
        try {
          V3.mod = V3.mod || (await import('./view3d.js'));
          const v = V3.mod.create({ onLost: () => { if (V3.view === v) lost3d(); }, loadModel: (id) => api.artModel((Art.skin(id) || {}).model3d || id) });
          V3.view = v;
          v.setColours(v3Colours());
          return v;
        } catch (e) {
          off3d(true);
          return null;
        }
      })();
      V3.busy = p;
      p.finally(() => { if (V3.busy === p) V3.busy = null; });
    }
    return V3.busy;
  }
  // put the 3D view in the input card (the flat picture stays underneath, hidden, until 3D is ready)
  function place3d(key, skin, pin) {
    if (!use3d()) {
      if (V3.view) off3d();
      return;
    }
    const put = (v) => {
      const sl = $('#slot-in');
      if (!v || v !== V3.view || !sl || S.selected !== key || !use3d()) return;
      if (v.host.parentNode !== sl) {
        sl.appendChild(v.host);
        v.redraw();
      }
      v.setLight(ledFor(key));
      const st = S.states.get(key);
      if (st) v.update(st);
      if (v.ready && v.skin === skin) return;
      v.setSkin(skin, Art.svgText(skin), Art.skin(skin)).then(() => {
        if (V3.view !== v || !v.ready || v.skin !== skin) return;
        v.host.classList.add('shown');
        if (PADS.in === pin) pin.host.classList.add('under3d');
        applyHover();
      }, () => {
        // this one controller couldn't be shown in 3D: its flat picture stays, 3D stays on for the others
        if (V3.view !== v || v.skin !== skin) return;
        v.host.classList.remove('shown');
        if (PADS.in === pin) pin.host.classList.remove('under3d');
      });
    };
    if (V3.view) put(V3.view);
    else ensure3d().then(put);
  }

  function renderWork() {
    const el = $('#work');
    const wall = `<div class="wall" style='${wallStyle(S.settings.wallpaper)}'></div>`;
    const key = S.selected;
    const d = key && S.live.get(key);
    if (!d) {
      PADS.in = null;
      PADS.out = null;
      padKey = null;
      Motion.prev = null;
      if (V3.view) V3.view.host.remove();
      el.innerHTML = `${wall}<div class="empty">
        <div class="empty-art"><div class="ring"></div><div class="ring r2"></div>${Art.img('xboxseries')}${Art.img('ps5')}</div>
        <h1>${esc(t('empty.title'))}</h1>
        <p class="lead">${esc(t('empty.body'))}</p>
        <div class="tips">
          <div class="tip"><b>${esc(t('empty.wired'))}</b><span>${esc(t('empty.wired.body'))}</span></div>
          <div class="tip"><b>${esc(t('empty.wireless'))}</b><span>${esc(t('empty.wireless.body'))}</span></div>
          <div class="tip"><b>${esc(t('empty.old'))}</b><span>${esc(t('empty.old.body'))}</span></div>
        </div>
        <button class="btnx ghost" data-act="raw">${I.list}${esc(t('empty.raw'))}</button>
      </div>`;
      return;
    }
    const c = cfgOf(key);
    const sk = skinOf(key);
    const tsk = targetSkin(key);
    const on = !!c.out;
    const st = S.states.get(key);
    el.innerHTML = `${wall}
      <div class="duo ${on ? 'is-on' : 'is-off'}">
        <section class="card padcard in">
          <header>
            <div class="eyebrow">${esc(t('card.in'))}</div>
            <button class="picker" data-act="menu" data-v="input">
              <span class="pk-name">${esc(displayName(key, d))}</span>${I.chev}
            </button>
            ${S.menu === 'input' ? menuInput() : ''}
          </header>
          <div class="padslot" id="slot-in" data-side="in">${viewSwitch(d)}</div>
          <footer>
            <div class="meta">${connLine(d)}<span class="hz"><b class="num" id="hz">${st ? st.hz : d.hz || 0}</b> Hz</span></div>
            <div class="skinpick">
              ${sk.guessed ? `<span class="guess" title="${esc(t('skin.guessed.help'))}">${esc(t('skin.guessed'))}</span>` : ''}
              <button class="linkbtn" data-act="menu" data-v="skin">${esc(t('skin.change'))}</button>
              ${S.menu === 'skin' ? menuSkin(key) : ''}
            </div>
          </footer>
        </section>
        <div class="bridge" style="--ph:${phase(1500)};--ph3:${phase(3000)}">
          <div class="flow"><i></i><i></i><i></i></div>
          <button class="power ${on ? 'on' : ''}" data-act="power" title="${esc(t(on ? 'power.off' : 'power.on'))}" aria-pressed="${on}">${I.power}</button>
          <div class="powlbl">${esc(t(on ? 'power.isOn' : 'power.isOff'))}</div>
        </div>
        <section class="card padcard out">
          <header>
            <div class="eyebrow">${esc(t('card.out'))}</div>
            <button class="picker" data-act="menu" data-v="target">
              <span class="pk-name">${esc(on ? t(`tgt.${c.ui.target}`) : t('tgt.asIs'))}</span>${I.chev}
            </button>
            ${S.menu === 'target' ? menuTarget(c) : ''}
          </header>
          <div class="padslot" id="slot-out" data-side="out">
            <div class="scanbox" style="--ph:${phase(4800)}"><i class="scan"></i></div>
            ${on ? '' : `<div class="offnote"><b>${esc(t('out.offTitle'))}</b><span>${esc(t('out.offBody', { name: t(`tgt.${c.ui.target}`) }))}</span>
              <button class="btnx primary" data-act="power">${I.power}${esc(t('power.turnOn', { name: t(`tgt.${c.ui.target}`) }))}</button></div>`}
          </div>
          <footer>
            <div class="meta" id="outstate">${outStateLine(key)}</div>
            ${on && !driversOk() ? `<button class="btnx primary sm" data-act="install-drivers" ${S.busy.drivers ? 'disabled' : ''}>${esc(S.busy.drivers ? t('drv.working') : t('out.install'))}</button>` : ''}
          </footer>
        </section>
      </div>
      ${statusBar(key)}`;

    // put the live pictures in (kept between renders, so nothing flickers)
    const pin = padFor('in', sk.skin);
    const pout = padFor('out', tsk);
    if (padKey !== key) {
      for (const p of [pin, pout]) {
        p.lastBits = -1;
        p.lastStick = [9, 9, 9, 9];
      }
      padKey = key;
    }
    $('#slot-in').appendChild(pin.host);
    $('#slot-out').appendChild(pout.host);
    pin.host.classList.toggle('under3d', use3d() && !!V3.view && V3.view.ready && V3.view.skin === sk.skin);
    place3d(key, sk.skin, pin);
    pout.host.classList.toggle('dim', !on);
    Art.setLight(pin, ledFor(key));
    const fb = S.fb.get(key);
    const tFam = Art.family(tsk);
    Art.setLight(pout, on && tFam === 'ps' && fb && fb.led ? fb.led : null);
    if (st) liveUpdate(key, st);
    applyHover();
    Motion.afterWork(key, on, tsk, pin, pout);
  }

  function viewSwitch(d) {
    const on = use3d();
    const gyro = !!(d && d.caps && d.caps.gyro);
    return `<div class="viewsw">
        ${on && gyro ? `<button class="vbtn" data-act="recenter3d" title="${esc(t('v3d.recenter'))}" aria-label="${esc(t('v3d.recenter'))}">${I.recenter}</button>` : ''}
        <button class="vbtn ${on ? 'on' : ''}" data-act="view3d" aria-pressed="${on}" title="${esc(t('v3d.btn.help'))}">3D</button>
      </div>
      ${on ? `<div class="v3hint">${esc(t(gyro ? 'v3d.tilt' : 'v3d.drag'))}</div>` : ''}`;
  }

  // ------------------------------------------------------------------ bottom bar: speed and delay
  function statusBar(key) {
    const s = S.settings;
    return `<div class="statusbar">
      <span class="sb-hint">${esc(t('hint.click'))}</span>
      <div class="sb-right">
        <span class="sb-item" title="${esc(t('bar.rate.help'))}">${esc(t('bar.rate'))} <b class="num" id="sb-hz">–</b></span>
        <span class="sb-item" title="${esc(t('bar.delay.help'))}"><i class="sb-dot" id="sb-dot"></i>${esc(t('bar.delay'))} <b class="num" id="sb-lat">–</b></span>
        <span class="sb-speed" title="${esc(t('bar.speed.help'))}">${esc(t('bar.speed'))}${seg('s.perfHz', s.perfHz, [[500, t('bar.s500')], [1000, t('bar.s1000')], [2000, t('bar.s2000')]], 'mini')}</span>
      </div></div>`;
  }
  // the readouts change a few times a second at most: numbers flickering at 80 Hz can't be read anyway
  let barAt = 0;
  let hzAt = 0;
  function updateBar(key, st, force) {
    const hz = $('#sb-hz');
    if (!hz) return;
    const now = performance.now();
    if (!force && hz.__t && now - barAt < 250) return;
    barAt = now;
    setText(hz, `${st.hz || 0} Hz`);
    const lat = $('#sb-lat');
    const dot = $('#sb-dot');
    const c = cfgOf(key);
    lat.classList.toggle('num', !!c.out);
    if (!c.out) {
      setText(lat, t('bar.direct'));
      setCls(dot, 'sb-dot idle');
    } else if (st.lat >= 0 && st.loop > 0) {
      // the time Padshift holds a report: processing + waiting for the next read (half a turn on average)
      const ms = st.lat / 1000 + 500 / st.loop;
      setText(lat, `${ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms`);
      setCls(dot, `sb-dot ${ms <= 2 ? 'good' : ms <= 6 ? 'ok' : 'slow'}`);
    } else {
      setText(lat, '–');
      setCls(dot, 'sb-dot idle');
    }
  }

  // ------------------------------------------------------------------ side panel
  function section(id, title, body, extra = '') {
    const open = S.open[id];
    return `<section class="card acc ${open ? 'open' : ''} ${S.accJust === id ? 'just' : ''}" data-sec="${id}">
      <button class="acc-h" data-act="acc" data-v="${id}"><span>${title}</span>${extra}${I.chev}</button>
      ${open ? `<div class="acc-b">${body}</div>` : ''}</section>`;
  }

  function secMap(d, key, c) {
    const sk = skinOf(key).skin;
    const tsk = targetSkin(key);
    let changed = 0;
    let rows = '';
    for (const p of sourceParts(d)) {
      const ti = srcTarget(c, p);
      const dflt = isDefault(p, ti);
      if (!dflt) changed++;
      rows += `<button class="maprow ${dflt ? '' : 'changed'}" data-act="pop-row" data-part="${p}" data-src="${p}">
        <span class="k">${keyName(sk, p)}</span><span class="arr">→</span><span class="k">${tgtName(tsk, ti, targetById(c.ui.target).out)}</span></button>`;
    }
    let h = '';
    if (!c.out) h += `<div class="note">${esc(t('map.offNote'))}</div>`;
    h += `<div class="btnrow"><button class="btnx sm" data-act="resetmap" ${changed ? '' : 'disabled'}>${I.reset}${esc(t('map.reset'))}</button>
      <button class="btnx sm" data-act="swapab">${esc(t('map.swapAB'))}</button></div>
      <div class="maplist">${rows}</div>`;
    return section('map', esc(t('sec.map')), h, changed ? `<span class="count">${changed}</span>` : '');
  }

  function effectEditor(side, e, tr) {
    const id = `tr.${side}`;
    const name = side === 'b' ? t('adapt.both') : t(side === 'l' ? 'adapt.l2' : 'adapt.r2');
    const ed = side === 'b' ? 'l' : side;
    const STRENGTH = [['off', 0], ['vsoft', 1], ['soft', 3], ['medium', 5], ['hard', 7], ['rigid', 8]];
    const curStrength = e.effect === 'off' ? 'off' : (STRENGTH.find(([, v]) => v === e.force) || [''])[0];
    const usesSpeed = e.effect === 'vibrate' || e.effect === 'auto';
    return `<div class="trig-ed">
      <div class="ed-h"><b>${esc(name)}</b><button class="btnx sm ghost" data-act="trytrig">${esc(t('adapt.try'))}</button></div>
      <div class="effects">${EFFECTS.map((x) => `<button class="eff ${e.effect === x ? 'on' : ''}" data-eff="${ed}" data-v="${x}"><span class="ei ei-${x}"></span>${esc(t(`eff.${x}`))}</button>`).join('')}</div>
      ${e.effect !== 'off' ? `
        <div class="lbl2">${esc(t('adapt.strength'))}</div>
        <div class="chips">${STRENGTH.map(([n, v]) => `<button class="chip ${curStrength === n ? 'on' : ''}" data-strength="${ed}" data-v="${v}">${esc(t(`str.${n}`))}</button>`).join('')}</div>
        ${slider(`${id === 'tr.b' ? 'tr.l' : id}.force`, t('adapt.force'), e.force, 1, 8, 1, FMT.force)}
        ${slider(`${id === 'tr.b' ? 'tr.l' : id}.start`, t('adapt.start'), e.start, 0, 9, 1, FMT.start, t('adapt.start.help'))}
        ${usesSpeed ? slider(`${id === 'tr.b' ? 'tr.l' : id}.speed`, t('adapt.speed'), e.speed || 12, 1, 40, 1, FMT.hz) : ''}` : `<p class="help">${esc(t('adapt.normal'))}</p>`}
    </div>`;
  }

  function secAdapt(d, key, c) {
    const tr = c.ui.trig;
    const outPs5 = c.out === 3;
    let h = `<div class="row"><span>${esc(t('adapt.source'))}</span>${seg('tr.mode', tr.mode, [['game', t('adapt.game')], ['custom', t('adapt.custom')], ['off', t('adapt.off')]])}</div>`;
    if (tr.mode === 'game') {
      h += `<div class="note">${esc(outPs5 ? t('adapt.gameOk') : t('adapt.gameNeedsPs5'))}</div>`;
      if (!outPs5) h += `<div class="btnrow"><button class="btnx sm primary" data-act="trmode-custom">${esc(t('adapt.useMine'))}</button></div>`;
    }
    if (tr.mode === 'custom') {
      if (!outPs5 && c.out) h += `<div class="note">${esc(t('adapt.xinputNote'))}</div>`;
      if (!c.out) h += `<div class="note">${esc(t('adapt.offNote'))}</div>`;
      h += `<div class="row"><div class="lbl"><span>${esc(t('adapt.link'))}</span><small>${esc(t('adapt.link.help'))}</small></div>${toggle('tr.link', tr.link)}</div>`;
      if (tr.link) h += effectEditor('b', tr.l, tr);
      else h += effectEditor('l', tr.l, tr) + effectEditor('r', tr.r, tr);
      h += `<details class="more" ${S.open.trMore ? 'open' : ''} data-more="trMore"><summary>${esc(t('more.options'))}</summary><div class="more-in">
        <div class="row"><div class="lbl"><span>${esc(t('adapt.activation'))}</span><small>${esc(t(tr.activation === 'threshold' ? 'adapt.act.threshold.help' : 'adapt.act.always.help'))}</small></div>
          ${seg('tr.activation', tr.activation, [['always', t('adapt.act.always')], ['threshold', t('adapt.act.threshold')]])}</div></div></details>`;
    }
    h += `<p class="help safe">${esc(t('adapt.safety'))}</p>`;
    return section('adapt', esc(t('sec.adapt')), h, `<span class="tag">DualSense</span>`);
  }

  function secAdvanced(d, key, c) {
    const side = S.stickSide;
    const s = side === 'l' ? c.ls : c.rs;
    const id = side === 'l' ? 'ls' : 'rs';
    const thr = c.ui.trig.mode === 'custom' && c.ui.trig.activation === 'threshold' && d.type === 'ps5';
    let h = `<div class="lbl2">${esc(t('adv.sticks'))}</div>
      <div class="duo2">
        <button class="preview-stick ${side === 'l' ? 'sel' : ''}" data-act="stickside" data-v="l" id="pv-l"><div class="cross"></div><div class="ring"></div><div class="dz"></div><i class="dot raw"></i><i class="dot out"></i><span>${esc(t('stick.left'))}</span></button>
        <button class="preview-stick ${side === 'r' ? 'sel' : ''}" data-act="stickside" data-v="r" id="pv-r"><div class="cross"></div><div class="ring"></div><div class="dz"></div><i class="dot raw"></i><i class="dot out"></i><span>${esc(t('stick.right'))}</span></button>
      </div><p class="help">${esc(t('stick.preview'))}</p>
      ${slider(`${id}.in`, t('stick.dead'), s.in, 0, 0.5, 0.01, pct, t('stick.dead.help'))}
      <details class="more" ${S.open.stMore ? 'open' : ''} data-more="stMore"><summary>${esc(t('more.options'))}</summary><div class="more-in">
      ${slider(`${id}.out`, t('stick.outer'), s.out, 0, 0.3, 0.01, pct, t('stick.outer.help'))}
      ${slider(`${id}.anti`, t('stick.anti'), s.anti, 0, 0.4, 0.01, pct, t('stick.anti.help'))}
      <div class="row"><span>${esc(t('stick.curve'))}</span>${seg(`${id}.curve`, s.curve, [[0, t('curve.0')], [1, t('curve.1')], [2, t('curve.2')]])}</div>
      <div class="row"><span>${esc(t('stick.invY'))}</span>${toggle(`${id}.iy`, s.iy)}</div>
      <div class="row"><span>${esc(t('stick.invX'))}</span>${toggle(`${id}.ix`, s.ix)}</div>
      <div class="row"><span>${esc(t('stick.swap'))}</span>${toggle('swap', c.swap)}</div>
      <div class="lbl2">${esc(t('adv.triggers'))}</div>
      <div class="trigbars">${['lt', 'rt'].map((x) => `<div class="trigbar" id="tb-${x}"><div class="b"><i></i></div><div class="b out"><i></i></div><span>${esc(t(x === 'lt' ? 'trig.left' : 'trig.right'))}</span></div>`).join('')}</div>`;
    for (const [x, i] of [['lt', 0], ['rt', 1]]) {
      const tc = c[x];
      h += `<div class="sub"><b>${esc(t(x === 'lt' ? 'trig.left' : 'trig.right'))}</b>
        ${slider(`dead.${i}`, t('trig.dead'), c.ui.dead[i], 0, 0.6, 0.01, pct, thr ? t('trig.dead.thr') : '')}
        ${slider(`${x}.max`, t('trig.max'), tc.max, 0.3, 1, 0.01, pct)}
        <div class="row"><div class="lbl"><span>${esc(t('trig.hair'))}</span><small>${esc(t('trig.hair.help'))}</small></div>${toggle(`${x}.hair`, tc.hair)}</div></div>`;
    }
    h += '</div></details>';
    if (!c.out) h += `<div class="note">${esc(t('map.offNote'))}</div>`;
    return section('adv', esc(t('sec.adv')), h);
  }

  function secFeel(d, key, c) {
    const caps = d.caps || {};
    const fb = S.fb.get(key);
    let h = `<div class="lbl2">${esc(t('light.title'))}</div>`;
    if (!caps.rgb) h += `<p class="help">${esc(t('light.none'))}</p>`;
    else {
      const l = c.led;
      h += `<div class="row">${seg('led.mode', l.mode, [[0, t('light.game')], [1, t('light.mine')], [2, t('light.off')]], 'wide')}</div>`;
      if (l.mode !== 2) {
        const colors = ['#3a6eff', '#22d3ee', '#a46bff', '#ff2d92', '#ff3b30', '#ff9f0a', '#ffd60a', '#34c759', '#ffffff'];
        const cur = '#' + [l.r, l.g, l.b].map((v) => v.toString(16).padStart(2, '0')).join('');
        h += `<div class="swatches">${colors.map((x) => `<button class="sw ${x === cur ? 'on' : ''}" style="background:${x}" data-color="${x}"></button>`).join('')}
          <label class="sw custom"><input type="color" data-colorpick value="${cur}"></label></div>
          ${slider('led.bright', t('light.bright'), l.bright, 0.05, 1, 0.01, pct)}`;
        if (fb && fb.led && l.mode === 0) h += `<div class="fbline">${esc(t('light.fromGame'))} <span class="ledsw" style="background:rgb(${fb.led.join(',')})"></span></div>`;
      }
    }
    if (caps.player) h += `<div class="row"><span>${esc(t('player.title'))}</span>${seg('player', c.player, [[0, t('player.auto')], [1, '1'], [2, '2'], [3, '3'], [4, '4']])}</div>`;
    h += `<div class="lbl2">${esc(t('rumble.title'))}</div>`;
    if (!caps.rumble) h += `<p class="help">${esc(t('rumble.none'))}</p>`;
    else {
      h += `<div class="row"><span>${esc(t('rumble.on'))}</span>${toggle('rumbleOn', c.rumbleOn)}</div>
        ${slider('rumble', t('rumble.strength'), c.rumble, 0, 2, 0.05, pct)}
        <div class="fbline"><button class="btnx sm" data-act="rumbletest">${esc(t('rumble.test'))}</button>
        <span class="meter"><i id="rum-low"></i></span><span class="meter"><i id="rum-high"></i></span></div>`;
    }
    if (!caps.adaptive) h += `<div class="row"><div class="lbl"><span>${esc(t('adapt.feel'))}</span><small>${esc(t('adapt.feel.help'))}</small></div>${toggle('triggerFeel', c.triggerFeel)}</div>`;
    h += `<div class="lbl2">${esc(t('motion.title'))}</div>`;
    if (caps.gyro) h += `<div class="row"><span>${esc(t('motion.gyro'))}</span>${toggle('motion', c.motion)}</div>`;
    else h += `<p class="help">${esc(t('motion.none'))}</p>`;
    if (caps.touch) h += `<div class="row"><span>${esc(t('motion.touch'))}</span>${toggle('touch', c.touch)}</div>`;
    return section('feel', esc(t('sec.feel')), h);
  }

  function secHide(d, key) {
    const hidden = !!S.settings.hidden[key];
    const hasHid = !S.drivers || S.drivers.platform !== 'win32' || (S.drivers.hidhide && S.drivers.hidhide.ok);
    const h = `<div class="row"><div class="lbl"><span>${esc(t('hide.title'))}</span><small>${esc(t('hide.body'))}</small></div>${toggle('hide', hidden, !hasHid || S.busy.hide)}</div>
      ${!hasHid ? `<div class="note warn">${esc(t('hide.needs'))}</div>` : ''}
      ${Art.family(skinOf(key).skin) === 'xbox' ? `<div class="note">${esc(t('hide.xbox'))}</div>` : ''}
      ${S.busy.hideMsg ? `<div class="note bad">${esc(S.busy.hideMsg)}</div>` : ''}`;
    return section('hide', esc(t('sec.hide')), h, hidden ? `<span class="tag ok">${esc(t('hide.on'))}</span>` : '');
  }

  function renderSide() {
    const el = $('#side');
    const key = S.selected;
    const d = key && S.live.get(key);
    if (!d) {
      el.innerHTML = `<section class="card side-empty"><h3>${esc(t('side.empty.title'))}</h3><p>${esc(t('side.empty.body'))}</p></section>`;
      return;
    }
    const c = cfgOf(key);
    const scroll = el.scrollTop;
    let h = secMap(d, key, c);
    if (d.caps && d.caps.adaptive) h += secAdapt(d, key, c);
    h += secAdvanced(d, key, c);
    h += secFeel(d, key, c);
    if (c.out) h += secHide(d, key);
    el.innerHTML = h;
    el.scrollTop = scroll;
    liveBits();
  }

  // ------------------------------------------------------------------ remap popover
  function openPop(side, part, x, y) {
    const key = S.selected;
    const d = S.live.get(key);
    if (!d) return;
    if (side === 'in' && !sourceParts(d).includes(part)) return;
    const c = cfgOf(key);
    if (side === 'out' && !targetParts(c.out || targetById(c.ui.target).out).includes(part)) return;
    S.pop = { side, part, x, y };
    renderPop();
  }
  function renderPop() {
    const el = $('#pop');
    if (!S.pop || !S.selected || !S.live.get(S.selected)) {
      el.innerHTML = '';
      el.className = '';
      return;
    }
    const key = S.selected;
    const d = S.live.get(key);
    const c = cfgOf(key);
    const sk = skinOf(key).skin;
    const tsk = targetSkin(key);
    const out = c.out || targetById(c.ui.target).out;
    const { side, part } = S.pop;
    let h = '';
    if (side === 'in') {
      const cur = srcTarget(c, part);
      const opt = (ti) => `<button class="opt ${cur === ti ? 'on' : ''} ${isDefault(part, ti) ? 'dflt' : ''}" data-pick="${ti}">${ti === -1 ? tgtName(tsk, -1) : keyName(tsk, partOf(ti))}</button>`;
      const parts = targetParts(out);
      const btns = parts.filter((p) => p !== 'lt' && p !== 'rt');
      h = `<div class="pop-h"><span class="k">${keyName(sk, part)}</span><span class="muted">${esc(t('pop.sends'))}</span></div>
        <div class="pop-g">${btns.map((p) => opt(partIndex(p))).join('')}</div>
        <div class="pop-l">${esc(t('pop.triggers'))}</div><div class="pop-g">${opt(TGT_LT)}${opt(TGT_RT)}${opt(-1)}</div>
        <div class="pop-f"><button class="btnx sm" data-pick="${partIndex(part)}">${I.reset}${esc(t('pop.default'))}</button></div>`;
    } else {
      const ti = partIndex(part);
      const srcs = sourcesOf(key, part);
      h = `<div class="pop-h"><span class="k">${keyName(tsk, part)}</span><span class="muted">${esc(t('pop.pressedBy'))}</span></div>
        <div class="pop-g">${sourceParts(d).map((p) => `<button class="opt ${srcs.includes(p) ? 'on' : ''} ${isDefault(p, ti) ? 'dflt' : ''}" data-src-pick="${p}">${keyName(sk, p)}</button>`).join('')}</div>
        <div class="pop-f"><button class="btnx sm" data-src-pick="">${I.x}${esc(t('pop.none'))}</button></div>`;
    }
    el.className = 'open';
    el.innerHTML = `<div class="pop card">${h}</div>`;
    const box = el.firstElementChild;
    const r = box.getBoundingClientRect();
    const px = clamp(S.pop.x + 14, 12, window.innerWidth - r.width - 12);
    const py = clamp(S.pop.y - 20, 60, window.innerHeight - r.height - 12);
    box.style.left = `${px}px`;
    box.style.top = `${py}px`;
  }
  function closePop() {
    if (!S.pop) return;
    S.pop = null;
    renderPop();
  }
  function afterRemap(key) {
    pushCfg(key, true);
    renderSide();
    renderPop();
    applyHover();
  }

  // hover on either picture lights the linked button(s) on the other one
  function applyHover() {
    const key = S.selected;
    if (!key || !PADS.in || !PADS.out) return;
    const hv = S.hover;
    let a = [];
    let b = [];
    if (hv && hv.side === 'in') {
      a = [hv.part];
      const ti = srcTarget(cfgOf(key), hv.part);
      if (ti != null && ti >= 0) b = [partOf(ti)];
    } else if (hv && hv.side === 'out') {
      b = [hv.part];
      a = sourcesOf(key, hv.part);
    }
    if (S.pop) {
      if (S.pop.side === 'in') a.push(S.pop.part);
      else b.push(S.pop.part);
    }
    Art.highlight(PADS.in, a);
    Art.highlight(PADS.out, b);
    if (V3.view) V3.view.highlight(a);
    const tip = $('#tip');
    if (hv && !S.pop) {
      const sk = skinOf(key).skin;
      const tsk = targetSkin(key);
      let txt;
      if (hv.side === 'in') {
        const ti = srcTarget(cfgOf(key), hv.part);
        txt = `<span class="k">${keyName(sk, hv.part)}</span><span class="arr">→</span><span class="k">${tgtName(tsk, ti, targetById(cfgOf(key).ui.target).out)}</span>`;
      } else {
        const srcs = sourcesOf(key, hv.part);
        txt = `<span class="k">${srcs.length ? srcs.map((p) => keyName(sk, p)).join(' ') : tgtName(sk, -1)}</span><span class="arr">→</span><span class="k">${keyName(tsk, hv.part)}</span>`;
      }
      tip.innerHTML = txt;
      tip.classList.add('show');
    } else tip.classList.remove('show');
  }

  // ------------------------------------------------------------------ live updates (no re-render)
  function liveUpdate(key, st) {
    updateBar(key, st);
    if (PADS.in) {
      Art.update(PADS.in, { bits: st.b, a: st.a, lt: st.a[4], rt: st.a[5], tp: st.tp });
    }
    if (V3.view && V3.view.host.isConnected) V3.view.update(st);
    if (PADS.out) {
      const c = cfgOf(key);
      if (c.out) Art.update(PADS.out, outputState(key, st));
      else Art.update(PADS.out, { bits: 0, a: [0, 0, 0, 0], lt: 0, rt: 0, tp: [[0, 0, 0], [0, 0, 0]] });
    }
  }
  function liveBits() {
    const key = S.selected;
    const st = key && S.states.get(key);
    if (!st) return;
    const hz = $('#hz');
    if (hz && (!hz.__t || performance.now() - hzAt > 250)) {
      hzAt = performance.now();
      setText(hz, String(st.hz));
    }
    if (S.open.adv) {
      const c = cfgOf(key);
      for (const side of ['l', 'r']) {
        const pv = $(`#pv-${side}`);
        if (!pv) continue;
        const i = side === 'l' ? 0 : 2;
        const place = (dot, v) => {
          setCss(dot, 'left', `${(50 + v[0] * 40).toFixed(1)}%`);
          setCss(dot, 'top', `${(50 + v[1] * 40).toFixed(1)}%`);
        };
        place($('.dot.raw', pv), [st.a[i], st.a[i + 1]]);
        place($('.dot.out', pv), [st.o[i], st.o[i + 1]]);
        const s = side === 'l' ? c.ls : c.rs;
        const dz = $('.dz', pv);
        setCss(dz, 'width', `${s.in * 80}%`);
        setCss(dz, 'height', `${s.in * 80}%`);
        // light up the dead zone while the stick rests inside it
        const mag = Math.hypot(st.a[i], st.a[i + 1]);
        pv.classList.toggle('indz', s.in > 0 && mag > 0.004 && mag < s.in);
      }
      for (const [x, i] of [['lt', 4], ['rt', 5]]) {
        const tb = $(`#tb-${x}`);
        if (!tb) continue;
        const bars = tb.querySelectorAll('.b i');
        setCss(bars[0], 'height', `${Math.round(Math.max(0, st.a[i]) * 100)}%`);
        setCss(bars[1], 'height', `${Math.round(Math.max(0, st.o[i]) * 100)}%`);
      }
    }
    if (S.open.feel) {
      const l = $('#rum-low');
      const h = $('#rum-high');
      if (l && st.rum) {
        setCss(l, 'width', `${Math.round((st.rum[0] / 255) * 100)}%`);
        setCss(h, 'width', `${Math.round((st.rum[1] / 255) * 100)}%`);
      }
    }
  }
  // live states arrive ~80 times a second; the screen is drawn at most once per frame
  let liveRaf = 0;
  function onStates(list) {
    for (const st of list) S.states.set(st.k, st);
    if (!liveRaf) liveRaf = requestAnimationFrame(liveFrame);
  }
  function liveFrame() {
    liveRaf = 0;
    // a panel (Settings, Devices) covers the pictures: don't redraw what can't be seen
    if (S.sheet) return;
    const key = S.selected;
    const st = key && S.states.get(key);
    if (st) {
      liveUpdate(key, st);
      liveBits();
    }
  }
  // write to the page only when a value really changed (each write costs a style pass)
  function setText(el, v) { if (el && el.__t !== v) { el.__t = v; el.textContent = v; } }
  function setCss(el, prop, v) { if (el && el.style[prop] !== v) el.style[prop] = v; }
  function setCls(el, v) { if (el && el.className !== v) el.className = v; }

  // ------------------------------------------------------------------ settings sheet
  function themeCards(cur) {
    return `<div class="themes">${THEMES.map(([id, bg, acc]) => `<button class="theme ${cur === id ? 'on' : ''}" data-act="theme" data-v="${id}">
      <span class="tprev" style="--tb:${bg};--ta:${acc}"><i></i><i></i><i></i></span><b>${esc(t(`theme.${id}`))}</b></button>`).join('')}</div>`;
  }
  function langButtons() {
    return `<div class="langs">${I18N.langs().map((l) => `<button class="langbtn ${l === I18N.lang ? 'on' : ''}" lang="${l}" data-act="lang" data-v="${l}">${esc(I18N.name(l))}</button>`).join('')}</div>`;
  }
  const DEF_TARGETS = ['xboxseries', 'ps5', 'ps4', 'xbox360'];
  function defTargetSeg() {
    return seg('s.defaultTarget', S.settings.defaultTarget || 'xboxseries', DEF_TARGETS.map((id) => [id, t(`tgt.${id}`)]), 'wide');
  }
  // every controller Padshift has seen, with its saved setup
  function padList() {
    const all = Object.entries(S.settings.devices || {}).filter(([, d]) => d && d.cfg && d.cfg.ui);
    if (!all.length) return `<p class="muted">${esc(t('pads.none'))}</p>`;
    all.sort((a, b) => Number(S.live.has(b[0])) - Number(S.live.has(a[0])) || (b[1].lastSeen || 0) - (a[1].lastSeen || 0));
    return `<div class="pads">${all.map(([k, d]) => {
      const live = S.live.has(k);
      const ui = d.cfg.ui;
      const what = ui.on ? t('pads.as', { target: t(`tgt.${ui.target}`) }) : t('pads.itself');
      return `<div class="padrow ${live ? 'live' : ''}"><span class="pd"></span>
        <div class="pn"><b>${esc(displayName(k, S.live.get(k) || d))}</b><small>${esc(what)} · ${esc(live ? t('pads.connected') : t('pads.saved'))}</small></div>
        ${live ? `<button class="btnx sm" data-act="pad-open" data-v="${esc(k)}">${esc(t('pads.open'))}</button>` : `<button class="btnx sm" data-act="pad-forget" data-v="${esc(k)}">${esc(t('pads.forget'))}</button>`}</div>`;
    }).join('')}</div>`;
  }
  function renderSettings() {
    const s = S.settings;
    const dr = S.drivers || {};
    const walls = ['none', 'aurora', 'grid', 'dots', 'topo', 'waves', 'blueprint', 'custom'];
    const drvRow = (id, info) => {
      const ok = info && info.ok;
      const st = ok ? t('drv.ok') : info && info.version ? t('drv.old') : t('drv.missing');
      return `<div class="drv"><div><div class="n">${esc(t(`drv.${id}`))} ${info && info.version && info.version !== 'installed' ? `<span class="muted num">${esc(info.version)}</span>` : ''}</div><div class="w">${esc(t(`drv.${id}.what`))}</div></div>
        <span class="state ${ok ? 'on' : 'warn'}"><i></i>${esc(st)}</span></div>`;
    };
    const winOnly = S.platform === 'win32' || S.demo;
    const credits = Object.values((Art.manifest && Art.manifest.credits) || {});
    const models3d = Object.values((Art.manifest && Art.manifest.credits3d) || {});
    putSheet('settings', 'card', `
      <div class="sheet-h"><h1>${esc(t('set.title'))}</h1><button class="tb-btn" data-act="close-sheet">${I.close}</button></div>
      <div class="group"><h2>${esc(t('set.pnp'))}</h2><div class="stack">
        <div class="row"><div class="lbl"><span>${esc(t('pnp.auto'))}</span><small>${esc(t('pnp.auto.help'))}</small></div>${toggle('s.autoConvert', s.autoConvert !== false)}</div>
        <div><div class="lbl"><span>${esc(t('pnp.target'))}</span><small>${esc(t('pnp.target.help'))}</small></div>${defTargetSeg()}</div>
        ${winOnly ? `<div class="row"><div class="lbl"><span>${esc(t('pnp.hide'))}</span><small>${esc(t('pnp.hide.help'))}</small></div>${toggle('s.autoHide', !!s.autoHide)}</div>` : ''}
        <div class="row"><div class="lbl"><span>${esc(t('pnp.sounds'))}</span><small>${esc(t('pnp.sounds.help'))}</small></div>${toggle('s.sounds', s.sounds !== false)}</div>
      </div></div>
      <div class="group"><h2>${esc(t('set.pads'))}</h2>${padList()}</div>
      <div class="group"><h2>${esc(t('set.lang'))}</h2>${langButtons()}</div>
      <div class="group"><h2>${esc(t('set.theme'))}</h2>${themeCards(s.theme)}
        <div class="row"><div class="lbl"><span>${esc(t('motion.title'))}</span><small>${esc(t('motion.help'))}</small></div>${seg('s.motion', s.motion === 'calm' ? 'calm' : 'full', [['full', t('motion.full')], ['calm', t('motion.calm')]])}</div>
        <div class="row"><div class="lbl"><span>${esc(t('v3d.title'))}</span><small>${esc(t(V3.failed ? 'v3d.nogl' : 'v3d.help'))}</small></div>${toggle('s.view3d', !!s.view3d)}</div></div>
      <div class="group"><h2>${esc(t('set.wall'))}</h2><div class="walls">${walls.map((w) => `<button class="wallopt ${s.wallpaper === w ? 'on' : ''}" data-act="wall" data-v="${w}"><div class="wall" style='${w === 'custom' && !s.customWallpaper ? '' : wallStyle(w)}'></div><b>${esc(t(`wall.${w}`))}</b></button>`).join('')}</div>
        <div class="btnrow"><button class="btnx sm" data-act="pickwall">${esc(t('wall.pick'))}</button></div></div>
      <div class="group"><h2>${esc(t('set.speed'))}</h2><div class="stack">
        <div><div class="lbl"><span>${esc(t('speed.title'))}</span><small>${esc(t('speed.help'))}</small></div>${seg('s.perfHz', s.perfHz, [[500, t('speed.500')], [1000, t('speed.1000')], [2000, t('speed.2000')]], 'wide')}</div>
        <div><div class="lbl"><span>${esc(t('ps4rate.title'))}</span><small>${esc(t('ps4rate.help'))}</small></div>${seg('s.ps4Rate', s.ps4Rate, [[4, t('ps4rate.4')], [2, t('ps4rate.2')], [1, t('ps4rate.1')]], 'wide')}</div>
      </div></div>
      <div class="group"><h2>${esc(t('set.start'))}</h2><div class="stack">
        <div class="row"><div class="lbl"><span>${esc(t('start.auto'))}</span><small>${esc(t('start.auto.help'))}</small></div>${toggle('s.autostart', s.autostart)}</div>
        <div class="row"><div class="lbl"><span>${esc(t('start.tray'))}</span><small>${esc(t('start.tray.help'))}</small></div>${toggle('s.keepInTray', s.keepInTray)}</div>
      </div></div>
      ${winOnly ? `<div class="group"><h2>${esc(t('set.drivers'))}</h2><div class="stack">
        ${drvRow('usbip', dr.usbip)}${drvRow('hidhide', dr.hidhide)}
        <div class="drv"><div><div class="n">${esc(t('drv.engine'))}</div><div class="w">VIIPER</div></div><span class="state ${S.viiper ? 'on' : 'warn'}"><i></i>${esc(t(S.viiper ? 'drv.engine.ok' : 'drv.engine.no'))}</span></div>
        <div class="btnrow"><button class="btnx primary" data-act="install-drivers" ${S.busy.drivers ? 'disabled' : ''}>${esc(S.busy.drivers ? t('drv.working') : (dr.usbip && dr.usbip.ok && dr.hidhide && dr.hidhide.ok) ? t('drv.repair') : t('drv.install'))}</button></div>
        ${S.busy.driverMsg ? `<div class="note">${esc(S.busy.driverMsg)}</div>` : ''}
      </div></div>` : ''}
      <div class="group"><h2>${esc(t('set.trouble'))}</h2><div class="stack">
        <div class="row"><div class="lbl"><span>${esc(t('raw.title'))}</span><small>${esc(t('raw.what'))}</small></div><button class="btnx sm" data-act="raw">${esc(t('raw.open'))}</button></div>
        <div class="row"><div class="lbl"><span>${esc(t('about.logs'))}</span></div><button class="btnx sm" data-act="logs">${esc(t('about.logs.btn'))}</button></div>
      </div></div>
      <div class="group"><h2>${esc(t('set.about'))}</h2><div class="stack">
        <div><b>Padshift</b> <span class="muted num">${esc(t('about.version', { v: S.version }))}</span></div>
        <div class="row"><div class="lbl"><span>${esc(t('upd.auto'))}</span><small>${esc(t('upd.auto.help'))}</small></div>${toggle('s.autoUpdate', s.autoUpdate !== false)}</div>
        <div class="row"><div class="lbl"><span>${esc(t('upd.title'))}</span><small id="upd-status">${esc(updStatus())}</small></div>
          <div class="btnrow"><button class="btnx sm" data-act="upd-open">${esc(t('upd.open'))}</button>${S.checking ? `<button class="btnx sm checking" data-act="upd-check" disabled><i class="spin"></i><span>${esc(t('upd.checking'))}</span></button>` : `<button class="btnx sm" data-act="upd-check">${esc(t('upd.check'))}</button>`}</div></div>
        ${S.update && S.update.repo ? `<div class="row"><div class="lbl"><span>${esc(t('about.gh'))}</span><small>${esc(t('about.gh.help'))}</small></div>
          <div class="btnrow"><button class="btnx sm" data-act="gh-releases">${esc(t('about.gh.notes'))}</button><button class="btnx sm" data-act="gh-issue">${esc(t('about.gh.issue'))}</button></div></div>` : ''}
        <div class="row"><div class="lbl"><span>${esc(t('wel.replay'))}</span><small>${esc(t('wel.replay.help'))}</small></div><button class="btnx sm" data-act="wel-replay">${esc(t('wel.replay.btn'))}</button></div>
        ${notesFor(S.version) ? `<div class="row"><div class="lbl"><span>${esc(t('new.btn'))}</span><small>${esc(t('new.help'))}</small></div><button class="btnx sm" data-act="news">${esc(t('new.btn'))}</button></div>` : ''}
        <div class="row kofi-row"><div class="lbl"><span>${esc(t('kofi.title'))}</span><small>${esc(t('kofi.help'))}</small></div><button class="btnx sm kofi-btn" data-act="kofi">${I.coffee}<span>${esc(t('kofi.btn'))}</span></button></div>
        <p class="muted">${esc(t('about.body'))}</p>
        <p class="muted">${esc(t('about.art'))} ${credits.map((c) => `${esc(c.name)} (${esc(c.license)})`).join(' · ')}. ${esc(t('about.db'))}</p>
        ${models3d.length ? `<p class="muted">${esc(t('about.models'))} ${models3d.map((c) => `${esc(c.name)} (${esc(c.license)})`).join(' · ')}.</p>` : ''}
      </div></div>
    `);
  }

  // ------------------------------------------------------------------ raw devices (debug)
  // ------------------------------------------------------------------ Windows check (why a controller is missing)
  function hidHideInfo(hh) {
    if (!hh) return null;
    const pick = (re) => Object.entries(hh).filter(([k]) => re.test(k)).flatMap(([, v]) => (Array.isArray(v) ? v : [v])).map(String).filter(Boolean);
    const active = pick(/active/i).some((v) => v === '1' || /true/i.test(v));
    return { active, devices: pick(/device/i), apps: pick(/app/i) };
  }
  function diagnose() {
    const f = [];
    const w = S.wincheck;
    const x = S.rawX;
    const dname = (d) => `${d.name || t('diag.unnamed')}${d.vid ? ` (${d.vid}:${d.pid})` : ''}`;
    if (x && x.slots) {
      for (const sl of x.slots) {
        if (sl.direct) f.push({ lvl: 'ok', title: t('diag.direct.t', { n: sl.slot }), body: t('diag.direct.b') });
        else if (sl.connected && !sl.sdl) f.push({ lvl: 'warn', title: t('diag.xmissed.t', { n: sl.slot }), body: t('diag.xmissed.b') });
      }
    }
    if (w && w.ok) {
      const devs = w.devices || [];
      for (const d of devs) {
        if (!d.code) continue;
        if (d.code === 43) f.push({ lvl: 'bad', title: t('diag.c43.t'), body: t('diag.c43.b', { name: dname(d) }) });
        else if (d.code === 28 || !d.cls) f.push({ lvl: 'bad', title: t('diag.c28.t', { name: dname(d) }), body: t('diag.c28.b'), acts: [['open-devmgmt', '', t('diag.devmgmt')]] });
        else if (d.code === 22) f.push({ lvl: 'warn', title: t('diag.c22.t', { name: dname(d) }), body: t('diag.c22.b'), acts: [['open-devmgmt', '', t('diag.devmgmt')]] });
        else if (d.code === 10) f.push({ lvl: 'bad', title: t('diag.c10.t', { name: dname(d) }), body: t('diag.c10.b') });
        else f.push({ lvl: 'warn', title: t('diag.cx.t', { name: dname(d), code: d.code }), body: t('diag.cx.b'), acts: [['open-devmgmt', '', t('diag.devmgmt')]] });
      }
      const xbox = devs.filter((d) => d.xbox && !d.code);
      if (xbox.length && x && x.loaded && !(x.slots || []).some((sl) => sl.connected)) {
        f.push({ lvl: 'warn', title: t('diag.xnoslot.t', { name: dname(xbox[0]) }), body: t('diag.xnoslot.b') });
      }
      const hh = hidHideInfo(w.hidhide);
      if (hh && hh.active && hh.devices.length) {
        const mine = Object.values(S.settings.hidden || {}).map((v) => String(v).toUpperCase());
        const rel = String((w.core && w.core.path) || '').replace(/^[a-z]:/i, '').toLowerCase();
        const allowed = rel && hh.apps.some((a) => a.toLowerCase().endsWith(rel));
        if (rel && !allowed) f.push({ lvl: 'bad', title: t('diag.hhapp.t'), body: t('diag.hhapp.b'), acts: [['hh-allow', '', t('diag.hhapp.btn')]] });
        for (const id of hh.devices) {
          if (mine.includes(id.toUpperCase())) f.push({ lvl: 'info', title: t('diag.hhmine.t'), body: id });
          else f.push({ lvl: 'warn', title: t('diag.hhdev.t'), body: `${t('diag.hhdev.b')} ${id}`, acts: [['hh-unhide', id, t('diag.hhdev.btn')]] });
        }
      }
      const looksLikePad = devs.some((d) => d.xbox || /controller|gamepad|joystick/i.test(d.name || ''));
      if (!looksLikePad && !devs.some((d) => d.code) && !S.raw.length && !(x && (x.slots || []).some((sl) => sl.connected))) {
        f.push({ lvl: 'warn', title: t('diag.nothing.t'), body: t('diag.nothing.b') });
      }
    }
    if (!f.some((i) => i.lvl === 'bad' || i.lvl === 'warn') && w && w.ok) f.push({ lvl: 'ok', title: t('diag.fine.t'), body: t('diag.fine.b') });
    return f;
  }
  function diagHtml() {
    const w = S.wincheck;
    const x = S.rawX;
    const slots = x && x.loaded && x.slots ? `<div class="xslots"><span class="muted small">${esc(t('diag.slots'))}</span>${x.slots.map((sl) => `<span class="xs ${sl.connected ? (sl.sdl || sl.direct ? 'on' : 'warn') : ''}" title="${esc(sl.connected ? `${sl.vid}:${sl.pid} · ${t('diag.subtype')} ${sl.subtype}` : t('diag.empty'))}">${sl.slot}</span>`).join('')}</div>` : '';
    let body;
    if (S.busy.check) body = `<div class="note">${esc(t('diag.checking'))}</div>`;
    else if (!w) body = '';
    else if (!w.ok) body = `<div class="note warn">${esc(t('diag.failed'))}${w.error ? `<div class="muted small">${esc(w.error)}</div>` : ''}</div>`;
    else {
      body = diagnose().map((i) => `<div class="find ${i.lvl}"><i></i><div class="ft"><b>${esc(i.title)}</b><p>${esc(i.body)}</p>${(i.acts || []).length ? `<div class="btnrow">${i.acts.map(([a, v, l]) => `<button class="btnx sm${a === 'hh-allow' ? ' primary' : ''}" data-act="${a}" data-v="${esc(v)}" ${S.busy.fix ? 'disabled' : ''}>${esc(l)}</button>`).join('')}</div>` : ''}</div></div>`).join('');
      if (w.demo) body = `<div class="note">${esc(t('diag.demo'))}</div>${body}`;
    }
    return `<div class="diag card-in">
      <div class="diag-h"><h2>${esc(t('diag.title'))}</h2>${slots}<button class="btnx sm" data-act="win-check" ${S.busy.check ? 'disabled' : ''}>${I.reset}${esc(t('diag.again'))}</button></div>
      ${body}</div>`;
  }
  async function runWinCheck() {
    if (S.busy.check) return;
    S.busy.check = true;
    if (S.sheet === 'raw') renderRaw();
    try {
      S.wincheck = await api.checkWindows();
    } catch (e) {
      S.wincheck = { ok: false, error: String(e && e.message) };
    }
    S.busy.check = false;
    api.core({ cmd: 'raw' });
    if (S.sheet === 'raw') renderRaw();
  }

  // A side sheet is built once when it opens; later renders only swap what is inside it,
  // so clicking a switch, a theme or Refresh does not replay the slide-in or lose the scroll spot.
  function putSheet(kind, cls, inner) {
    const ov = $('#overlay');
    const cur = ov.firstElementChild;
    if (cur && cur.classList.contains('sheet') && !cur.classList.contains('closing') && cur.dataset.sheet === kind && ov.children.length === 1) {
      const box = cur.firstElementChild;
      const top = box.scrollTop;
      box.innerHTML = inner;
      box.scrollTop = top;
      return;
    }
    ov.innerHTML = `<div class="sheet opening" data-sheet="${kind}" data-act="sheet-bg"><div class="sheet-in ${cls}">${inner}</div></div>`;
    const sh = ov.firstElementChild;
    setTimeout(() => sh.classList.remove('opening'), 700);
  }
  function closeOverlay() {
    const ov = $('#overlay');
    const cur = ov.firstElementChild;
    if (cur && cur.classList.contains('sheet')) {
      if (!cur.classList.contains('closing')) {
        cur.classList.add('closing');
        if (!liveRaf) liveRaf = requestAnimationFrame(liveFrame);   // bring the pictures up to date
        setTimeout(() => { if (cur.isConnected && cur.classList.contains('closing')) cur.remove(); }, 130);
      }
      return;
    }
    if (ov.innerHTML) ov.innerHTML = '';
  }
  function renderRaw() {
    const rows = S.raw.map((r) => {
      const st = r.status || 'unmapped';
      const cls = { 'in-use': 'on', gamepad: 'on', 'own-virtual': 'idle', unmapped: 'warn' }[st] || 'warn';
      return `<tr>
        <td><b>${esc(r.name || '?')}</b>${r.generic ? `<div class="muted small">${esc(t('raw.genericNote'))}</div>` : ''}</td>
        <td class="num">${esc(vp(r).toUpperCase())}</td>
        <td><span class="be">${esc(r.backend || '?')}</span></td>
        <td class="num guid" title="${esc(r.guid)}">${esc(r.guid)}</td>
        <td><span class="state ${cls}"><i></i>${esc(t(`raw.st.${st}`))}</span></td>
        <td>${st === 'own-virtual' ? `<button class="btnx sm" data-act="unignore" data-v="${r.id}">${esc(t('raw.real'))}</button>`
          : st === 'unmapped' ? `<button class="btnx sm" data-act="use-generic" data-v="${r.id}">${esc(t('raw.useAnyway'))}</button>` : ''}</td></tr>`;
    }).join('');
    putSheet('raw', 'card wide', `
      <div class="sheet-h"><h1>${esc(t('raw.title'))}</h1><button class="tb-btn" data-act="close-sheet">${I.close}</button></div>
      <p class="muted">${esc(t('raw.intro'))}</p>
      ${S.platform === 'win32' || S.demo ? diagHtml() : ''}
      <h2 class="raw-h">${esc(t('raw.sdl'))}</h2>
      <div class="btnrow"><button class="btnx sm" data-act="raw-refresh">${I.reset}${esc(t('raw.refresh'))}</button><button class="btnx sm" data-act="raw-copy">${esc(t('raw.copy'))}</button></div>
      ${S.raw.length ? `<div class="tablewrap"><table class="raw">
        <thead><tr><th>${esc(t('raw.name'))}</th><th>VID:PID</th><th>${esc(t('raw.backend'))}</th><th>GUID</th><th>${esc(t('raw.status'))}</th><th></th></tr></thead>
        <tbody>${rows}</tbody></table></div>` : `<div class="note">${esc(t('raw.none'))}</div>`}
      <p class="help">${esc(t('raw.help'))}</p>
    `);
  }

  // ------------------------------------------------------------------ welcome (a short tour; any step can be skipped)
  function welSteps() {
    const st = ['hi', 'look', 'how', 'saved'];
    if (S.platform === 'win32' || S.demo) st.push('setup');
    st.push('done');
    return st;
  }
  const WEL_ART = { hi: 'ps5', look: 'xboxseries', how: null, saved: 'ps4', setup: 'xboxone', done: 'ps5' };
  function renderWelcome() {
    const steps = welSteps();
    const i = Math.max(0, Math.min(steps.length - 1, S.welcomeStep));
    S.welcomeStep = i;
    const id = steps[i];
    const s = S.settings;
    const name = S.greet;
    let content = '';
    if (id === 'hi') {
      content = `<h1 class="hi">${esc(name ? t('wel.hi', { name }) : t('wel.hi.anon'))}</h1><p>${esc(t('wel.hi.body'))}</p>${langButtons()}`;
    } else if (id === 'look') {
      content = `<h1>${esc(t('wel.look'))}</h1><p>${esc(t('wel.look.body'))}</p>${themeCards(s.theme)}
        <div class="row wel3d"><div class="lbl"><span>${esc(t('v3d.title'))}</span><small>${esc(t('v3d.help'))}</small></div>${toggle('s.view3d', !!s.view3d)}</div>`;
    } else if (id === 'how') {
      content = `<h1>${esc(t('wel.how'))}</h1><p>${esc(t('wel.how.body'))}</p>
        <div><div class="lbl"><span>${esc(t('wel.how.pick'))}</span><small>${esc(t('wel.how.target'))}</small></div>${defTargetSeg()}</div>`;
    } else if (id === 'saved') {
      const win = S.platform === 'win32' || S.demo;
      content = `<h1>${esc(t('wel.saved'))}</h1><p>${esc(t('wel.saved.body'))}</p>
        <div class="stack">
          ${win ? `<div class="row"><div class="lbl"><span>${esc(t('pnp.hide'))}</span><small>${esc(t('pnp.hide.help'))}</small></div>${toggle('s.autoHide', !!s.autoHide)}</div>` : ''}
          <div class="row"><div class="lbl"><span>${esc(t('start.auto'))}</span><small>${esc(t('start.auto.help'))}</small></div>${toggle('s.autostart', !!s.autostart)}</div>
          <div class="row"><div class="lbl"><span>${esc(t('pnp.sounds'))}</span><small>${esc(t('pnp.sounds.help'))}</small></div>${toggle('s.sounds', s.sounds !== false)}</div>
        </div>`;
    } else if (id === 'setup') {
      const dr = S.drivers || {};
      const allOk = dr.usbip && dr.usbip.ok && dr.hidhide && dr.hidhide.ok;
      const st = (x) => `<span class="state ${x && x.ok ? 'on' : 'warn'}"><i></i>${esc(t(x && x.ok ? 'drv.ok' : 'drv.missing'))}</span>`;
      content = `<h1>${esc(t('wel.setup'))}</h1><p>${esc(t('wel.setup.body'))}</p>
        <div class="drv"><div><div class="n">${esc(t('drv.usbip'))}</div><div class="w">${esc(t('drv.usbip.what'))}</div></div>${st(dr.usbip)}</div>
        <div class="drv"><div><div class="n">${esc(t('drv.hidhide'))}</div><div class="w">${esc(t('drv.hidhide.what'))}</div></div>${st(dr.hidhide)}</div>
        <div class="btnrow"><button class="btnx primary" data-act="install-drivers" ${S.busy.drivers || allOk ? 'disabled' : ''}>${esc(S.busy.drivers ? t('drv.working') : allOk ? t('drv.ok') : t('wel.3.btn'))}</button></div>
        ${S.busy.driverMsg ? `<div class="note">${esc(S.busy.driverMsg)}</div>` : ''}`;
    } else {
      content = `<h1>${esc(name ? t('wel.done.t', { name }) : t('wel.4.title'))}</h1><p>${esc(t('wel.4.body'))}</p>
        <ul class="welist"><li>${esc(t('wel.done.1'))}</li><li>${esc(t('wel.done.2'))}</li><li>${esc(t('wel.done.3'))}</li></ul>`;
    }
    const last = i === steps.length - 1;
    const artKey = id === 'how' ? `how:${s.defaultTarget || 'xboxseries'}:${s.lang}` : WEL_ART[id];
    const art = id === 'how'
      ? `<div class="welflow"><div class="a">${Art.img('ps5')}<span class="wf-cap">${esc(t('card.in'))}</span></div><span class="wf-line"><i></i></span><div class="b">${Art.img(s.defaultTarget || 'xboxseries')}<span class="wf-cap">${esc(t('card.out'))}</span></div></div>`
      : Art.img(WEL_ART[id]);
    const top = `<div class="wbar">${steps.map((_, k) => `<i class="${k < i ? 'done' : k === i ? 'now' : ''}"></i>`).join('')}</div>
      ${last ? '' : `<button class="link" data-act="wel-skip">${esc(t('wel.skipAll'))}</button>`}`;
    const nav = `<span class="muted num">${String(i + 1).padStart(2, '0')} / ${String(steps.length).padStart(2, '0')}</span>
      <div class="btnrow">${i > 0 ? `<button class="btnx" data-act="wel-back">${esc(t('wel.back'))}</button>` : ''}
      <button class="btnx primary" data-act="${last ? 'wel-done' : 'wel-next'}">${esc(t(last ? 'wel.done' : 'wel.next'))}</button></div>`;

    // The frame is built once; later clicks (language, theme, switches) only swap the text inside,
    // so nothing fades in again or flickers. A new step slides in.
    const ov = $('#overlay');
    let root = ov.querySelector('.wel2');
    if (!root) {
      ov.innerHTML = `<div class="wel2"><div class="wall"></div><div class="wel2-glow"></div>
        <div class="wel2-card card"><div class="wel2-top"></div><div class="wel2-art"></div><div class="content"></div><div class="wel2-nav"></div></div></div>`;
      root = ov.querySelector('.wel2');
      S.welAnim = -1;
    }
    root.querySelector('.wall').setAttribute('style', wallStyle('grid'));
    const card = root.querySelector('.wel2-card');
    const anim = S.welAnim !== i;
    S.welAnim = i;
    card.querySelector('.wel2-top').innerHTML = top;
    card.querySelector('.content').innerHTML = content;
    card.querySelector('.wel2-nav').innerHTML = nav;
    if (card.dataset.art !== artKey) {
      card.querySelector('.wel2-art').innerHTML = art;
      card.dataset.art = artKey;
    }
    if (S.intro) {
      if (!root.querySelector('.wel-intro')) root.insertAdjacentHTML('beforeend', introHtml());
      card.classList.add('waiting');
      return;
    }
    card.classList.remove('waiting');
    if (anim) {
      card.classList.remove('enter', 'back');
      void card.offsetWidth;   // restart the slide-in
      card.classList.add('enter');
      if (S.welDir < 0) card.classList.add('back');
    }
  }
  // the very first moment: the logo, then "Hello" in both languages, then the tour
  function introHtml() {
    const name = S.greet;
    return `<div class="wel-intro" data-act="intro-skip">
      <div class="wi-logo">${I.logo}</div>
      <div class="wi-words"><span lang="en">Hello</span><span lang="ar" dir="rtl">مرحبًا</span><span class="wi-name">${esc(name ? t('wel.hi', { name }) : t('wel.hi.anon'))}</span></div>
    </div>`;
  }
  let introTimer = null;
  // decode the tour's pictures while the intro plays, so each step shows its picture at once
  function preloadTourArt() {
    const ids = new Set([...Object.values(WEL_ART), 'ps5', 'xboxseries', 'ps4', 'xbox360', S.settings.defaultTarget].filter(Boolean));
    for (const id of ids) {
      const s = Art.manifest && Art.manifest.skins && Art.manifest.skins[id];
      if (!s) continue;
      const im = new Image();
      im.src = `controllers/${s.file}`;
      if (im.decode) im.decode().catch(() => {});
    }
  }
  function startIntro() {
    preloadTourArt();
    S.intro = true;
    renderWelcome();
    clearTimeout(introTimer);
    introTimer = setTimeout(endIntro, 2450);
  }
  function endIntro() {
    clearTimeout(introTimer);
    if (!S.intro) return;
    S.intro = false;
    const el = $('.wel-intro');
    if (el) {
      el.classList.add('out');
      setTimeout(() => el.remove(), 500);
    }
    S.welAnim = -1;
    renderWelcome();
  }
  async function finishWelcome(skipped) {
    Sfx.play(skipped ? 'toggle-off' : 'success');
    const el = $('.wel2');
    if (el) {
      el.classList.add('leave');
      await new Promise((r) => setTimeout(r, 180));
    }
    S.intro = false;
    return saveSetting({ welcomeDone: true });
  }

  // ------------------------------------------------------------------ update bar (top, only when a newer version is waiting)
  function updStatus() {
    const u = S.update || {};
    if (u.dl) return t('upd.downloading', { v: u.dl.version, p: u.dl.pct });
    if (u.version && u.state === 'ready') return t(u.auto ? 'upd.readyAuto' : 'upd.ready', { v: u.version });
    return `${t('about.version', { v: S.version })} · ${t('upd.help')}`;
  }
  function updErrText(err) {
    if (err === 'bad-zip') return t('upd.badzip');
    if (err === 'no-write') return t('upd.err.write');
    if (err === 'no-installer' || err === 'no-result') return t('upd.err.blocked');
    if (err === 'files-in-use') return t('upd.err.busy');
    return t('upd.failed', { err: err || '?' });
  }
  function renderUpdate() {
    const st = $('#upd-status');
    if (st) st.textContent = updStatus();
    const u = S.update;
    const el = $('#upd');
    if (!el) return;
    // a download in progress shows too (with its percentage), so a found update never looks like nothing happened
    const dl = u && u.dl && !(u.version && u.state === 'preparing') ? u.dl : null;
    const show = dl || (u && u.version && (u.state === 'preparing' || u.state === 'failed' || (u.state === 'ready' && S.updLater !== u.version)));
    if (!show) {
      el.innerHTML = '';
      return;
    }
    const busy = !!dl || u.state === 'preparing';
    const failed = !dl && u.state === 'failed';
    const key = dl ? `${dl.version}:dl` : `${u.version}:${u.state}`;
    const text = dl ? t('upd.downloading', { v: dl.version, p: dl.pct }) : failed ? updErrText(u.error) : busy ? t('upd.preparing', { v: u.version }) : t(u.auto ? 'upd.readyAuto' : 'upd.ready', { v: u.version });
    const fresh = !el.firstElementChild || el.firstElementChild.dataset.v !== key;
    el.innerHTML = `<div class="updbar ${fresh ? 'in' : ''} ${failed ? 'bad' : ''}" data-v="${esc(key)}">
      <span class="ud">${busy ? '<i class="spin"></i>' : I.reset}</span><span class="ut">${esc(text)}</span>
      ${dl ? `<span class="updprog"><i style="width:${Math.max(3, Math.min(100, Number(dl.pct) || 0))}%"></i></span>` : ''}
      ${busy ? '' : `<button class="btnx sm primary" data-act="upd-now">${esc(t(failed ? 'upd.retry' : 'upd.now'))}</button>
      ${failed ? '' : `<button class="btnx sm ghost" data-act="upd-news">${esc(t('new.btn'))}</button>`}
      <button class="btnx sm ghost" data-act="upd-later">${esc(t('upd.later'))}</button>`}</div>`;
  }

  // ------------------------------------------------------------------ "What's new" (once after an update, or from Settings / the update bar)
  const KOFI = 'https://ko-fi.com/saleh77';
  function notesFor(v) {
    const n = (window.PADSHIFT_NOTES || {})[v];
    return n ? (n[I18N.lang] || n.en || null) : null;
  }
  // WHAT'S NEW.txt of a waiting update: headings are plain lines, items start with "- "
  function notesFromText(text) {
    const out = [];
    for (const raw of String(text || '').split('\n').slice(1)) {
      const ln = raw.replace(/\s+$/, '');
      if (!ln.trim()) continue;
      if (/^- /.test(ln)) { if (!out.length) out.push(['', []]); out[out.length - 1][1].push(ln.slice(2)); }
      else if (/^\s/.test(ln) && out.length && out[out.length - 1][1].length) { const it = out[out.length - 1][1]; it[it.length - 1] += ` ${ln.trim()}`; }
      else out.push([ln.trim(), []]);
    }
    return out.filter((g) => g[1].length || g[0]);
  }
  function showNews(v, groups, preview) {
    if (!groups || !groups.length) return;
    const el = $('#news');
    el.innerHTML = `<div class="news-bg" data-act="news-bg"><div class="news" role="dialog" aria-modal="true">
      <div class="news-top"><span class="eyebrow">${esc(preview ? t('new.btn') : t('new.eyebrow'))} · <span class="num">v${esc(v)}</span></span><button class="tb-btn" data-act="news-close" title="${esc(t('win.close'))}">${I.close}</button></div>
      <h1>${esc(t('new.title', { v }))}</h1>
      ${groups.map(([h, items]) => `${h ? `<h3>${esc(h)}</h3>` : ''}${items.length ? `<ul class="welist">${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}`).join('')}
      <div class="news-foot">
        <button class="kofi-link" data-act="kofi">${I.coffee}<span>${esc(t('new.like'))} <b>${esc(t('kofi.btn'))}</b></span></button>
        <div class="btnrow">${preview ? `<button class="btnx sm ghost" data-act="news-close">${esc(t('upd.later'))}</button><button class="btnx sm primary" data-act="upd-now">${esc(t('upd.now'))}</button>` : `<button class="btnx sm primary" data-act="news-close">${esc(t('new.ok'))}</button>`}</div>
      </div></div></div>`;
  }
  function closeNews() {
    const bg = $('#news .news-bg');
    if (!bg || bg.classList.contains('closing')) return;
    bg.classList.add('closing');
    setTimeout(() => { if (bg.isConnected) bg.remove(); }, 200);
  }

  // ------------------------------------------------------------------ render all
  function renderOverlay() {
    if (!S.settings.welcomeDone) renderWelcome();
    else if (S.sheet === 'settings') renderSettings();
    else if (S.sheet === 'raw') renderRaw();
    else closeOverlay();
  }
  function render() {
    applyLook();
    renderTop();
    renderWork();
    renderSide();
    renderPop();
    renderOverlay();
    renderUpdate();
    if (S.settings.welcomeDone && !S.booted) bootMotion();
  }
  // Startup: the screen assembles itself once. Done with the Web Animations API on the elements that
  // exist right now (only movement and fading), so a controller connecting mid-way can't restart it.
  const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';
  function bootMotion() {
    if (!$('.duo') && !$('.empty')) return;
    S.booted = true;
    if (!moving()) return;
    const dx = document.documentElement.dir === 'rtl' ? -1 : 1;
    const go = (el, kf, o) => el && el.animate(kf, { duration: 480, easing: EASE, fill: 'backwards', ...o });
    [...document.querySelectorAll('.top > *')].forEach((el, i) => go(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 360, delay: i * 40, easing: 'ease' }));
    const cards = [...document.querySelectorAll('.padcard')];
    cards.forEach((el, i) => {
      go(el, [{ opacity: 0, transform: 'translateY(16px) scale(0.97)' }, { opacity: 1, transform: 'none' }], { duration: 560, delay: 40 + i * 80 });
      // the corner marks close in on the picture like a viewfinder locking on
      go(el, [{ opacity: 0, transform: 'scale(1.06)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: 260 + i * 80, pseudoElement: '::after' });
    });
    go($('.bridge'), [{ opacity: 0, transform: 'scale(0.5)' }, { opacity: 1, transform: 'none' }], { duration: 460, delay: 230, easing: 'cubic-bezier(0.3, 1.5, 0.5, 1)' });
    go($('.statusbar'), [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 260 });
    [...document.querySelectorAll('.empty > *')].forEach((el, i) => go(el, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { delay: 40 + i * 50 }));
    [...document.querySelectorAll('#side > *')].forEach((el, i) => go(el, [{ opacity: 0, transform: `translateX(${14 * dx}px)` }, { opacity: 1, transform: 'none' }], { duration: 460, delay: 90 + Math.min(i, 6) * 35 }));
  }

  // ------------------------------------------------------------------ motion
  // The screen is rebuilt on clicks, so motion here never hangs on CSS classes (they would restart
  // and flash). Two kinds instead:
  //  - moments: when something really changes (power on/off, another controller, another target,
  //    a controller arriving) a short Web Animation plays once on the elements involved;
  //  - living details (the power light, the signal, the scan line): endless CSS loops whose phase
  //    comes from the clock (phase()), so a redraw continues them where they were, never from 0.
  // Everything is transform and opacity (done by the graphics card). Settings > Look > Animations
  // "Calm" turns it all down; Windows' own animation switch no longer silently kills it.
  function moving() { return S.settings.motion !== 'calm'; }
  function phase(periodMs) { return `${-Math.round(performance.now() % periodMs)}ms`; }
  const SPRING = 'cubic-bezier(0.34, 1.45, 0.5, 1)';
  const Motion = {
    prev: null,
    run(el, kf, o) { return el && el.animate ? el.animate(kf, { duration: 420, easing: EASE, fill: 'backwards', ...o }) : null; },
    dx() { return document.documentElement.dir === 'rtl' ? -1 : 1; },
    // a bright band crosses the picture once: the signal "locking on"
    sweep(delay = 0) {
      const box = $('#slot-out .scanbox');
      if (!box) return;
      const b = document.createElement('i');
      b.className = 'sweep';
      box.appendChild(b);
      const d = this.dx();
      const a = b.animate([{ transform: `translateX(${-110 * d}%)` }, { transform: `translateX(${110 * d}%)` }], { duration: 720, delay, easing: 'cubic-bezier(0.45, 0, 0.2, 1)', fill: 'both' });
      a.onfinish = a.oncancel = () => b.remove();
    },
    names(sel, delay = 0) {
      for (const el of document.querySelectorAll(sel)) this.run(el, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay });
    },
    afterWork(key, on, tsk, pin, pout) {
      const prev = this.prev;
      this.prev = { key, on, tsk };
      if (!moving() || !S.booted || S.sheet) return;
      const d = this.dx();
      if (!prev) {
        // a controller just arrived on an empty screen: the cards assemble
        [...document.querySelectorAll('.padcard')].forEach((el, i) => this.run(el, [{ opacity: 0, transform: 'translateY(18px) scale(0.97)' }, { opacity: 1, transform: 'none' }], { duration: 560, delay: i * 90 }));
        this.run($('.bridge'), [{ opacity: 0, transform: 'scale(0.5)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: 200, easing: SPRING });
        if (on) this.sweep(420);
        return;
      }
      if (prev.key !== key) {
        // another controller picked: both pictures slide over to it
        this.run(pin.host, [{ opacity: 0, transform: `translateX(${-26 * d}px) scale(0.97)` }, { opacity: 1, transform: 'none' }], { duration: 460 });
        this.run(pout.host, [{ opacity: 0, transform: `translateX(${26 * d}px) scale(0.97)` }, { opacity: 1, transform: 'none' }], { duration: 460, delay: 60 });
        this.names('.padcard .pk-name');
        return;
      }
      if (!prev.on && on) {
        // switch-on: the picture snaps into place, the band locks on, the bridge pulses
        this.run(pout.host, [{ opacity: 0.25, transform: 'scale(0.9)' }, { opacity: 1, transform: 'none' }], { duration: 620, easing: SPRING });
        this.run($('.padcard.out header'), [{ opacity: 0.4 }, { opacity: 1 }], { duration: 300 });
        this.names('.padcard.out .pk-name', 40);
        this.run($('.flow'), [{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 380, easing: EASE });
        this.sweep(120);
        return;
      }
      if (prev.on && !on) {
        this.run(pout.host, [{ transform: 'scale(1.03)' }, { transform: 'none' }], { duration: 360 });
        [...document.querySelectorAll('.offnote > *')].forEach((el, i) => this.run(el, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: 60 + i * 50 }));
        this.names('.padcard.out .pk-name');
        return;
      }
      if (on && prev.tsk !== tsk) {
        // another target: the new controller flips in
        this.run(pout.host, [{ opacity: 0, transform: 'perspective(900px) rotateY(-28deg) scale(0.94)' }, { opacity: 1, transform: 'none' }], { duration: 560, easing: EASE });
        this.names('.padcard.out .pk-name');
        this.sweep(160);
      }
    },
    // theme: the new colours spread from where you clicked; language and wallpaper cross-fade
    reveal(x, y, change) {
      if (!moving() || !document.startViewTransition) return change();
      const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      const root = document.documentElement;
      root.classList.add('vt-reveal');
      const vt = document.startViewTransition(() => { change(); });
      vt.finished.finally(() => root.classList.remove('vt-reveal')).catch(() => {});
      vt.ready.then(() => document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
        { duration: 620, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
      return undefined;
    },
    fade(change) {
      if (!moving() || !document.startViewTransition) return change();
      document.startViewTransition(() => { change(); });
      return undefined;
    },
  };

  function toast(msg) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2800);
  }

  // ------------------------------------------------------------------ actions
  // the screen changes at once; the saved copy comes back a moment later and only redraws if the
  // app adjusted something
  async function saveSetting(patch) {
    S.settings = { ...S.settings, ...patch };
    if ('sounds' in patch || 'soundVol' in patch) Sfx.set(S.settings.sounds !== false, S.settings.soundVol);
    render();
    const saved = await api.setSettings(patch);
    const same = JSON.stringify(Object.keys(saved).sort().map((k) => [k, saved[k]])) === JSON.stringify(Object.keys(S.settings).sort().map((k) => [k, S.settings[k]]));
    S.settings = saved;
    if (!same) render();
  }
  function setPath(obj, path, value) {
    const parts = path.split('.');
    let o = obj;
    while (parts.length > 1) o = o[parts.shift()];
    o[parts[0]] = value;
  }
  function getPath(obj, path) {
    return path.split('.').reduce((o, k) => (o ? o[k] : undefined), obj);
  }
  async function installDrivers() {
    S.busy.drivers = true;
    S.busy.driverMsg = '';
    render();
    const r = await api.installDrivers({});
    S.busy.drivers = false;
    S.busy.driverMsg = r.ok ? (r.reboot ? t('drv.reboot') : t('drv.done')) : r.error === 'cancelled' ? t('drv.cancel') : t('drv.fail', { err: r.error || '?' });
    S.drivers = await api.drivers();
    render();
  }
  async function setHide(on, forKey) {
    const key = forKey || S.selected;
    const d = S.live.get(key);
    if (!d) return;
    S.busy.hide = true;
    S.busy.hideMsg = '';
    renderSide();
    const r = await api.hide(key, d.path, on);
    S.busy.hide = false;
    if (!r.ok) S.busy.hideMsg = r.error === 'cancelled' ? t('hide.cancelled') : t('hide.failed', { err: r.error || '?' });
    const s = await api.init();
    S.settings = s.settings;
    renderSide();
  }
  // the trigger ui: the "tr.l" path means the left effect (or both when linked)
  function trigEff(c, side) { return side === 'r' && !c.ui.trig.link ? c.ui.trig.r : c.ui.trig.l; }
  const TPRESETS = {
    racing: { link: false, activation: 'always', l: defEff('resist', 6, 2), r: defEff('ramp', 4, 1) },
    shooter: { link: false, activation: 'threshold', l: defEff('resist', 2, 1), r: defEff('semi', 7, 4) },
    bow: { link: false, activation: 'always', l: defEff('resist', 1, 2), r: defEff('bow', 6, 2) },
    off: { link: true, activation: 'always', l: defEff('off', 4, 2), r: defEff('off', 4, 2) },
  };
  let tryTimer = null;
  function tryTriggers(key) {
    const c = cfgOf(key);
    derive(key);
    api.core({ cmd: 'trigTest', k: key, l: c.trig.l, r: c.trig.r });
    clearTimeout(tryTimer);
    tryTimer = setTimeout(() => api.core({ cmd: 'trigRestore', k: key }), 6000);
    toast(t('adapt.tryToast'));
  }
  function trigChanged(key) {
    cfgOf(key).ui.trig.preset = 'custom';
    pushCfg(key, true);
    renderSide();
  }
  function setTarget(key, v) {
    const c = cfgOf(key);
    Sfx.play(v === 'off' ? 'power-off' : c.ui.on ? 'tap' : 'power-on');
    if (v === 'off') c.ui.on = false;
    else {
      c.ui.target = v;
      c.ui.on = true;
    }
    S.menu = null;
    S.out.set(key, { kind: c.out, state: c.ui.on ? 'starting' : 'off' });
    pushCfg(key, true);
    render();
  }

  document.addEventListener('click', async (e) => {
    // remap popover choices
    const pick = e.target.closest('[data-pick],[data-src-pick]');
    if (pick && S.pop) {
      const key = S.selected;
      const c = cfgOf(key);
      if (pick.dataset.pick !== undefined) setSrcTarget(c, S.pop.part, Number(pick.dataset.pick));
      else {
        const ti = partIndex(S.pop.part);
        const p = pick.dataset.srcPick;
        // nothing presses this button any more: every source that did now does nothing
        if (!p) for (const s of sourcesOf(key, S.pop.part)) setSrcTarget(c, s, -1);
        else setSrcTarget(c, p, ti);
      }
      S.pop = null;
      return afterRemap(key);
    }
    // a button on one of the pictures
    const slot = e.target.closest('.padslot');
    if (slot && S.selected) {
      const side = slot.dataset.side;
      const pad = PADS[side];
      let part;
      if (V3.view && e.target.closest('.v3d')) {
        if (V3.view.wasDrag) return;
        part = V3.view.partAt(e.clientX, e.clientY);
      } else part = pad && Art.partAt(pad, e.target);
      if (part && (side === 'in' || cfgOf(S.selected).out)) {
        openPop(side, part, e.clientX, e.clientY);
        applyHover();
        return;
      }
    }
    if (S.pop && !e.target.closest('#pop')) {
      closePop();
      applyHover();
      if (!e.target.closest('[data-act="pop-row"]')) return;
    }
    if (S.menu && !e.target.closest('.menu') && !e.target.closest('[data-act="menu"]')) {
      S.menu = null;
      renderWork();
      return;
    }
    const el = e.target.closest('[data-act],[data-toggle],[data-seg],[data-color],[data-eff],[data-strength],[data-tpreset]');
    if (!el) return;
    const key = S.selected;
    const c = key ? cfgOf(key) : null;
    if (el.dataset.toggle) {
      const id = el.dataset.toggle;
      Sfx.play(el.classList.contains('on') ? 'toggle-off' : 'toggle-on');
      if (id === 'hide') return setHide(!el.classList.contains('on'));
      if (id === 's.view3d') { V3.failed = false; V3.lost = []; }
      if (id.startsWith('s.')) return saveSetting({ [id.slice(2)]: !S.settings[id.slice(2)] });
      if (id === 'tr.link') {
        c.ui.trig.link = !c.ui.trig.link;
        return trigChanged(key);
      }
      setPath(c, id, !getPath(c, id));
      pushCfg(key, true);
      renderSide();
      return;
    }
    if (el.dataset.seg) {
      const id = el.dataset.seg;
      Sfx.play('tap');
      const raw = el.dataset.v;
      const v = /^-?\d+(\.\d+)?$/.test(raw) ? Number(raw) : raw;
      if (id.startsWith('s.')) return saveSetting({ [id.slice(2)]: v });
      if (id === 'tr.mode') {
        c.ui.trig.mode = v;
        pushCfg(key, true);
        return renderSide();
      }
      if (id === 'tr.activation') {
        c.ui.trig.activation = v;
        return trigChanged(key);
      }
      setPath(c, id, v);
      pushCfg(key, true);
      if (id === 'led.mode') setInLight(ledFor(key));
      renderSide();
      return;
    }
    if (el.dataset.eff) {
      trigEff(c, el.dataset.eff).effect = el.dataset.v;
      return trigChanged(key);
    }
    if (el.dataset.strength) {
      const v = Number(el.dataset.v);
      const ef = trigEff(c, el.dataset.strength);
      if (v === 0) ef.effect = 'off';
      else ef.force = v;
      return trigChanged(key);
    }
    if (el.dataset.tpreset) {
      const p = TPRESETS[el.dataset.tpreset];
      const tr = c.ui.trig;
      tr.link = p.link;
      tr.activation = p.activation;
      tr.l = { ...p.l };
      tr.r = { ...p.r };
      tr.preset = el.dataset.tpreset;
      tr.mode = 'custom';
      pushCfg(key, true);
      renderSide();
      return;
    }
    if (el.dataset.color) {
      const hex = el.dataset.color;
      c.led.r = parseInt(hex.slice(1, 3), 16);
      c.led.g = parseInt(hex.slice(3, 5), 16);
      c.led.b = parseInt(hex.slice(5, 7), 16);
      if (c.led.mode !== 1) c.led.mode = 1;
      pushCfg(key, true);
      setInLight(ledFor(key));
      renderSide();
      return;
    }
    const act = el.dataset.act;
    const v = el.dataset.v;
    if (!/^(power|target|wel-|welcome|intro|sheet-bg|install-drivers)/.test(act || '')) Sfx.play(act === 'menu' || act === 'settings' || act === 'raw' ? 'open' : 'tap');
    switch (act) {
      case 'win-min': return api.win('min');
      case 'win-max': return api.win('max');
      case 'win-close': return api.win('close');
      case 'view3d':
        if (V3.failed && S.settings.view3d) {
          // 3D is on but couldn't start: pressing 3D tries again (graphics may work now)
          V3.failed = false;
          V3.lost = [];
          Sfx.play('toggle-on');
          return renderWork();
        }
        Sfx.play(S.settings.view3d ? 'toggle-off' : 'toggle-on');
        V3.failed = false;          // asked again: try again (graphics may work now)
        V3.lost = [];
        return saveSetting({ view3d: !S.settings.view3d });
      case 'recenter3d':
        if (V3.view) V3.view.recenter();
        return undefined;
      case 'settings':
        // open at once; the driver check (a Windows registry read) fills in a moment later
        S.sheet = S.sheet === 'settings' ? null : 'settings';
        renderTop();
        renderOverlay();
        if (S.sheet) {
          api.drivers().then((d) => {
            S.drivers = d;
            if (S.sheet === 'settings') renderSettings();
          }).catch(() => {});
        }
        return undefined;
      case 'raw':
        S.sheet = 'raw';
        S.menu = null;
        api.core({ cmd: 'raw' });
        renderWork();
        renderOverlay();
        if (S.platform === 'win32' || S.demo) runWinCheck();
        return undefined;
      case 'raw-refresh':
        return api.core({ cmd: 'raw' });
      case 'raw-copy': {
        const lines = [`Padshift ${S.version} · ${S.platform}${S.wincheck && S.wincheck.os ? ` · Windows ${S.wincheck.os}` : ''}`, '', '[SDL]'];
        for (const r of S.raw) lines.push(`${r.name}\t${vp(r)}\t${r.backend}\t${r.guid}\t${r.status}\t${r.path || ''}`);
        if (S.rawX) {
          lines.push('', `[XInput ${S.rawX.dll || '-'}]`);
          for (const sl of S.rawX.slots || []) lines.push(`slot ${sl.slot}: ${sl.connected ? `connected ${sl.vid}:${sl.pid} subtype ${sl.subtype} sdl=${sl.sdl} direct=${sl.direct}` : 'empty'}`);
        }
        if (S.wincheck && S.wincheck.ok) {
          lines.push('', '[Windows devices]');
          for (const d of S.wincheck.devices || []) lines.push(`${d.name}\t${d.cls || '(no class)'}\t${d.status}\tcode ${d.code}\t${d.id}`);
          const hh = hidHideInfo(S.wincheck.hidhide);
          lines.push('', `[HidHide] ${hh ? `active=${hh.active} hidden=${hh.devices.join(' ; ') || '-'} allowed=${hh.apps.length}` : 'not installed'}`);
        }
        const txt = lines.join('\n');
        try {
          await navigator.clipboard.writeText(txt);
          toast(t('raw.copied'));
        } catch (_) {
          toast(t('raw.copyFail'));
        }
        return undefined;
      }
      case 'win-check':
        return runWinCheck();
      case 'use-generic':
        api.core({ cmd: 'generic', id: Number(v) });
        setTimeout(() => api.core({ cmd: 'raw' }), 400);
        return undefined;
      case 'open-devmgmt':
        api.openDeviceManager();
        return undefined;
      case 'hh-allow':
      case 'hh-unhide': {
        S.busy.fix = true;
        renderRaw();
        const r = await api.hidHideFix(act === 'hh-allow' ? 'allow' : 'unhide', v);
        S.busy.fix = false;
        toast(r && r.ok ? t('diag.fixed') : t('diag.fixFail'));
        return runWinCheck();
      }
      case 'unignore':
        api.core({ cmd: 'unignore', id: Number(v) });
        setTimeout(() => api.core({ cmd: 'raw' }), 400);
        return undefined;
      case 'sheet-bg':
        if (e.target !== el) return undefined;
        S.sheet = null;
        renderTop();
        return renderOverlay();
      case 'close-sheet':
        S.sheet = null;
        renderTop();
        return renderOverlay();
      case 'menu': {
        S.menu = S.menu === v ? null : v;
        renderWork();
        const m = S.menu && $(`.menu[data-menu="${S.menu}"]`);
        if (m) m.classList.add('just');   // only a freshly opened menu animates
        return undefined;
      }
      case 'select':
        S.selected = el.dataset.key;
        S.menu = null;
        S.pop = null;
        return render();
      case 'target': return setTarget(key, v);
      case 'power': {
        const turningOn = !c.ui.on;
        await setTarget(key, c.ui.on ? 'off' : c.ui.target);
        const p = turningOn && $('.power.on');
        if (p) p.classList.add('kick');
        return undefined;
      }
      case 'skin':
        c.ui.skin = v || null;
        S.menu = null;
        pushCfg(key, true);
        return render();
      case 'acc':
        S.open[v] = !S.open[v];
        S.accJust = S.open[v] ? v : null;
        renderSide();
        S.accJust = null;
        return undefined;
      case 'pop-row': {
        const r = el.getBoundingClientRect();
        const rtl = document.documentElement.dir === 'rtl';
        openPop('in', el.dataset.src, rtl ? r.left - 340 : r.left - 330, r.top);
        return applyHover();
      }
      case 'install-drivers': return installDrivers();
      case 'swapab': {
        const a = c.map[0];
        c.map[0] = c.map[1];
        c.map[1] = a;
        return afterRemap(key);
      }
      case 'resetmap':
        c.map = [...Array(26).keys()];
        c.tmap = [TGT_LT, TGT_RT];
        toast(t('map.resetDone'));
        return afterRemap(key);
      case 'stickside':
        S.stickSide = v;
        return renderSide();
      case 'trytrig': return tryTriggers(key);
      case 'trmode-custom':
        c.ui.trig.mode = 'custom';
        pushCfg(key, true);
        return renderSide();
      case 'rumbletest':
        pushCfg(key, true);   // the strength just set reaches the core before the test starts
        api.core({ cmd: 'rumbleTest', k: key, ms: 700 });
        return undefined;
      case 'lang':
        S.settings = await api.setSettings({ lang: v });
        return Motion.fade(() => render());
      case 'theme': return Motion.reveal(e.clientX, e.clientY, () => saveSetting({ theme: v }));
      case 'wall':
        if (v === 'custom' && !S.settings.customWallpaper) {
          const url = await api.pickWallpaper();
          if (!url) return undefined;
          S.settings = (await api.init()).settings;
          return render();
        }
        return Motion.fade(() => saveSetting({ wallpaper: v }));
      case 'pickwall': {
        const url = await api.pickWallpaper();
        if (!url) return undefined;
        S.settings = (await api.init()).settings;
        return render();
      }
      case 'logs': return api.openLogs();
      case 'kofi': {
        // say so right away: the browser can open behind Padshift or take a moment
        toast(t('kofi.opening'));
        const ok = await api.openUrl(KOFI);
        if (ok === false) toast(t('kofi.fail'));
        return;
      }
      case 'news': return showNews(S.version, notesFor(S.version));
      case 'news-close': return closeNews();
      case 'news-bg': return e.target === el ? closeNews() : undefined;
      case 'upd-news': {
        const n = await api.updateNotes();
        return n ? showNews(n.version, notesFromText(n.text), true) : undefined;
      }
      case 'gh-releases': return S.update && S.update.repo ? api.openUrl(`https://github.com/${S.update.repo}/releases`) : undefined;
      case 'gh-issue': return S.update && S.update.repo ? api.openUrl(`https://github.com/${S.update.repo}/issues/new/choose`) : undefined;
      case 'wel-next':
        S.welcomeStep = Math.min(welSteps().length - 1, S.welcomeStep + 1);
        S.welDir = 1;
        Sfx.play('next');
        if (welSteps()[S.welcomeStep] === 'setup') {
          api.drivers().then((d) => {
            S.drivers = d;
            if (!S.settings.welcomeDone && welSteps()[S.welcomeStep] === 'setup') renderWelcome();
          }).catch(() => {});
        }
        return renderWelcome();
      case 'wel-back':
        S.welcomeStep = Math.max(0, S.welcomeStep - 1);
        S.welDir = -1;
        Sfx.play('back');
        return renderWelcome();
      case 'wel-skip': return finishWelcome(true);
      case 'upd-now': {
        const r = await api.applyUpdate();
        if (r && !r.ok && r.error === 'dev') toast(t('upd.dev'));
        return undefined;
      }
      case 'upd-later':
        S.updLater = S.update && S.update.version;
        return renderUpdate();
      case 'upd-open': return api.openUpdates();
      case 'upd-check': {
        // show that it is working: GitHub can take a few seconds to answer
        if (S.checking) return;
        S.checking = true;
        render();
        try {
          S.update = await api.checkUpdate();
          if (!S.update.version && !S.update.dl) toast(t(S.update.online ? 'upd.latest' : 'upd.none'));
          else S.updLater = null;
        } catch (_) { toast(t('upd.none')); }
        S.checking = false;
        return render();
      }
      case 'wel-replay': {
        S.greet = (await api.greet().catch(() => '')) || S.greet;
        S.sheet = null; S.welcomeStep = 0; S.welDir = 1; S.welAnim = -1;
        S.settings = await api.setSettings({ welcomeDone: false });
        renderTop(); render();
        Sfx.play('hello');
        return startIntro();
      }
      case 'intro-skip': return endIntro();
      case 'wel-done': return finishWelcome(false);
      case 'pad-open':
        if (!S.live.has(v)) return undefined;
        S.selected = v;
        S.sheet = null;
        return render();
      case 'pad-forget':
        if (S.live.has(v)) return undefined;
        await api.forget(v);
        delete S.settings.devices[v];
        return renderSettings();
      default:
        return undefined;
    }
  });

  // "More options" sections remember whether they are open
  document.addEventListener('toggle', (e) => {
    const d = e.target;
    if (d && d.dataset && d.dataset.more) S.open[d.dataset.more] = d.open;
  }, true);

  // hover on the pictures
  document.addEventListener('mouseover', (e) => {
    const slot = e.target.closest('.padslot');
    let hv = null;
    if (slot && S.selected) {
      const side = slot.dataset.side;
      const pad = PADS[side];
      const part = pad && Art.partAt(pad, e.target);
      if (part && (side === 'in' || cfgOf(S.selected).out)) hv = { side, part };
    }
    const row = !hv && e.target.closest('.maprow');
    if (row) hv = { side: 'in', part: row.dataset.src, row: true };
    const same = (hv && S.hover && hv.side === S.hover.side && hv.part === S.hover.part) || (!hv && !S.hover);
    if (same) return;
    S.hover = hv;
    applyHover();
  });
  // hover on the 3D model (one canvas, so "mouseover" can't tell the buttons apart)
  document.addEventListener('mousemove', (e) => {
    if (!V3.view || !S.selected || e.buttons || !e.target.closest || !e.target.closest('.v3d')) return;
    const part = V3.view.partAt(e.clientX, e.clientY);
    const hv = part ? { side: 'in', part } : null;
    if ((hv && S.hover && S.hover.side === 'in' && S.hover.part === part && !S.hover.row) || (!hv && !S.hover)) return;
    S.hover = hv;
    applyHover();
  });
  document.addEventListener('mousemove', (e) => {
    const tip = $('#tip');
    if (!S.hover || S.hover.row) {
      if (S.hover && S.hover.row) tip.classList.remove('show');
      return;
    }
    const rtl = document.documentElement.dir === 'rtl';
    tip.style.left = `${clamp(e.clientX + (rtl ? -14 - tip.offsetWidth : 14), 8, window.innerWidth - tip.offsetWidth - 8)}px`;
    tip.style.top = `${clamp(e.clientY + 18, 8, window.innerHeight - 40)}px`;
  });

  document.addEventListener('input', (e) => {
    const el = e.target;
    const key = S.selected;
    if (el.dataset.slide) {
      const v = Number(el.value);
      const id = el.dataset.slide;
      const c = cfgOf(key);
      el.style.setProperty('--p', `${((v - el.min) / (el.max - el.min)) * 100}%`);
      let fmt = pct;
      if (id.startsWith('tr.')) {
        const [, side, field] = id.split('.');
        trigEff(c, side)[field] = v;
        c.ui.trig.preset = 'custom';
        fmt = field === 'force' ? FMT.force : field === 'start' ? FMT.start : FMT.hz;
      } else if (id.startsWith('dead.')) {
        c.ui.dead[Number(id.slice(5))] = v;
      } else setPath(c, id, v);
      const out = document.querySelector(`[data-val="${CSS.escape(id)}"]`);
      if (out) out.textContent = fmt(v);
      if (id === 'led.bright') setInLight(ledFor(key));
      pushCfg(key);
    } else if (el.matches('[data-colorpick]')) {
      const hex = el.value;
      const c = cfgOf(key);
      c.led.r = parseInt(hex.slice(1, 3), 16);
      c.led.g = parseInt(hex.slice(3, 5), 16);
      c.led.b = parseInt(hex.slice(5, 7), 16);
      c.led.mode = 1;
      setInLight(ledFor(key));
      pushCfg(key);
    }
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.matches('[data-colorpick]') || (el.dataset.slide && el.dataset.slide.startsWith('tr.'))) renderSide();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if ($('#news .news-bg:not(.closing)')) {
      closeNews();
    } else if (S.pop) {
      closePop();
      applyHover();
    } else if (S.menu) {
      S.menu = null;
      renderWork();
    } else if (S.sheet) {
      S.sheet = null;
      renderTop();
      renderOverlay();
    }
  });
  window.addEventListener('resize', () => closePop());

  // ------------------------------------------------------------------ core events
  let ready = false;
  const early = [];
  api.on('core:states', (list) => ready && onStates(list));
  api.on('core', (m) => {
    if (!ready) {
      early.push(m);   // the core can be faster than the settings; handled right after start
      return;
    }
    onCore(m);
  });
  function onCore(m) {
    switch (m.t) {
      case 'devices': {
        const before = new Set(S.live.keys());
        S.live.clear();
        for (const d of m.list) {
          S.live.set(d.k, d);
          const st = devStore(d.k);
          st.type = d.type;
          st.name = d.name;
          st.edge = d.edge;
        }
        if (!S.selected || !S.live.has(S.selected)) S.selected = m.list.length ? m.list[0].k : null;
        for (const d of m.list) cfgOf(d.k);
        // a controller plugged in while Padshift runs: show it straight away
        const added = m.list.filter((d) => !before.has(d.k));
        const removed = [...before].filter((k) => !S.live.has(k));
        const settled = S.firstList && Date.now() - S.firstList > 3000;
        if (!S.firstList) S.firstList = Date.now();
        else if (added.length && settled) {
          const nd = added[added.length - 1];
          S.selected = nd.k;
          S.menu = null;
          toast(t('conn.new', { name: displayName(nd.k, nd) }));
        }
        if (settled && added.length) Sfx.play('connect');
        else if (settled && removed.length) Sfx.play('disconnect');
        const changed = before.size !== S.live.size || [...S.live.keys()].some((k) => !before.has(k));
        if (changed) {
          S.pop = null;
          render();
          if (S.sheet === 'raw') api.core({ cmd: 'raw' });
          if (S.justAuto && S.live.has(S.justAuto)) {
            // plug and play: it is already converting, nothing to click
            const k = S.justAuto;
            S.justAuto = null;
            if (S.settings.welcomeDone) setTimeout(() => {
              toast(t('auto.ready', { name: displayName(k, S.live.get(k)), target: t(`tgt.${cfgOf(k).ui.target}`) }));
              Sfx.play('power-on');
            }, 700);
            const dr = S.drivers || {};
            if (S.settings.autoHide && S.platform === 'win32' && dr.hidhide && dr.hidhide.ok && !S.settings.hidden[k]) setHide(true, k);
          }
          S.justAuto = null;
        } else {
          // battery / connection changes only
          const d = S.selected && S.live.get(S.selected);
          const meta = document.querySelector('.padcard.in .meta');
          if (d && meta) meta.innerHTML = `${connLine(d)}<span class="hz"><b class="num" id="hz">${(S.states.get(S.selected) || d).hz || 0}</b> Hz</span>`;
          refreshPills();
        }
        break;
      }
      case 'connected': {
        // a controller came back: give it its saved settings
        const st = S.settings.devices[m.k];
        if (st && st.cfg) {
          if (st.cfg.ui) derive(m.k);
          api.configure(m.k, st.cfg);
        }
        break;
      }
      case 'out': {
        S.out.set(m.k, { kind: m.kind, state: m.state, err: m.err });
        if (m.k === S.selected) {
          const os = $('#outstate');
          if (os) os.innerHTML = outStateLine(m.k);
        }
        refreshPills();
        break;
      }
      case 'fb':
        S.fb.set(m.k, m);
        if (m.k === S.selected) {
          setInLight(ledFor(m.k));
          const c = cfgOf(m.k);
          if (PADS.out) Art.setLight(PADS.out, c.out && Art.family(targetSkin(m.k)) === 'ps' && m.led ? m.led : null);
        }
        break;
      case 'raw':
        S.raw = m.list || [];
        S.rawX = m.xinput || null;
        if (S.sheet === 'raw') renderRaw();
        break;
      case 'viiper':
        S.viiper = !!m.ok;
        if (S.sheet === 'settings') renderSettings();
        break;
      default:
        break;
    }
  }

  // ------------------------------------------------------------------ start
  (async () => {
    const [init, art] = await Promise.all([api.init(), api.art()]);
    Art.init(art);
    S.settings = init.settings;
    S.platform = init.platform;
    S.demo = init.demo;
    S.version = init.version;
    S.drivers = init.drivers;
    S.viiper = !!(init.drivers && init.drivers.viiper);
    S.greet = init.greet || '';
    S.update = init.update || null;
    api.on('greet', (name) => {
      if (!name || name === S.greet) return;
      S.greet = name;
      const nm = $('.wel-intro .wi-name');
      if (nm) nm.textContent = t('wel.hi', { name });
      const h = $('.wel2-card h1.hi');
      if (h) h.textContent = t('wel.hi', { name });
    });
    api.on('update', (u) => {
      S.update = u;
      if (u.state === 'ready' && S.updLater !== u.version) Sfx.play('connect');
      renderUpdate();
    });
    const newsNow = S.settings.welcomeDone && S.settings.notesSeen !== S.version && notesFor(S.version);
    if (S.settings.notesSeen !== S.version) S.settings = await api.setSettings({ notesSeen: S.version });
    if (newsNow) setTimeout(() => showNews(S.version, notesFor(S.version)), 1400);
    if (init.updated && !(newsNow && init.updated.ok)) setTimeout(() => {
      toast(init.updated.ok ? t('upd.done', { v: init.updated.version }) : updErrText(init.updated.error));
      Sfx.play(init.updated.ok ? 'success' : 'error');
    }, 900);
    Sfx.set(S.settings.sounds !== false, S.settings.soundVol);
    const sfxReady = Sfx.init();
    if (!S.settings.welcomeDone) {
      S.intro = true;
      sfxReady.then(() => setTimeout(() => Sfx.play('hello'), 150));
    }
    if (!S.settings.lang) S.settings = await api.setSettings({ lang: I18N.pick(init.osLang) });
    ready = true;
    render();
    if (S.intro) startIntro();
    for (const m of early.splice(0)) onCore(m);
    api.core({ cmd: 'list' });
  })();
})();

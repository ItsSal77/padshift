// Controller pictures: picks the right picture for a controller (controllers/manifest.json), puts
// the SVG in the page and drives it live (pressed buttons glow, sticks move, triggers fill,
// touchpad fingers, lightbar colour). The pictures come from open-source drawings, see manifest.
(function () {
  // SDL button order (same as the core)
  const BTN = ['south', 'east', 'west', 'north', 'back', 'guide', 'start', 'ls', 'rs', 'lb', 'rb', 'up', 'down', 'left', 'right',
    'misc1', 'rp1', 'lp1', 'rp2', 'lp2', 'touchpad'];
  const NBTN = 26;
  const TGT_LT = NBTN;
  const TGT_RT = NBTN + 1;

  let M = null;          // manifest
  let SVGS = {};         // skin id -> svg text
  let uid = 0;

  function init(data) {
    M = data && data.manifest ? data.manifest : { skins: {}, labels: {}, match: [], targets: [], fallback: {} };
    SVGS = (data && data.svgs) || {};
  }
  const skins = () => Object.keys(M.skins).filter((id) => SVGS[id]);
  const skin = (id) => M.skins[id] || null;
  const family = (id) => (M.skins[id] ? M.skins[id].family : 'generic');
  const targets = () => M.targets;

  // ------------------------------------------------------------------ which picture for a controller
  function hex4(n) { return (Number(n) || 0).toString(16).padStart(4, '0'); }
  function pick(dev) {
    if (!dev) return { skin: 'xbox360', guessed: true };
    const vp = `${hex4(dev.vid)}:${hex4(dev.pid)}`;
    const name = String(dev.name || '').toLowerCase();
    const guid = String(dev.guid || '').toLowerCase();
    for (const r of M.match) {
      if (!SVGS[r.skin]) continue;
      if (r.type && !r.type.includes(dev.type)) continue;
      if (r.vidpid && !r.vidpid.includes(vp)) continue;
      if (r.backend && !r.backend.includes(dev.backend)) continue;
      if (r.guid && !r.guid.some((g) => guid.startsWith(g.toLowerCase()))) continue;
      if (r.name) {
        let re;
        try { re = new RegExp(r.name, 'i'); } catch (_) { continue; }
        if (!re.test(name)) continue;
      }
      return { skin: r.skin, guessed: !!r.guess || !!dev.generic };
    }
    // nothing known: guess from the family. XInput / Xbox-type pads have offset sticks,
    // plain DirectInput pads are mostly PlayStation-shaped (sticks side by side).
    const fb = M.fallback || {};
    const asym = dev.backend === 'xinput' || dev.type === 'xbox360' || dev.type === 'xboxone';
    const id = (asym ? fb.asymmetric : fb.symmetric) || fb.default || skins()[0];
    return { skin: SVGS[id] ? id : skins()[0], guessed: true };
  }

  // ------------------------------------------------------------------ names of the buttons
  const labelCache = new Map();
  function labels(id) {
    const set = (M.skins[id] && M.skins[id].labels) || 'xbox360';
    if (labelCache.has(set)) return labelCache.get(set);
    const out = {};
    const chain = [];
    let cur = M.labels[set];
    while (cur && chain.length < 5) {
      chain.unshift(cur);
      cur = cur.inherit ? M.labels[cur.inherit] : null;
    }
    for (const c of chain) Object.assign(out, c);
    delete out.inherit;
    labelCache.set(set, out);
    return out;
  }
  // part: a BTN name, 'lt' or 'rt'
  function label(id, part) {
    const l = labels(id)[part];
    if (l == null) return I18N.t(`b.${part}`);
    return l.startsWith('@') ? I18N.t(l.slice(1)) : l;
  }

  // small key icon, the way the button is printed on the controller
  const FACE_COL = {
    ps: { south: '#7da4ff', east: '#ff6f73', west: '#f39ad8', north: '#45d1b0' },
    xbox: { south: '#5dc04a', east: '#ef4a43', west: '#3e95f0', north: '#f3c330' },
  };
  function psSymbol(b) {
    switch (b) {
      case 'south': return '<path d="M7.6 7.6l8.8 8.8M16.4 7.6l-8.8 8.8"/>';
      case 'east': return '<circle cx="12" cy="12" r="4.8"/>';
      case 'west': return '<rect x="7.6" y="7.6" width="8.8" height="8.8" rx="0.6"/>';
      default: return '<path d="M12 6.8l5.2 8.6H6.8z"/>';
    }
  }
  const DPAD = {
    up: 'M12 6.5l4 5h-8z', down: 'M12 17.5l-4-5h8z', left: 'M6.5 12l5-4v8z', right: 'M17.5 12l-5 4V8z',
  };
  function glyph(id, part) {
    const fam = family(id);
    if (['south', 'east', 'west', 'north'].includes(part)) {
      if (fam === 'ps') {
        const c = FACE_COL.ps[part];
        return `<span class="kc face"><svg viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${psSymbol(part)}</svg></span>`;
      }
      const c = fam === 'xbox' ? FACE_COL.xbox[part] : 'currentColor';
      return `<span class="kc face" style="color:${c}">${label(id, part)}</span>`;
    }
    if (DPAD[part]) return `<span class="kc"><svg viewBox="0 0 24 24"><path d="${DPAD[part]}" fill="currentColor"/></svg></span>`;
    const txt = label(id, part);
    const short = txt.length <= 3 && !/\s/.test(txt);
    if (short) return `<span class="kc cap">${txt.replace(/[&<>]/g, '')}</span>`;
    return '<span class="kc dot"><i></i></span>';
  }

  // ------------------------------------------------------------------ putting a picture in the page
  // Each copy gets its own id prefix, so two copies of the same picture never share clip ids.
  function prefixed(text, p) {
    return text
      .replace(/(\s)id="([^"]+)"/g, `$1id="${p}$2"`)
      .replace(/url\(#([^)"']+)\)/g, `url(#${p}$1)`)
      .replace(/href="#([^"]+)"/g, `href="#${p}$1"`);
  }

  const SVGNS = 'http://www.w3.org/2000/svg';
  // A live picture. mount() returns one; the app keeps it and moves it between renders.
  function mount(id) {
    const text = SVGS[id];
    if (!text) return null;
    const p = `a${++uid}-`;
    const host = document.createElement('div');
    host.className = 'art';
    host.dataset.skin = id;
    host.innerHTML = prefixed(text, p);
    const svg = host.querySelector('svg');
    svg.removeAttribute('id');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    const defs = document.createElementNS(SVGNS, 'defs');
    svg.insertBefore(defs, svg.firstChild);

    const parts = new Map();
    const add = (name, el) => {
      if (!parts.has(name)) parts.set(name, []);
      parts.get(name).push(el);
    };
    svg.querySelectorAll('[data-part]').forEach((el) => add(el.dataset.part, el));

    // a touchpad outline for pictures that have none drawn as its own piece
    const sk = M.skins[id] || {};
    if (sk.touchpad && !parts.has('touchpad')) {
      const tp = document.createElementNS(SVGNS, 'path');
      tp.setAttribute('d', sk.touchpad);
      tp.setAttribute('class', 'tp-overlay');
      tp.dataset.part = 'touchpad';
      tp.dataset.role = 'fill';
      svg.appendChild(tp);
      add('touchpad', tp);
    }

    // trigger fill: a copy of the trigger in the accent colour, clipped to how far it is pulled
    const trig = {};
    for (const t of ['lt', 'rt']) {
      const el = (parts.get(t) || [])[0];
      if (!el) continue;
      const cp = document.createElementNS(SVGNS, 'clipPath');
      cp.setAttribute('id', `${p}clip-${t}`);
      cp.setAttribute('clipPathUnits', 'objectBoundingBox');
      const r = document.createElementNS(SVGNS, 'rect');
      r.setAttribute('x', '-0.05');
      r.setAttribute('y', '0');
      r.setAttribute('width', '1.1');
      r.setAttribute('height', '0');
      cp.appendChild(r);
      defs.appendChild(cp);
      const fill = el.cloneNode(true);
      fill.removeAttribute('data-part');
      fill.removeAttribute('id');
      fill.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
      fill.querySelectorAll('[data-part],[data-role]').forEach((n) => { n.removeAttribute('data-part'); n.removeAttribute('data-role'); });
      fill.setAttribute('class', 'tfill');
      fill.setAttribute('clip-path', `url(#${p}clip-${t})`);
      // the glow goes on a wrapper, so it is drawn after the cut and follows the trigger's shape
      // (on the clipped copy itself it was cut too, leaving a faint square around the trigger)
      const glow = document.createElementNS(SVGNS, 'g');
      glow.setAttribute('class', 'tglow');
      glow.appendChild(fill);
      el.after(glow);
      trig[t] = { rect: r, last: -1, fill };
    }

    const pad = {
      id, host, svg, parts, trig,
      sticks: { ls: svg.querySelector('[data-move="ls"]'), rs: svg.querySelector('[data-move="rs"]') },
      travel: null,
      touch: null,
      lastBits: -1,
      lastStick: [9, 9, 9, 9],
      led: null,
      hl: new Set(),
    };
    return pad;
  }

  // measure once the picture is in the page (getBBox needs layout)
  function measure(pad) {
    if (pad.travel) return true;
    try {
      pad.travel = {};
      for (const s of ['ls', 'rs']) {
        const g = pad.sticks[s];
        if (!g) continue;
        const b = g.getBBox();
        if (!b.width) {
          pad.travel = null;
          return false;
        }
        pad.travel[s] = Math.min(b.width, b.height) * 0.2;
      }
      const tp = (pad.parts.get('touchpad') || [])[0];
      if (tp) {
        const b = tp.getBBox();
        const g = document.createElementNS(SVGNS, 'g');
        g.setAttribute('class', 'touch-dots');
        if (tp.getAttribute('transform')) g.setAttribute('transform', tp.getAttribute('transform'));
        const r = Math.max(b.width, b.height) * 0.045;
        const dots = [0, 1].map(() => {
          const c = document.createElementNS(SVGNS, 'circle');
          c.setAttribute('r', r.toFixed(2));
          c.setAttribute('class', 'tdot');
          g.appendChild(c);
          return c;
        });
        tp.after(g);
        pad.touch = { box: [b.x + r, b.y + r, b.width - 2 * r, b.height - 2 * r], dots, on: [false, false] };
      }
      return true;
    } catch (_) {
      pad.travel = null;
      return false;
    }
  }

  function setBits(pad, bits) {
    bits >>>= 0;
    if (bits === pad.lastBits) return;
    const changed = pad.lastBits < 0 ? 0xffffffff : (bits ^ pad.lastBits);
    pad.lastBits = bits;
    for (let i = 0; i < BTN.length; i++) {
      if (!((changed >>> i) & 1)) continue;
      const els = pad.parts.get(BTN[i]);
      if (!els) continue;
      const on = ((bits >>> i) & 1) === 1;
      for (const el of els) el.classList.toggle('on', on);
    }
  }

  function setSticks(pad, a) {
    if (!measure(pad)) return;
    for (const [s, ix] of [['ls', 0], ['rs', 2]]) {
      const g = pad.sticks[s];
      const tr = pad.travel[s];
      if (!g || !tr) continue;
      const x = a[ix] || 0;
      const y = a[ix + 1] || 0;
      if (Math.abs(x - pad.lastStick[ix]) < 0.004 && Math.abs(y - pad.lastStick[ix + 1]) < 0.004) continue;
      pad.lastStick[ix] = x;
      pad.lastStick[ix + 1] = y;
      g.setAttribute('transform', `translate(${(x * tr).toFixed(2)} ${(y * tr).toFixed(2)})`);
    }
  }

  function setTriggers(pad, l, r) {
    for (const [t, v] of [['lt', l], ['rt', r]]) {
      const tg = pad.trig[t];
      if (!tg) continue;
      const q = Math.round(Math.max(0, Math.min(1, v || 0)) * 100) / 100;
      if (q === tg.last) continue;
      tg.last = q;
      tg.rect.setAttribute('height', String(q));
      for (const el of pad.parts.get(t) || []) el.classList.toggle('pulled', q > 0.02);
    }
  }

  function setTouch(pad, tp) {
    if (!pad.touch || !tp) return;
    const [x, y, w, h] = pad.touch.box;
    pad.touch.dots.forEach((dot, i) => {
      const f = tp[i];
      const on = !!(f && f[0]);
      if (on !== pad.touch.on[i]) {
        dot.classList.toggle('on', on);
        pad.touch.on[i] = on;
      }
      if (on) {
        dot.setAttribute('cx', (x + f[1] * w).toFixed(1));
        dot.setAttribute('cy', (y + f[2] * h).toFixed(1));
      }
    });
  }

  function setLight(pad, rgb) {
    const key = rgb ? rgb.join(',') : '';
    if (!pad || pad.led === key) return;
    pad.led = key;
    for (const el of pad.parts.get('lightbar') || []) {
      const leds = el.dataset.role === 'led' ? [el] : el.querySelectorAll('[data-role="led"]');
      for (const l of leds) {
        if (rgb) l.style.setProperty('fill', `rgb(${key})`, 'important');
        else l.style.removeProperty('fill');
      }
      el.classList.toggle('lit', !!rgb);
      if (rgb) el.style.setProperty('--led', `rgb(${key})`);
    }
  }

  // hover/press links between the two pictures
  function highlight(pad, names) {
    const next = new Set(names);
    for (const n of pad.hl) if (!next.has(n)) for (const el of pad.parts.get(n) || []) el.classList.remove('hl');
    for (const n of next) if (!pad.hl.has(n)) for (const el of pad.parts.get(n) || []) el.classList.add('hl');
    pad.hl = next;
  }

  // full live update from a core state message; out = { bits, a: [lx,ly,rx,ry], lt, rt }
  function update(pad, v) {
    if (!pad || !v) return;
    setBits(pad, v.bits);
    setSticks(pad, v.a);
    setTriggers(pad, v.lt, v.rt);
    if (v.tp) setTouch(pad, v.tp);
  }

  function partAt(pad, target) {
    const el = target && target.closest && target.closest('[data-part]');
    if (!el || !pad.svg.contains(el)) return null;
    const n = el.dataset.part;
    return n === 'lightbar' ? null : n;
  }

  function img(id) {
    const s = M.skins[id];
    return s ? `<img class="art-img" src="controllers/${s.file}" alt="" draggable="false">` : '';
  }

  window.Art = {
    BTN, NBTN, TGT_LT, TGT_RT,
    init, skins, skin, family, targets, pick, labels, label, glyph,
    mount, update, setLight, highlight, partAt, img,
    svgText: (id) => SVGS[id] || null,
    get manifest() { return M; },
  };
})();

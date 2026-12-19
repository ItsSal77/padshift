// Interface sounds: SND01 "sine" by sound designer Yasuhiro Tsuchiya (snd.dev, free UI sound kit).
// Loaded once, played through Web Audio so they start instantly and never stack up loudly.
(() => {
  const NAMES = ['tap', 'toggle-on', 'toggle-off', 'next', 'back', 'power-on', 'power-off', 'connect', 'disconnect', 'success', 'error', 'hello', 'open'];
  // per-sound level, so the set sounds even
  const LEVEL = { tap: 0.46, 'toggle-on': 0.9, 'toggle-off': 0.9, next: 0.36, back: 0.31, 'power-on': 0.73, 'power-off': 0.66, connect: 0.46, disconnect: 0.9, success: 0.82, error: 0.3, hello: 0.82, open: 0.9 };
  let ctx = null;
  let master = null;
  const buf = {};
  const last = {};
  let enabled = true;
  let volume = 0.7;
  let loading = null;

  function load() {
    if (loading) return loading;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.destination);
    } catch (_) {
      ctx = null;
      return Promise.resolve();
    }
    loading = Promise.all(NAMES.map(async (n) => {
      try {
        const r = await fetch(`sounds/${n}.ogg`);
        buf[n] = await ctx.decodeAudioData(await r.arrayBuffer());
      } catch (_) { /* a missing sound just stays silent */ }
    }));
    return loading;
  }

  function play(name, opts = {}) {
    if (!enabled || !ctx || !buf[name] || document.hidden) return;
    const now = performance.now();
    if (last[name] && now - last[name] < 45) return;   // fast repeats would just get loud
    last[name] = now;
    if (ctx.state === 'suspended') ctx.resume();
    const src = ctx.createBufferSource();
    src.buffer = buf[name];
    if (opts.rate) src.playbackRate.value = opts.rate;
    const g = ctx.createGain();
    g.gain.value = (LEVEL[name] || 0.4) * (opts.gain || 1);
    src.connect(g).connect(master);
    src.start(opts.delay ? ctx.currentTime + opts.delay : 0);
  }

  window.Sfx = {
    init: load,
    play,
    set(on, vol) {
      enabled = !!on;
      if (typeof vol === 'number') volume = Math.max(0, Math.min(1, vol));
      if (master) master.gain.value = volume;
    },
    get on() { return enabled; },
  };
})();

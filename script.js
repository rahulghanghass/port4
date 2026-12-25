const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- Hero: the nightly pipeline, drawn as data flowing source -> SQL Server -> reports
const canvas = document.getElementById('flow');
const ctx = canvas.getContext('2d');
const SOURCES = ['Infor Momentum', 'ProjectDox', 'ePermits', 'Govolution', 'SAP'];
const OUTPUTS = ['Power BI', 'SSRS', 'Excel'];
const LABEL_FONT = '500 12px "JetBrains Mono", Consolas, monospace';
let W = 0, H = 0, vertical = false, paths = [], particles = [], running = false;
// Boot: routes draw in order (sources, core, reports, leaders), then data starts flowing
let boot = reduce || !('IntersectionObserver' in window) ? 1 : 0, bootStart = 0; // no observer: draw it complete
const BOOT_MS = 1800;
const phase = (a, b) => { const k = Math.max(0, Math.min(1, (boot - a) / (b - a))); return 1 - Math.pow(1 - k, 3); };
const SPANS = { in: [0, 0.45], out: [0.35, 0.7], end: [0.6, 0.92] };
let pointer = null; // crosshair position over the canvas, null when away

function layout() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  W = canvas.clientWidth; H = canvas.clientHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  vertical = matchMedia('(max-width: 900px)').matches; // same breakpoint as the canvas height in styles.css
  // Node positions as fractions of the canvas. Phones: sources in a column, then the core, then a row of outputs
  const spread = (n, i, lo, hi) => lo + ((hi - lo) * (i + 0.5)) / n;
  const pt = (x, y) => ({ x: x * W, y: y * H });
  // Source labels sit left of their nodes, so place the nodes after the widest label
  ctx.font = LABEL_FONT;
  const lx = Math.max(...SOURCES.map((n) => ctx.measureText(n).width)) + 30;
  // Phones: the core sits in the space right of the label column
  const core = vertical ? { x: (lx + W) / 2, y: 0.56 * H } : pt(0.5, 0.5);
  const srcs = SOURCES.map((name, i) => ({ name, x: vertical ? lx : Math.max(0.14 * W, lx), y: (vertical ? spread(5, i, 0.03, 0.4) : spread(5, i, 0.08, 0.92)) * H }));
  const leaders = vertical ? pt(0.5, 0.96) : { x: Math.min(0.94 * W, W - 52), y: 0.5 * H }; // room for its label
  // Outputs keep a clear gap before the leaders node on narrow canvases
  const ox = Math.min(0.8 * W, leaders.x - 110);
  const outs = OUTPUTS.map((name, i) => ({ name, ...(vertical ? pt(spread(3, i, 0.08, 0.92), 0.82) : { x: ox, y: spread(3, i, 0.2, 0.8) * H }) }));
  // dir: 'h' curves leave and enter sideways, 'v' curves leave and enter top to bottom
  const out = vertical ? 'v' : 'h';
  paths = [
    ...srcs.map((s) => ({ a: s, b: core, kind: 'in', dir: 'h' })),
    ...outs.map((o) => ({ a: core, b: o, kind: 'out', dir: out })),
    ...outs.map((o) => ({ a: o, b: leaders, kind: 'end', dir: out })),
  ];
  layout.nodes = { srcs, outs, core, leaders };
  // Fewer particles on small canvases
  const n = Math.round(Math.min(90, (W * H) / 9000));
  particles = Array.from({ length: n }, () => spawn(Math.random()));
}

function spawn(t = 0) {
  const p = paths[Math.floor(Math.random() * paths.length)];
  return { p, t, speed: 0.0025 + Math.random() * 0.004, lime: Math.random() < 0.18 };
}

// Cubic curve between two nodes, sideways or top to bottom
function point(path, t) {
  const { a, b } = path, v = path.dir === 'v';
  const k = v ? (b.y - a.y) * 0.5 : (b.x - a.x) * 0.5;
  const c1 = v ? { x: a.x, y: a.y + k } : { x: a.x + k, y: a.y };
  const c2 = v ? { x: b.x, y: b.y - k } : { x: b.x - k, y: b.y };
  const u = 1 - t;
  return {
    x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x,
    y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y,
  };
}

function label(text, x, y, align, color = '#a4aab8') {
  ctx.font = LABEL_FONT;
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

function draw() {
  const { srcs, outs, core, leaders } = layout.nodes;
  ctx.clearRect(0, 0, W, H);

  // Faint measuring grid
  ctx.strokeStyle = 'rgba(237,240,245,0.035)'; ctx.lineWidth = 1;
  for (let x = 0.5; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0.5; y < H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

  // Crosshair: follows the pointer and locks onto the nearest system
  if (pointer && boot >= 1) {
    const { x, y } = pointer;
    ctx.strokeStyle = 'rgba(212,255,58,0.28)'; ctx.lineWidth = 1; ctx.setLineDash([3, 5]);
    ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); ctx.stroke();
    ctx.setLineDash([]);
    label(`X ${String(Math.round(x)).padStart(4, '0')}  Y ${String(Math.round(y)).padStart(4, '0')}`, x + 12, y + 18, 'left', 'rgba(212,255,58,0.8)');
    const all = [...srcs, ...outs, { ...core, name: 'SQL Server' }, { ...leaders, name: '25+ leaders' }];
    const near = all.reduce((m, n) => { const d = Math.hypot(n.x - x, n.y - y); return d < m.d ? { n, d } : m; }, { n: null, d: 90 }).n;
    if (near) {
      const r = near.name === 'SQL Server' ? 54 : 14, c = 8;
      ctx.strokeStyle = '#d4ff3a'; ctx.lineWidth = 2; ctx.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const cx = near.x + sx * r, cy = near.y + sy * r;
        ctx.moveTo(cx, cy - sy * c); ctx.lineTo(cx, cy); ctx.lineTo(cx - sx * c, cy);
      }
      ctx.stroke();
      label(`LOCK  ${near.name.toUpperCase()}`, near.x + r + 10, near.y - r, 'left', '#d4ff3a');
    }
  }

  // Routes, drawn up to their boot progress
  for (const path of paths) {
    const steps = Math.round(40 * phase(...SPANS[path.kind]));
    if (!steps) continue;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) { const q = point(path, i / 40); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }
    ctx.strokeStyle = path.kind === 'end' ? 'rgba(212,255,58,0.35)' : 'rgba(237,240,245,0.14)';
    ctx.lineWidth = 1; ctx.stroke();
  }

  // Particles, once the routes are in
  ctx.globalAlpha = phase(0.85, 1);
  for (const d of particles) {
    const q = point(d.p, d.t);
    ctx.fillStyle = d.lime ? '#d4ff3a' : 'rgba(237,240,245,0.75)';
    ctx.fillRect(q.x - 1.5, q.y - 1.5, 3, 3);
  }

  // Nodes
  const node = (n, r) => { ctx.fillStyle = '#06070a'; ctx.strokeStyle = 'rgba(237,240,245,0.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.rect(n.x - r, n.y - r, r * 2, r * 2); ctx.fill(); ctx.stroke(); };
  ctx.globalAlpha = phase(0, 0.2);
  srcs.forEach((s) => { node(s, 4); label(s.name, s.x - 14, s.y, 'right'); });
  ctx.globalAlpha = phase(0.6, 0.8);
  outs.forEach((o) => { node(o, 4); vertical ? label(o.name, o.x, o.y - 16, 'center', '#edf0f5') : label(o.name, o.x, o.y - 18, 'center', '#edf0f5'); });

  // SQL Server core: two square rings and a solid center
  ctx.globalAlpha = phase(0.3, 0.5);
  ctx.strokeStyle = 'rgba(237,240,245,0.22)'; ctx.strokeRect(core.x - 44, core.y - 44, 88, 88);
  ctx.strokeStyle = 'rgba(237,240,245,0.5)'; ctx.strokeRect(core.x - 28, core.y - 28, 56, 56);
  ctx.fillStyle = '#d4ff3a'; ctx.fillRect(core.x - 5, core.y - 5, 10, 10);
  label('SQL Server', core.x, core.y + 62, 'center', '#edf0f5');
  label('SSIS + Python', core.x, core.y + 80, 'center');

  ctx.globalAlpha = phase(0.85, 1);
  ctx.fillStyle = '#d4ff3a'; ctx.fillRect(leaders.x - 5, leaders.y - 5, 10, 10);
  vertical ? label('25+ leaders', leaders.x + 16, leaders.y, 'left', '#d4ff3a') : label('25+ leaders', leaders.x, leaders.y + 22, 'center', '#d4ff3a');
  ctx.globalAlpha = 1;
}

function tick(now) {
  if (!running) return;
  if (boot < 1) { bootStart ||= now; boot = Math.min(1, (now - bootStart) / BOOT_MS); }
  for (let i = 0; i < particles.length; i++) {
    const d = particles[i];
    d.t += d.speed;
    if (d.t >= 1) particles[i] = spawn();
  }
  draw();
  requestAnimationFrame(tick);
}

if (ctx) {
layout(); draw();
if (!reduce && 'IntersectionObserver' in window) {
  // Animate only while the canvas is on screen
  new IntersectionObserver(([e]) => {
    const was = running; running = e.isIntersecting;
    if (running && !was) requestAnimationFrame(tick);
  }).observe(canvas);
}
if (!reduce) {
  canvas.addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(); pointer = { x: e.clientX - r.left, y: e.clientY - r.top }; });
  canvas.addEventListener('pointerleave', () => { pointer = null; });
  addEventListener('scroll', () => { pointer = null; }, { passive: true }); // the canvas moved under a still pointer
}
let resizeTimer;
addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { layout(); draw(); }, 120); });
document.fonts?.ready.then(() => { layout(); draw(); }); // re-measure labels once the mono font is in
}

// ---- Stats: count up once when the band comes into view
const fmt = (v, dec) => v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
if (!reduce && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    io.unobserve(e.target);
    const el = e.target, end = parseFloat(el.dataset.count), dec = +el.dataset.dec || 0;
    const pre = el.dataset.prefix || '', suf = el.dataset.suffix || '', t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 1200), eased = 1 - Math.pow(1 - k, 3);
      el.textContent = pre + fmt(end * eased, dec) + suf;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }), { threshold: 0.6 });
  document.querySelectorAll('[data-count]').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.top < innerHeight && r.bottom > 0) return;
    el.textContent = (el.dataset.prefix || '') + fmt(0, +el.dataset.dec || 0) + (el.dataset.suffix || '');
    io.observe(el);
  });
}

// ---- Copy email
const note = document.querySelector('.copy-note');
document.querySelectorAll('[data-copy]').forEach((btn) => btn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(btn.dataset.copy);
    note.textContent = 'Copied';
    clearTimeout(note.timer); note.timer = setTimeout(() => { note.textContent = ''; }, 2500);
  } catch {
    clearTimeout(note.timer); note.textContent = btn.dataset.copy; // clipboard blocked: show it so it can be copied by hand
  }
}));

// ---- Motion: reveals, masked titles and the section marker. Off with reduced motion.
if (!reduce && 'IntersectionObserver' in window) {
  document.documentElement.classList.add('motion'); // reveal start states apply from here on
  // Hero lines rise out of their masks (CSS runs the animation)
  document.querySelectorAll('.display .line').forEach((l) => { l.innerHTML = `<span class="rise">${l.innerHTML}</span>`; });

  // Titles rise out of a mask
  document.querySelectorAll('.h2, .giant').forEach((h) => {
    h.innerHTML = `<span class="mask"><span>${h.innerHTML}</span></span>`;
    h.dataset.reveal = 'mask';
  });

  // Toolkit: each tool arrives in turn
  const core = document.querySelector('.core');
  if (core) {
    core.innerHTML = core.innerHTML.split('<i>/</i>').map((t, i) => `<span class="tok" style="--t:${i}">${t.trim()}</span>`).join(' <i>/</i> ');
    core.dataset.reveal = 'tokens';
  }
  document.querySelector('.protocol')?.setAttribute('data-reveal', 'draw');

  // Fade and rise, staggered among siblings (capped so long lists don't lag)
  const groups = ['.note', '.band-grid > .stat', '.ai-grid > *', '.ai-sub', '.auto-row > li', '.job', '.projects > li', '.more > div', '.creds > li', '.contact .meta', '.mail', '.contact-row'];
  document.querySelectorAll(groups.join(',')).forEach((el) => {
    const sibs = [...el.parentElement.children].filter((c) => c.matches(groups.join(',')));
    el.dataset.reveal = '';
    el.style.setProperty('--i', Math.min(sibs.indexOf(el), 5));
  });

  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    e.target.classList.add('in');
    io.unobserve(e.target);
  }), { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('[data-reveal]').forEach((el) => io.observe(el));
}

// ---- Section marker: a lime line under the nav link of the section in view
const navEl = document.querySelector('.nav nav');
const spyLinks = [...document.querySelectorAll('.nav-links a[href^="#"]')];
const spyTargets = spyLinks.map((a) => document.querySelector(a.hash));
if (navEl && spyLinks.length) {
  const spy = document.createElement('span');
  spy.className = 'spy'; spy.setAttribute('aria-hidden', 'true');
  navEl.append(spy);
  let current = -2, queued = false;
  const place = () => {
    queued = false;
    let idx = -1;
    spyTargets.forEach((t, i) => { if (t && t.getBoundingClientRect().top <= innerHeight * 0.4) idx = i; });
    if (idx === current) return;
    current = idx;
    spyLinks.forEach((a, i) => (i === idx ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
    if (idx < 0) { spy.style.opacity = '0'; return; }
    const n = navEl.getBoundingClientRect(), r = spyLinks[idx].getBoundingClientRect();
    spy.style.transform = `translate(${r.left - n.left}px, ${r.bottom - n.top + 8}px) scaleX(${r.width})`;
    spy.style.opacity = '1';
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(place); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', () => { current = -2; queue(); });
  document.fonts?.ready.then(() => { current = -2; queue(); });
  place();
}

// ---- Futuristic layer: decoding labels, scan lines and card tilt
if (!reduce && 'IntersectionObserver' in window) {
  const GLYPHS = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789<>/[]{}#*+=';
  // Mono labels decode from random glyphs, left to right; mono keeps the width steady
  const decode = (el, dur = 800) => {
    if (getComputedStyle(el).display === 'none') return; // hidden labels stay untouched, so sibling order holds
    const final = el.textContent, t0 = performance.now();
    const sr = document.createElement('span');
    sr.className = 'sr-only'; sr.textContent = final;
    el.after(sr); el.setAttribute('aria-hidden', 'true');
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur), done = Math.floor(k * final.length);
      el.textContent = k < 1
        ? [...final].map((ch, i) => (i < done || ch === ' ' ? ch : GLYPHS[(Math.random() * GLYPHS.length) | 0])).join('')
        : final;
      if (k < 1) requestAnimationFrame(step);
      else { el.removeAttribute('aria-hidden'); sr.remove(); }
    };
    requestAnimationFrame(step);
  };
  // shortcut: hero labels decode on load, the rest when they scroll in; nested markup is skipped so links stay intact
  document.querySelectorAll('.hero .meta span, .viz-bar span').forEach((el, i) => setTimeout(() => decode(el), 300 + i * 120));
  const decodeIo = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    decodeIo.unobserve(e.target); decode(e.target);
  }), { threshold: 0.6 });
  document.querySelectorAll('.note, .ai-sub, .case-n, .contact .meta span').forEach((el) => { if (!el.children.length) decodeIo.observe(el); });

  // A lime scan line sweeps each panel once as it arrives
  const scanIo = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    scanIo.unobserve(e.target);
    const line = document.createElement('span');
    line.className = 'scan'; line.setAttribute('aria-hidden', 'true');
    line.style.setProperty('--h', `${e.target.clientHeight - 1}px`);
    e.target.append(line);
    line.addEventListener('animationend', () => line.remove());
  }), { threshold: 0.35 });
  document.querySelectorAll('.viz, .ai-lead, .ai-card, .case').forEach((el) => scanIo.observe(el));

  // Case cards lean a few degrees toward the pointer
  if (matchMedia('(hover: hover)').matches) {
    document.querySelectorAll('.case').forEach((card) => {
      card.addEventListener('pointermove', (e) => {
        const r = card.getBoundingClientRect();
        card.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 6}deg`);
        card.style.setProperty('--rx', `${(0.5 - (e.clientY - r.top) / r.height) * 6}deg`);
      });
      card.addEventListener('pointerleave', () => { card.style.removeProperty('--rx'); card.style.removeProperty('--ry'); });
    });
  }
}

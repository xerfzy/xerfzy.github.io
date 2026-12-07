/* Space background (December 2026): ascii.rest's starfield and black hole behind every
   page. Stars rush out from a vanishing point and streak past the edges of the window,
   and the black hole sits at that point with its lensed disk turning, so the view is
   of flying towards it.

   It is drawn on a canvas fixed behind the page, as glyphs in the page's --art colour
   on its --bg (site.css), so it follows the light and dark sets. It is decoration
   only: hidden from assistive technology, and not shown in print or with forced
   colours (site.css). With reduced motion it is drawn once and stays still.

   Cost: glyphs come from an atlas drawn once per size and colour set. Each frame the
   two pieces write a grid of glyph codes and only the cells that changed are drawn, at
   up to 24 frames a second, fewer (or none) if that is slow on this device. The black
   hole's light paths are traced once, when the browser is idle after the page has
   loaded. The picture follows the clock, so it is the same on every page.

   The two pieces are ported from ascii.rest (src/pieces/starfield.ts and
   src/pieces/black-hole.ts in https://github.com/bas3line/ascii), with their code and
   comments kept close to the originals (hence const and arrow functions here, unlike
   keys.js). Changes: plain JavaScript; the output is glyph codes in a shared grid
   instead of a string; the starfield fills the window, its vanishing point, focal
   length and star count are set from the window, it is slower, sparser and its
   streaks shorter (they cross text here), and it leaves the cells the black hole
   covers; the black hole's own faint stars are left out, and it is placed in the
   window rather than drawn alone.

   ascii.rest is under the MIT License:

   Copyright (c) 2026 bas3line (https://github.com/bas3line)

   Permission is hereby granted, free of charge, to any person obtaining a copy
   of this software and associated documentation files (the "Software"), to deal
   in the Software without restriction, including without limitation the rights
   to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
   copies of the Software, and to permit persons to whom the Software is
   furnished to do so, subject to the following conditions:

   The above copyright notice and this permission notice shall be included in all
   copies or substantial portions of the Software.

   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
   FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
   LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
   SOFTWARE. */
(function () {
  'use strict';
  const doc = document;
  const canvas = doc.createElement('canvas');
  const ctx = canvas.getContext && canvas.getContext('2d', { alpha: false });
  if (!ctx) return;
  canvas.className = 'space';
  canvas.setAttribute('aria-hidden', 'true');
  doc.body.insertBefore(canvas, doc.body.firstChild);

  // every glyph either piece draws; code 0 is an empty cell
  const GLYPHS = ' .:-=+*#%@|/\\';
  const CODE = {};
  for (let i = 0; i < GLYPHS.length; i++) CODE[GLYPHS[i]] = i;

  const HOLE = true;      // false: the starfield alone, with no black hole at its centre
  const SPEED = 0.6;      // the starfield's speed: calmer than the original's 1
  const DENSITY = 0.3;    // its stars per cell, as a share of the original's
  const SHUTTER = 0.09;   // its streaks: about half the original's 0.16, as they cross text
  const FPS = 24;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

  function mulberry32(a) {
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---- starfield (ascii.rest src/pieces/starfield.ts) ----------------------------
  // flying through stars at warp. Each star drifts out from the vanishing point as a
  // dot, then streaks as it rushes past the edge.
  function starfield({ stars = 60, speed = 1, shutter = 0.16 }, cols, rows, cx, cy, F, blocked) {
    const NEAR = 0.04, FAR = 1.3, SEEN = 1.05; // a star shows once nearer than SEEN
    const SHUTTER = shutter; // the streak is where the star was this much depth ago
    const LIFE = 4 / speed; // seconds from the far plane to the near one
    const rand = mulberry32(7);
    const phase = Array.from({ length: stars }, () => rand());
    const order = new Array(stars);
    let grid = null;

    // Where star i is on its k-th pass: a direction inside its own slice of
    // the circle, so the field stays even, and a distance off the axis that is
    // never too small, so the vanishing point stays clear.
    const place = (i, k) => {
      const r = mulberry32(i * 7919 + k * 104729 + 13);
      const a = ((i + r()) / stars) * Math.PI * 2;
      const d = 0.25 + 0.75 * Math.sqrt(r());
      return [Math.cos(a) * d, Math.sin(a) * d];
    };

    // Plots a cell unless a nearer star (or the black hole) already holds it.
    const put = (c, r, ch) => {
      if (c < 0 || c >= cols || r < 0 || r >= rows) return;
      const k = c + r * cols;
      if (grid[k] === 0 && !blocked[k]) grid[k] = ch;
    };

    return (t, into) => {
      grid = into;
      for (let i = 0; i < stars; i++) {
        const u = phase[i] + t / LIFE;
        const k = Math.floor(u);
        order[i] = [FAR - (FAR - NEAR) * (u - k), i, k];
      }
      order.sort((a, b) => a[0] - b[0]); // near stars first, so they keep their cells
      for (const [z, i, k] of order) {
        if (z > SEEN) continue;
        const [x, y] = place(i, k);
        const hx = cx + (x / z) * F, hy = cy + (y / z) * F * 0.5;
        const zt = z + SHUTTER;
        const c1 = Math.floor(hx), r1 = Math.floor(hy);
        const c0 = Math.floor(cx + (x / zt) * F), r0 = Math.floor(cy + (y / zt) * F * 0.5);
        put(c1, r1, z > 0.5 ? CODE['.'] : z > 0.25 ? CODE['+'] : CODE['*']);
        if (z > 0.5) continue; // far stars are single dots
        const n = Math.max(Math.abs(c1 - c0), Math.abs(r1 - r0));
        const fade = Math.min(2, Math.floor(n / 3));
        // Walk tail to head, one cell per step. Each cell's glyph is the step
        // it takes to the next one, and the oldest cells of the trail fade.
        for (let s = 0; s < n; s++) {
          const c = Math.round(c0 + ((c1 - c0) * s) / n), r = Math.round(r0 + ((r1 - r0) * s) / n);
          const dc = Math.round(c0 + ((c1 - c0) * (s + 1)) / n) - c;
          const dr = Math.round(r0 + ((r1 - r0) * (s + 1)) / n) - r;
          const g = dr === 0 ? '-' : dc === 0 ? '|' : dc * dr > 0 ? '\\' : '/';
          put(c, r, CODE[s < fade ? '.' : g]);
        }
      }
    };
  }

  // ---- black hole (ascii.rest src/pieces/black-hole.ts) --------------------------
  // a Schwarzschild black hole and its disk, seen almost edge on. Rays are traced
  // once through the bent space; then only the gas turns, faster near the hole, the
  // side coming toward us brighter.
  // (Here a generator: it yields every so often while tracing, so the trace runs in
  // short steps when the browser is idle, and returns the piece when done.)
  const HOLE_COLS = 64, HOLE_ROWS = 20;
  function* blackHole() {
    // The disk is light, not shade, so the ramp keeps its sense on paper too.
    const RAMP = ' .:-=+*#%@';
    const SX = 3, SY = 4; // rays per cell across and down
    const D = 30, IN = 3, OUT = 9; // camera distance, the disk's inner and outer edge, in Schwarzschild radii
    const TILT = 0.15; // the camera's height above the disk plane, in radians
    const SPAN = 0.34; // half the view's width, as a tangent
    const GAIN = 1.6, FLOOR = 0.03; // exposure, and the faintest light that shows
    const LOOP = 60; // seconds until the gas comes round to where it started
    const BANDS = 12; // rings of gas, each turning a whole number of times a loop
    const SPIN = 7; // turns a loop at the inner edge; Kepler sets the rest
    const BMAX = 12, NB = 1500, H = 0.02; // the table of paths: impact parameters and step

    // A ray stays in a plane through the hole, and its path there depends only on
    // its impact parameter b. In that plane u = 1/r obeys u'' = 1.5u^2 - u in the
    // angle a swept from the camera; each path is stepped with RK4 until it falls
    // in or leaves, and kept as u at every step.
    function* paths() {
      const f = (u) => 1.5 * u * u - u;
      const table = [];
      for (let n = 0; n < NB; n++) {
        if (n % 50 === 49) yield;
        const b = ((n + 0.5) / NB) * BMAX;
        let u = 1 / D, w = Math.sqrt(1 - (b / D) ** 2) / b;
        const us = [u];
        while (u < 1 && (u > 1 / (OUT + 1) || w > 0)) {
          const k1 = w, l1 = f(u);
          const k2 = w + (H / 2) * l1, l2 = f(u + (H / 2) * k1);
          const k3 = w + (H / 2) * l2, l3 = f(u + (H / 2) * k2);
          const k4 = w + H * l3, l4 = f(u + H * k3);
          u += (H / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
          w += (H / 6) * (l1 + 2 * l2 + 2 * l3 + l4);
          us.push(u);
        }
        table.push(Float32Array.from(us));
      }
      return table;
    }

    const cols = HOLE_COLS, rows = HOLE_ROWS;
    const cw = (2 * SPAN) / cols; // one cell's width as a tangent; it stands twice as tall
    const s = Math.sin(TILT), c = Math.cos(TILT);
    const table = yield* paths();

    // Each band's gas is a ring of noise: a few whole harmonics, so it closes.
    const rand = mulberry32(17);
    const TAB = 256;
    const band = [];
    for (let b = 0; b < BANDS; b++) {
      const r = IN + ((OUT - IN) * b) / (BANDS - 1);
      const turns = Math.max(1, Math.round(SPIN * (IN / r) ** 1.5));
      const waves = [2, 3, 5, 8, 13].map((k) => [k, rand() * 6.283, (0.5 + rand()) / Math.sqrt(k)]);
      const tab = new Float32Array(TAB);
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < TAB; i++) {
        for (const [k, p, a] of waves) tab[i] += a * Math.sin((k * 2 * Math.PI * i) / TAB + p);
        lo = Math.min(lo, tab[i]);
        hi = Math.max(hi, tab[i]);
      }
      for (let i = 0; i < TAB; i++) tab[i] = 0.45 + (0.55 * (tab[i] - lo)) / (hi - lo);
      band.push({ tab, turns });
    }

    // Each ray: its plane (e1 toward the camera, e2 along the ray), then the
    // angles where its height s cos a + e2y sin a is zero, a half turn apart.
    // A crossing inside the disk keeps what never changes: bands, angle, weight.
    const cells = Array.from({ length: cols * rows }, () => []);
    const empty = new Uint8Array(cols * rows).fill(1);
    for (let j = 0; j < rows * SY; j++) {
      yield;
      const y = (rows / 2 + 0.5 - (j + 0.5) / SY) * 2 * cw; // half a row high: the arc over the hole is the taller one
      for (let i = 0; i < cols * SX; i++) {
        const x = ((i + 0.5) / SX - cols / 2) * cw;
        const k = Math.floor(j / SY) * cols + Math.floor(i / SX);
        const n = Math.hypot(x, y, 1);
        const d = [x / n, (y * c - s) / n, (y * s + c) / n];
        const out = d[1] * s - d[2] * c;
        const side = Math.sqrt(1 - out * out);
        const e2 = [d[0] / side, (d[1] - out * s) / side, (d[2] + out * c) / side];
        const us = table[Math.min(NB - 1, Math.floor((D * side * NB) / BMAX))];
        if (us[us.length - 1] >= 1) empty[k] = 0;
        // Images that wind more than once round the hole are thinner than a
        // cell and only speckle the shadow, so they are left out.
        const end = Math.min((us.length - 1) * H, 5.6);
        let light = 1;
        for (let a = (Math.atan2(-s, e2[1]) + 2 * Math.PI) % Math.PI; a < end; a += Math.PI) {
          const p = a / H, q = Math.floor(p);
          const r = 1 / (us[q] + (us[q + 1] - us[q]) * (p - q));
          if (r <= IN || r >= OUT) continue;
          const phi = Math.atan2(Math.sin(a) * e2[2] - Math.cos(a) * c, Math.sin(a) * e2[0]);
          const edge = Math.min(1, (r - IN) / 0.7) * (1 - ((r - IN) / (OUT - IN)) ** 2);
          const doppler = 1 - 0.5 * Math.cos(phi);
          const pos = ((r - IN) / (OUT - IN)) * (BANDS - 1);
          const b0 = Math.min(BANDS - 2, Math.floor(pos));
          empty[k] = 0;
          cells[k].push(b0, pos - b0, phi, (light * edge * doppler * (IN / r) ** 1.5) / (SX * SY));
          light *= 0.45; // a crossing seen through the disk is dimmer
        }
      }
    }

    const at = (b, a) => {
      const i = Math.floor((a / (2 * Math.PI)) * TAB) % TAB;
      return band[b].tab[i < 0 ? i + TAB : i];
    };
    const codes = Array.from(RAMP, (ch) => CODE[ch]);

    // `sky` is 1 where the sky is clear: the starfield may draw there
    return {
      sky: empty,
      frame(t, grid, gcols, grows, x0, y0) {
        const turn = (2 * Math.PI * (t % LOOP)) / LOOP;
        for (let r = 0; r < rows; r++) {
          const gy = y0 + r;
          if (gy < 0 || gy >= grows) continue;
          for (let q = 0; q < cols; q++) {
            const gx = x0 + q;
            if (gx < 0 || gx >= gcols) continue;
            const h = cells[r * cols + q];
            if (!h.length) continue;
            let sum = 0;
            for (let i = 0; i < h.length; i += 4) {
              const b = h[i], fr = h[i + 1], phi = h[i + 2];
              const g0 = at(b, phi - band[b].turns * turn), g1 = at(b + 1, phi - band[b + 1].turns * turn);
              sum += h[i + 3] * (g0 + (g1 - g0) * fr);
            }
            const v = Math.min(1, Math.max(0, sum * GAIN - FLOOR) / (1 - FLOOR)) ** 0.75;
            const g = codes[Math.round(v * (RAMP.length - 1))];
            if (g) grid[gx + gy * gcols] = g;
          }
        }
      },
    };
  }

  // ---- the canvas -------------------------------------------------------------
  let dpr = 0, W = 0, H = 0, cw = 0, ch = 0, cols = 0, rows = 0, fade = 1;
  let bg = '#fff', ink = '#888', family = 'monospace', atlas = null;
  let grid = null, shown = null, blocked = null, stars = null, hole = null;
  let bx = 0, by = 0;

  function colours() {
    const s = window.getComputedStyle(doc.documentElement);
    bg = s.getPropertyValue('--bg').trim() || bg;
    ink = s.getPropertyValue('--art').trim() || ink;
  }

  // every glyph in the art colour on the page colour, so drawing a cell also clears it
  function buildAtlas() {
    atlas = doc.createElement('canvas');
    atlas.width = GLYPHS.length * cw;
    atlas.height = ch;
    const a = atlas.getContext('2d');
    a.fillStyle = bg;
    a.fillRect(0, 0, atlas.width, ch);
    a.font = Math.min(Math.round(cw / 0.6), Math.round(ch * 0.8)) + 'px ' + family;
    a.textAlign = 'center';
    a.textBaseline = 'middle';
    a.fillStyle = ink;
    a.globalAlpha = fade;
    for (let i = 1; i < GLYPHS.length; i++) a.fillText(GLYPHS[i], (i + 0.5) * cw, ch / 2);
  }

  // the cells the black hole covers, shadow included, are not the starfield's
  function mask() {
    blocked.fill(0);
    if (!hole) return;
    for (let r = 0; r < HOLE_ROWS; r++) {
      for (let q = 0; q < HOLE_COLS; q++) {
        const x = bx + q, y = by + r;
        if (!hole.sky[r * HOLE_COLS + q] && x >= 0 && x < cols && y >= 0 && y < rows) blocked[x + y * cols] = 1;
      }
    }
  }

  function repaint() {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    shown.fill(0);
    frame();
  }

  // Cells are twice as tall as wide, the shape both pieces are drawn for. The black
  // hole sits right of the text column on wide screens (its far tip may reach the
  // column's last few characters), and lower down and fainter on smaller ones, where
  // text passes over it.
  function setup() {
    const d = Math.min(window.devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (d === dpr && w === W && h === H) return; // e.g. a phone's address bar came or went
    dpr = d; W = w; H = h;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const wide = W >= 1024;
    const cell = wide ? 8 : W >= 640 ? 6.5 : 5; // CSS pixels across
    cw = Math.max(2, Math.round(cell * dpr));
    ch = 2 * cw;
    cols = Math.ceil(canvas.width / cw);
    rows = Math.ceil(canvas.height / ch);
    fade = wide ? 1 : 0.6;
    const cx = wide ? W * 0.97 - (HOLE_COLS / 2) * cell : W / 2, cy = H * (wide ? 0.5 : 0.68);
    const vx = Math.round((cx * dpr) / cw), vy = Math.round((cy * dpr) / ch);
    bx = vx - HOLE_COLS / 2;
    by = vy - HOLE_ROWS / 2;
    grid = new Uint8Array(cols * rows);
    shown = new Uint8Array(cols * rows);
    blocked = new Uint8Array(cols * rows);
    mask();
    const scale = Math.max(cols / 64, rows / 24); // the original is 64 by 24
    stars = starfield({ stars: Math.round(60 * DENSITY * (cols * rows) / (64 * 24)), speed: SPEED, shutter: SHUTTER }, cols, rows, vx, vy, 10 * scale, blocked);
    family = window.getComputedStyle(doc.body).fontFamily;
    colours();
    buildAtlas();
    repaint();
  }

  // the two pieces write glyph codes; only the cells that changed are drawn
  function frame() {
    const t = Date.now() / 1000;
    grid.fill(0);
    if (hole) hole.frame(t, grid, cols, rows, bx, by);
    stars(t, grid);
    for (let k = 0; k < grid.length; k++) {
      const g = grid[k];
      if (g === shown[k]) continue;
      const x = k % cols;
      ctx.drawImage(atlas, g * cw, 0, cw, ch, x * cw, ((k - x) / cols) * ch, cw, ch);
      shown[k] = g;
    }
  }

  // The animation: each frame is drawn in an animation frame but woken by a timer,
  // so the page is not woken at every refresh in between. If a frame takes more than
  // 4ms on average, fewer; below 6 a second it stops and stays still.
  let running = false, timer = 0, raf = 0, step = 1000 / FPS, cost = 0;
  function tick() {
    raf = 0;
    if (!running) return;
    const t0 = performance.now();
    frame();
    const took = performance.now() - t0;
    cost = cost * 0.8 + took * 0.2;
    if (cost > 4) {
      cost = 0;
      step *= 1.5;
      if (step > 1000 / 6) { running = false; return; }
    }
    timer = window.setTimeout(queue, Math.max(0, step - took));
  }
  function queue() { timer = 0; raf = window.requestAnimationFrame(tick); }
  function start() {
    if (running || reduce.matches || step > 1000 / 6) return;
    running = true;
    queue();
  }
  function stop() {
    running = false;
    window.clearTimeout(timer);
    window.cancelAnimationFrame(raf);
    timer = raf = 0;
  }

  setup();
  start();
  // The black hole's paths take a while to trace (60ms on a mid-range phone), so it is
  // traced in short steps while the browser is idle, never in one long task that would
  // hold up a tap. Without requestIdleCallback (Safari), each step gets 8ms after a
  // frame. data-hole marks it drawn (for the browser tests).
  const idle = window.requestIdleCallback || ((f) => window.setTimeout(() => {
    const end = performance.now() + 8;
    f({ timeRemaining: () => Math.max(0, end - performance.now()) });
  }, 16));
  if (HOLE) {
    const trace = blackHole();
    const work = (deadline) => {
      let step;
      do step = trace.next(); while (!step.done && deadline.timeRemaining() > 1);
      if (!step.done) { idle(work, { timeout: 500 }); return; }
      hole = step.value;
      mask();
      repaint();
      canvas.dataset.hole = 'drawn';
    };
    idle(work, { timeout: 500 });
  }
  reduce.addEventListener('change', () => { if (reduce.matches) stop(); else start(); });
  darkQuery.addEventListener('change', () => { colours(); buildAtlas(); repaint(); });
  let resizing = 0;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizing);
    resizing = window.setTimeout(setup, 120);
  });
})();

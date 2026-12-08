/* Space background (December 2026): ascii.rest's starfield flying out of a black hole,
   behind every page, in dim greys up to --art (site.css). Stars rush out from the
   black hole and streak past the edges of the window, so the view is of flying away
   from it. It is decoration only: hidden from assistive technology, and not shown in
   print or with forced colours (site.css). With reduced motion it is drawn once and
   stays still.

   It is kept off the page's way, because it runs behind every page:
   - It is drawn in a worker (this same file, run as one), on canvases handed to it
     (OffscreenCanvas), so drawing never holds up a key press, a click, a scroll or
     the homepage deck. Browsers without that draw it here instead.
   - Two canvases, both fixed behind the page: the stars, the size of the window, and
     over them the black hole, a canvas only as large as itself, clear where it is dark
     so the stars show up to its edge.
   - Glyphs come from atlases drawn once per size. Each frame draws only the cells that
     changed. The stars move at 15 frames a second, and the black hole's disk, which
     turns slowly, at half that, for as long as the page is shown. The picture follows
     the clock, so it is the same on every page and does not jump when another opens.
   - While the page itself moves (a scroll, a slide of the homepage deck), no frames
     are drawn, so the browser's time goes to the page; drawing carries on a moment
     after it is still, where the clock says.
   - It watches whether it gets the frames it asks for, and draws less where it does
     not (see "quality" below), down to a floor that still moves.
   (An earlier version drew the starfield on the page's own thread and lagged; one that
   drew the stars as text was dearer still, as browsers lay out and restyle text on the
   page's thread.)

   The starfield is ported from ascii.rest (src/pieces/starfield.ts in
   https://github.com/bas3line/ascii), with its code and comments kept close to the
   original (hence const and arrow functions in it). Changes: plain JavaScript; it
   writes glyph codes into a shared grid instead of returning a string; it fills the
   window, with its vanishing point at the black hole, and its focal length and star
   count are set from the window; it is slower, sparser and its streaks are shorter,
   as they cross text here; and it leaves the cells the black hole covers.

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
  // the starfield
  var GLYPHS = ' .+*-|/\\';  // every glyph it draws; code 0 is an empty cell
  var CODE = {};
  for (var q = 0; q < GLYPHS.length; q++) CODE[GLYPHS[q]] = q;
  var SPEED = 0.6;          // calmer than the original's 1
  var DENSITY = 0.3;        // stars per cell, as a share of the original's
  var SHUTTER = 0.09;       // streaks about half the original's 0.16, as they cross text
  // the black hole
  var RAMP = ' .:-=+*#%@';  // glyphs, faint to bright
  var GREYS = 12;           // grey steps in the atlas
  var FAINT = 0.3;          // the faintest grey, as a share of the way from --bg to --art
  var FONT = 9;             // glyph size in CSS pixels
  var R_IN = 1.7, R_OUT = 4, K = 0.17;   // disk edges (in shadow radii) and tilt
  var SPIN = 0.35;          // radians a second at the disk's inner edge
  var BANDS = 6;            // the disk turns in rings, faster inside (Kepler)
  // frames a second for the stars (the black hole's disk, half that). Measured in
  // headless browsers, where compositing is done in software: every frame repaints
  // nearly the whole window, as the stars are all over it, so the cost follows the
  // frame rate; 20 cost 20-25% of a core at rest, 15 costs 16-18% (docs/perf).
  var FPS = 15;
  // canvas pixels per CSS pixel for the stars, at most: the stars are drawn at this
  // resolution and the browser scales the canvas up to the screen's (see geometry)
  var STARS_RATIO = 1;
  var spin = [];
  for (var b = 0; b < BANDS; b++) spin.push(SPIN * Math.pow(1 + b * (R_OUT - R_IN) / BANDS / R_IN, -1.5));

  function clock() { return (Date.now() % 864e5) / 1000; }
  function smooth(a, b, x) { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); }
  // turbulence along a ring, 0 to 1; whole waves per turn, so it closes on itself
  function noise(p, s) {
    return 0.5 + 0.25 * Math.sin(3 * p + s * 2.1) + 0.15 * Math.sin(7 * p + s * 3.7 + 1.3) + 0.1 * Math.sin(13 * p - s * 1.9 + 2.9);
  }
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

  // ---- where things go --------------------------------------------------------
  // Worked out on the page, which knows the window, and sent to whatever draws. Sizes
  // in g are canvas pixels unless marked CSS. measure(px, text) is a text width.
  // The black hole sits right of the text column on wide screens, lower and dimmer on
  // small ones, where text passes over it; its canvas covers just its box of cells.
  // The stars' cells are twice as tall as wide, the shape the starfield is drawn for,
  // and larger on wide screens. The stars' canvas has its own resolution, g.sr canvas
  // pixels per CSS pixel: the screen's (dpr), up to STARS_RATIO. A full-window canvas
  // is the dearest part of the page to show, so it is drawn at a lower resolution
  // than a sharp screen's and scaled up; the stars are small and fast, so it shows
  // little. The black hole keeps the screen's.
  function geometry(W, H, dpr, family, measure) {
    var wide = W >= 1024;
    var g = { W: W, H: H, dpr: dpr, family: family, dim: wide ? 1 : 0.6, fade: wide ? 1 : 0.6 };
    g.cw = Math.max(1, Math.round(measure(FONT * dpr, 'M')));
    g.ch = Math.round(FONT * 1.3 * dpr);
    g.hx = W * (wide ? 0.81 : 0.66);   // the black hole's centre and size (CSS)
    g.hy = H * (wide ? 0.52 : 0.72);
    g.hs = Math.max(24, wide ? Math.min(W * 0.068, H * 0.125) : Math.min(W * 0.11, H * 0.075));
    var gcols = Math.ceil(W * dpr / g.cw), grows = Math.ceil(H * dpr / g.ch);
    g.box = {
      x0: Math.max(0, Math.floor((g.hx - (R_OUT + 0.2) * g.hs) * dpr / g.cw)), x1: Math.min(gcols, Math.ceil((g.hx + (R_OUT + 0.2) * g.hs) * dpr / g.cw)),
      y0: Math.max(0, Math.floor((g.hy - 2 * g.hs) * dpr / g.ch)), y1: Math.min(grows, Math.ceil((g.hy + 2 * g.hs) * dpr / g.ch)),
    };
    g.size = wide ? 13 : W >= 640 ? 11 : 9;   // the stars' font (CSS)
    g.sr = Math.min(dpr, STARS_RATIO);
    g.scw = Math.max(1, Math.round(measure(g.size * g.sr, '0')));
    g.sch = 2 * g.scw;
    return g;
  }

  // ---- drawing ----------------------------------------------------------------
  // On two canvases (or OffscreenCanvases), from g and the page's colours.
  function painter(sky, hole) {
    var sctx = sky.getContext('2d', { alpha: false }), hctx = hole.getContext('2d');
    var g, satlas, hatlas, cells, field, grid, shown, blocked, cols, rows, share = 1;

    function canvas(w, h) {
      if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
      var c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c;
    }
    // a grey f of the way from the page colour to --art
    function grey(colours, f) {
      return 'rgb(' + colours.bg.map(function (v, k) { return Math.round(v + (colours.art[k] - v) * f); }).join(',') + ')';
    }

    function layout(geo, colours) {
      g = geo;
      sky.width = Math.round(g.W * g.sr);
      sky.height = Math.round(g.H * g.sr);
      hole.width = (g.box.x1 - g.box.x0) * g.cw; // (which also clears it)
      hole.height = (g.box.y1 - g.box.y0) * g.ch;

      // the black hole's glyphs in every grey, on nothing
      hatlas = canvas(RAMP.length * g.cw, GREYS * g.ch);
      var a = hatlas.getContext('2d');
      a.font = FONT * g.dpr + 'px ' + g.family;
      a.textAlign = 'center';
      a.textBaseline = 'middle';
      for (var k = 0; k < GREYS; k++) {
        a.fillStyle = grey(colours, FAINT + (1 - FAINT) * k / (GREYS - 1));
        for (var i = 1; i < RAMP.length; i++) a.fillText(RAMP[i], (i + 0.5) * g.cw, (k + 0.5) * g.ch);
      }
      // the stars' glyphs on the page colour, so drawing a cell also clears it
      satlas = canvas(GLYPHS.length * g.scw, g.sch);
      a = satlas.getContext('2d');
      a.fillStyle = grey(colours, 0);
      a.fillRect(0, 0, satlas.width, satlas.height);
      a.font = g.size * g.sr + 'px ' + g.family;
      a.textAlign = 'center';
      a.textBaseline = 'middle';
      a.fillStyle = grey(colours, g.fade);
      for (i = 1; i < GLYPHS.length; i++) a.fillText(GLYPHS[i], (i + 0.5) * g.scw, g.sch / 2);

      placeHole();
      placeStars();
    }

    // the black hole's cells, in shadow radii (s) from its centre
    function placeHole() {
      var cx = g.hx, cy = g.hy, s = g.hs, dpr = g.dpr, cw = g.cw, ch = g.ch, box = g.box;
      var ringW = Math.max(0.05, 0.8 * ch / dpr / s); // never thinner than a line of glyphs
      cells = [];
      for (var y = box.y0; y < box.y1; y++) {
        for (var x = box.x0; x < box.x1; x++) {
          var u = ((x + 0.5) * cw / dpr - cx) / s, v = ((y + 0.5) * ch / dpr - cy) / s;
          var r = Math.hypot(u, v);
          var c = { x: x - box.x0, y: y - box.y0, ring: 0, halo: 0, hp: Math.atan2(v, u), disk: 0, dp: 0, band: 0, last: 0 };
          if (r >= 1) {
            // photon ring, and the far side of the disk bent over the top (and a little under)
            c.ring = Math.exp(-Math.pow((r - 1.03) / ringW, 2)) * (0.8 + 0.2 * (-u / r));
            c.halo = Math.exp(-(r - 1.05) / 0.22) * (v < 0 ? 0.3 + 0.7 * (-v / r) : 0.3 - 0.15 * (v / r));
          }
          // the disk, seen nearly edge on; its near half crosses in front of the shadow
          var X = u, Y = v / K, rho = Math.hypot(X, Y);
          if (rho > R_IN && rho < R_OUT && (r >= 1 || v > 0)) {
            c.disk = smooth(R_IN, R_IN + 0.35, rho) * (1 - smooth(R_OUT - 1.6, R_OUT, rho)) * Math.pow(R_IN / rho, 0.9) *
              (0.65 + 0.35 * (-X / rho)); // the side coming towards us is brighter
            c.dp = Math.atan2(Y, X);
            c.band = Math.min(BANDS - 1, Math.floor((rho - R_IN) / (R_OUT - R_IN) * BANDS));
          }
          if (c.ring > 0.02 || c.halo > 0.02 || c.disk > 0.02) cells.push(c);
        }
      }
    }

    // the starfield over the window; the cells the black hole covers (its shadow,
    // ring and disk) are not its
    function placeStars() {
      cols = Math.ceil(sky.width / g.scw);
      rows = Math.ceil(sky.height / g.sch);
      grid = new Uint8Array(cols * rows);
      shown = new Uint8Array(cols * rows);
      blocked = new Uint8Array(cols * rows);
      for (var r = 0; r < rows; r++) {
        for (var c = 0; c < cols; c++) {
          var u = ((c + 0.5) * g.scw / g.sr - g.hx) / g.hs, v = ((r + 0.5) * g.sch / g.sr - g.hy) / g.hs;
          if (Math.hypot(u, v) < 1.6 || Math.hypot(u, v / K) < R_OUT + 0.3) blocked[c + r * cols] = 1;
        }
      }
      var scale = Math.max(cols / 64, rows / 24); // the original is 64 by 24
      field = starfield({ stars: Math.round(60 * DENSITY * share * (cols * rows) / (64 * 24)), speed: SPEED, shutter: SHUTTER },
        cols, rows, g.hx * g.sr / g.scw, g.hy * g.sr / g.sch, 10 * scale, blocked);
      sctx.drawImage(satlas, 0, 0, g.scw, g.sch, 0, 0, sky.width, sky.height); // the page colour
    }

    function drawStars(t) {
      grid.fill(0);
      field(t, grid);
      for (var k = 0; k < grid.length; k++) {
        var code = grid[k];
        if (code === shown[k]) continue;
        var x = k % cols;
        sctx.drawImage(satlas, code * g.scw, 0, g.scw, g.sch, x * g.scw, (k - x) / cols * g.sch, g.scw, g.sch);
        shown[k] = code;
      }
    }

    // only the cells whose glyph or grey changed are drawn; the disk turns slowly, so
    // that is a small share of them
    function drawHole(t) {
      var halo = SPIN * 0.8 * t, cw = g.cw, ch = g.ch;
      for (var n = 0; n < cells.length; n++) {
        var c = cells[n];
        var v = c.ring;
        if (c.halo) v += c.halo * (0.45 + 0.55 * noise(c.hp - halo, 9));
        if (c.disk) v += c.disk * (0.35 + 0.65 * noise(c.dp - spin[c.band] * t, c.band));
        var i = 0, k = 0;
        if (v >= 0.07) {
          v = Math.min(1, v);
          i = Math.min(RAMP.length - 1, Math.round(v * (RAMP.length - 1)));
          k = Math.round(v * g.dim * (GREYS - 1));
        }
        var code = i * GREYS + k;
        if (code === c.last) continue;
        hctx.clearRect(c.x * cw, c.y * ch, cw, ch);
        if (i) hctx.drawImage(hatlas, i * cw, k * ch, cw, ch, c.x * cw, c.y * ch, cw, ch);
        c.last = code;
      }
    }

    return {
      layout: layout,
      draw: function (t, all) {
        if (!g) return;
        drawStars(t);
        if (all) drawHole(t);
      },
      // the share of the stars drawn (see quality)
      stars: function (s) {
        if (s === share) return;
        share = s;
        if (g) placeStars();
      },
    };
  }

  // The animation: each frame is drawn in an animation frame but woken by a timer, so
  // nothing is woken at every refresh in between. It runs at its frame rate (FPS unless
  // the quality below says less) for as long as the page is shown, on a fixed beat: when
  // a frame is late, the next comes sooner, and when frames fall a whole frame behind (a
  // busy device, a sleeping laptop), the beat restarts from now. It never stops by
  // itself. (An earlier version timed its frames, drew fewer when they took more than
  // 4ms and stopped below 6 a second; browsers that round their clocks against
  // fingerprinting, such as LibreWolf, made frames look slow, so the stars stopped
  // there within seconds.)
  // It counts the frames it draws against those due, over windows of WINDOW ms or
  // more, and hands report() the share drawn in each. No single frame's timing is read,
  // and a window is long enough for coarse clocks (16.7 or 100 ms) to matter little.
  // A hold or a change of frame rate starts a new window.
  var WINDOW = 2500;
  function animation(draw, raf, caf, report) {
    var running = false, timer = 0, id = 0, step = 1000 / FPS, n = 0, beat = 0, until = 0;
    var w0 = 0, drawn = 0; // the window: when it started, and the frames drawn since
    function tick() {
      id = 0;
      if (!running) return;
      draw(clock(), n++ % 2 === 0);
      var now = Date.now();
      if (!w0) {
        w0 = now;
        drawn = 0;
      } else if (++drawn, now - w0 >= WINDOW) {
        report(drawn * step / (now - w0));
        w0 = now;
        drawn = 0;
      }
      beat += step;
      if (beat < now) beat = now + step;
      timer = setTimeout(queue, Math.max(0, beat - now));
    }
    function queue() {
      timer = 0;
      var wait = until - Date.now();
      if (wait > 0) { timer = setTimeout(queue, wait); return; } // held (below)
      id = raf(tick);
    }
    return {
      start: function () {
        if (running) return;
        running = true;
        beat = Date.now();
        w0 = 0;
        queue();
      },
      stop: function () {
        running = false;
        clearTimeout(timer);
        if (id) caf(id);
        timer = id = 0;
      },
      // no frames until ms from now; a hold lapses by itself, so the stars can never
      // be left stopped, and the next frame is drawn where the clock says
      hold: function (ms) { until = Math.max(until, Date.now() + ms); w0 = 0; },
      fps: function (f) { if (1000 / f !== step) { step = 1000 / f; w0 = 0; } },
    };
  }

  // ---- in the worker ----------------------------------------------------------
  if (typeof document === 'undefined') {
    var p = null, run = null;
    var raf = self.requestAnimationFrame ? self.requestAnimationFrame.bind(self) : function (f) { return setTimeout(f, 0); };
    var caf = self.cancelAnimationFrame ? self.cancelAnimationFrame.bind(self) : clearTimeout;
    self.onmessage = function (e) {
      var m = e.data;
      if (m.canvases) {
        p = painter(m.canvases[0], m.canvases[1]);
        run = animation(p.draw, raf, caf, function (share) { self.postMessage({ share: share }); });
      }
      if (m.quality) { p.stars(m.quality.stars); run.fps(m.quality.fps); }
      if (m.geometry) {
        p.layout(m.geometry, m.colours);
        p.draw(clock(), true);
      }
      if (m.run === true) run.start();
      if (m.run === false) run.stop();
      if (m.hold) run.hold(m.hold);
    };
    return;
  }

  // ---- on the page ------------------------------------------------------------
  var doc = document;
  var src = doc.currentScript && doc.currentScript.src;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var scratch = doc.createElement('canvas').getContext('2d');
  if (!scratch) return;
  var sky, hole, worker = null, here = null, g = null;

  function layer(name) {
    var c = doc.createElement('canvas');
    c.className = name;
    c.setAttribute('aria-hidden', 'true');
    return c;
  }
  function mount() {
    if (sky) { sky.remove(); hole.remove(); }
    sky = layer('space');
    hole = layer('space hole');
    doc.body.insertBefore(hole, doc.body.firstChild);
    doc.body.insertBefore(sky, doc.body.firstChild); // the hole is drawn over the stars
  }
  // a colour of the page as [r, g, b]; the canvas turns any CSS colour into #rrggbb
  function colour(name) {
    scratch.fillStyle = '#000';
    scratch.fillStyle = window.getComputedStyle(doc.documentElement).getPropertyValue(name).trim() || '#000';
    var h = scratch.fillStyle;
    return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); });
  }
  // Motion is on or off as keys.js says (data-motion on <html>: the footer switch, or
  // reduced motion until it is used); without keys.js, as the system asks.
  function calm() {
    var m = doc.documentElement.getAttribute('data-motion');
    return m ? m === 'off' : reduce.matches;
  }
  function moving() { return !calm() && doc.visibilityState !== 'hidden'; }

  // ---- quality ------------------------------------------------------------------
  // The drawing reports, about every WINDOW ms of drawing, the share of its frames it
  // got drawn. Where frames go missing, the device or the browser cannot keep up, so
  // it draws less, one level at a time, and never below a floor that still moves:
  //   0  as designed (FPS)
  //   1  the black hole at one canvas pixel per CSS pixel, like the stars (on sharper
  //      screens; measured, the one resolution that costs less when it is lowered)
  //   2  12 frames a second
  //   3  10 frames a second
  //   4  8 frames a second, with 60% of the stars (the floor; fewer stars alone saved
  //      little, as the cost follows the frames)
  // A window is short if under 85% of its frames were drawn (a busy or slowed device
  // drew 75-89%; a device that keeps up draws 96-100%, coarse clocks included). Two
  // short windows in a row go down a level; twelve full ones in a row (half a minute)
  // go back up one, and a level found too slow again within a minute of going up is
  // retried twice as late each time. The level is kept for the session, so each page
  // starts where the last left off. localStorage 'space-level' sets a level and keeps
  // it there, for measurements and tests.
  var LEVELS = [
    { sharp: true, fps: FPS, stars: 1 },
    { sharp: false, fps: FPS, stars: 1 },
    { sharp: false, fps: 12, stars: 1 },
    { sharp: false, fps: 10, stars: 1 },
    { sharp: false, fps: 8, stars: 0.6 },
  ];
  function stored(store, key) { try { return window[store].getItem(key); } catch (e) { return null; } }
  var fixed = stored('localStorage', 'space-level');
  var level = Math.max(0, Math.min(LEVELS.length - 1, parseInt(fixed !== null ? fixed : stored('sessionStorage', 'space-level'), 10) || 0));
  var short = 0, full = 0, upAfter = 12, wentUp = 0;
  var screenRatio = function () { return Math.min(window.devicePixelRatio || 1, 2); };
  function measured(share) {
    if (fixed !== null) return;
    if (share < 0.85) { full = 0; if (++short >= 2) setLevel(level + 1); }
    else { short = 0; if (++full >= upAfter) setLevel(level - 1); }
  }
  function setLevel(n) {
    var down = n > level;
    if (n === 1 && screenRatio() <= 1) n = down ? 2 : 0; // level 1 would draw what 0 does
    n = Math.max(0, Math.min(LEVELS.length - 1, n));
    short = full = 0;
    if (n === level) return;
    if (down && Date.now() - wentUp < 6e4) upAfter = Math.min(upAfter * 2, 192);
    if (!down) wentUp = Date.now();
    var resize = LEVELS[n].sharp !== LEVELS[level].sharp;
    level = n;
    try { window.sessionStorage.setItem('space-level', String(n)); } catch (e) { /* not kept */ }
    if (resize) { g = null; setup(); }
    else if (worker) worker.postMessage({ quality: LEVELS[n] });
    else quality(here, LEVELS[n]);
  }
  function quality(drawer, q) { drawer.painter.stars(q.stars); drawer.run.fps(q.fps); }

  function setup() {
    var d = Math.min(screenRatio(), LEVELS[level].sharp ? 2 : 1), w = sky.clientWidth, h = sky.clientHeight;
    if (!w || !h) return;
    if (g && d === g.dpr && w === g.W && h === g.H) return; // e.g. a phone's address bar came or went
    var family = window.getComputedStyle(doc.body).fontFamily;
    g = geometry(w, h, d, family, function (px, text) {
      scratch.font = px + 'px ' + family;
      return scratch.measureText(text).width;
    });
    var colours = { bg: colour('--bg'), art: colour('--art') };
    hole.style.left = g.box.x0 * g.cw / d + 'px';
    hole.style.top = g.box.y0 * g.ch / d + 'px';
    hole.style.width = (g.box.x1 - g.box.x0) * g.cw / d + 'px';
    hole.style.height = (g.box.y1 - g.box.y0) * g.ch / d + 'px';
    if (worker) {
      worker.postMessage({ quality: LEVELS[level], geometry: g, colours: colours, run: moving() });
    } else {
      quality(here, LEVELS[level]);
      here.painter.layout(g, colours);
      here.painter.draw(clock(), true);
      if (moving()) here.run.start();
    }
  }
  function run() {
    var on = moving();
    if (worker) worker.postMessage({ run: on });
    else if (on) here.run.start();
    else here.run.stop();
  }
  // Here, where there is no worker to draw in, or it fails to start.
  function drawHere() {
    if (worker) { worker.terminate(); worker = null; }
    mount();
    var p = painter(sky, hole);
    here = { painter: p, run: animation(p.draw, window.requestAnimationFrame.bind(window), window.cancelAnimationFrame.bind(window), measured) };
    g = null;
    setup();
  }

  mount();
  if (src && window.Worker && sky.transferControlToOffscreen) {
    try {
      worker = new Worker(src);
      worker.addEventListener('error', drawHere);
      worker.addEventListener('message', function (e) { measured(e.data.share); });
      var off = [sky.transferControlToOffscreen(), hole.transferControlToOffscreen()];
      worker.postMessage({ canvases: off }, off);
      setup();
    } catch (e) {
      drawHere();
    }
  } else {
    drawHere();
  }
  reduce.addEventListener('change', run);
  doc.addEventListener('motionchange', run);
  doc.addEventListener('visibilitychange', run);
  // Hold the frames while the page moves: a scroll of the window or of anything in it
  // (scroll events reach the document's capture listeners from any scroller), and the
  // homepage deck's slides (keys.js sends deckmove). Each hold lasts HOLD ms from its
  // message, and messages go at most every 100 ms, so drawing resumes 200 to 300 ms
  // after the last of them.
  var HOLD = 300, heldTo = 0;
  function hold() {
    var now = Date.now();
    if (now + HOLD - heldTo < 100) return;
    heldTo = now + HOLD;
    if (worker) worker.postMessage({ hold: HOLD });
    else if (here) here.run.hold(HOLD);
  }
  doc.addEventListener('scroll', hold, { capture: true, passive: true });
  doc.addEventListener('deckmove', hold);
  var resizing = 0;
  window.addEventListener('resize', function () {
    window.clearTimeout(resizing);
    resizing = window.setTimeout(setup, 120);
  });
})();

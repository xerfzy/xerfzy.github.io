/* Space background (December 2026): dim ASCII stars and a black hole, drawn on a
   canvas fixed behind the page. It is decoration only: hidden from assistive
   technology, and not shown in print or with forced colours (site.css). With reduced
   motion it is drawn once and stays still.

   It is kept cheap. Glyphs come from a small atlas drawn once. The stars and the black
   hole's geometry are worked out once per window size. Each frame redraws only the
   glyphs that changed, at up to 20 frames a second, and fewer (or none) if drawing is
   slow on this device. The picture follows
   the clock, so it is the same on every page and does not jump when another opens. */
(function () {
  'use strict';
  var doc = document;
  var canvas = doc.createElement('canvas');
  var ctx = canvas.getContext && canvas.getContext('2d', { alpha: false });
  if (!ctx) return;
  canvas.className = 'space';
  canvas.setAttribute('aria-hidden', 'true');
  doc.body.insertBefore(canvas, doc.body.firstChild);

  var RAMP = ' .:-=+*#%@';  // glyphs, faint to bright
  var GREYS = 12;           // grey steps in the atlas
  var LO = 0x24, HI = 0x6c; // darkest and brightest grey; white text on #6c6c6c is 5:1
  var FONT = 9;             // glyph size in CSS pixels
  var R_IN = 1.7, R_OUT = 4, K = 0.17;   // disk edges (in shadow radii) and tilt
  var SPIN = 0.35;          // radians a second at the disk's inner edge
  var BANDS = 6;            // the disk turns in rings, faster inside (Kepler)
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  var dpr = 0, W = 0, H = 0, cw, ch, atlas, dim;
  var box, cells, stars, spin = [];
  for (var b = 0; b < BANDS; b++) spin.push(SPIN * Math.pow(1 + b * (R_OUT - R_IN) / BANDS / R_IN, -1.5));

  function clock() { return (Date.now() % 864e5) / 1000; }
  function smooth(a, b, x) { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); }
  function hash(x, y, s) {
    var h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2246822519) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  // turbulence along a ring, 0 to 1; whole waves per turn, so it closes on itself
  function noise(p, s) {
    return 0.5 + 0.25 * Math.sin(3 * p + s * 2.1) + 0.15 * Math.sin(7 * p + s * 3.7 + 1.3) + 0.1 * Math.sin(13 * p - s * 1.9 + 2.9);
  }

  // every glyph in every grey, on black, so drawing a cell also clears it
  function buildAtlas(family) {
    atlas = doc.createElement('canvas');
    atlas.width = RAMP.length * cw;
    atlas.height = GREYS * ch;
    var a = atlas.getContext('2d');
    a.fillStyle = '#000';
    a.fillRect(0, 0, atlas.width, atlas.height);
    a.font = FONT * dpr + 'px ' + family;
    a.textAlign = 'center';
    a.textBaseline = 'middle';
    for (var g = 0; g < GREYS; g++) {
      var v = Math.round(LO + (HI - LO) * g / (GREYS - 1));
      a.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
      for (var i = 1; i < RAMP.length; i++) a.fillText(RAMP[i], (i + 0.5) * cw, (g + 0.5) * ch);
    }
  }
  function glyph(i, g, x, y) { ctx.drawImage(atlas, i * cw, g * ch, cw, ch, x * cw, y * ch, cw, ch); }

  // The black hole sits right of the text column on wide screens, lower and dimmer
  // on small ones, where text passes over it. Lengths are in shadow radii (s).
  function placeHole() {
    var wide = W >= 1024;
    var cx = W * (wide ? 0.81 : 0.66), cy = H * (wide ? 0.52 : 0.72);
    var s = Math.max(24, wide ? Math.min(W * 0.068, H * 0.125) : Math.min(W * 0.11, H * 0.075));
    dim = wide ? 1 : 0.6;
    var cols = Math.ceil(canvas.width / cw), rows = Math.ceil(canvas.height / ch);
    box = {
      x0: Math.max(0, Math.floor((cx - (R_OUT + 0.2) * s) * dpr / cw)), x1: Math.min(cols, Math.ceil((cx + (R_OUT + 0.2) * s) * dpr / cw)),
      y0: Math.max(0, Math.floor((cy - 2 * s) * dpr / ch)), y1: Math.min(rows, Math.ceil((cy + 2 * s) * dpr / ch)),
    };
    var ringW = Math.max(0.05, 0.8 * ch / dpr / s); // never thinner than a line of glyphs
    cells = [];
    for (var y = box.y0; y < box.y1; y++) {
      for (var x = box.x0; x < box.x1; x++) {
        var u = ((x + 0.5) * cw / dpr - cx) / s, v = ((y + 0.5) * ch / dpr - cy) / s;
        var r = Math.hypot(u, v);
        var c = { x: x, y: y, ring: 0, halo: 0, hp: Math.atan2(v, u), disk: 0, dp: 0, band: 0, last: -1 };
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

  // stars: a hash of the cell decides, so they keep their places as the window changes
  function placeStars() {
    stars = [];
    var cols = Math.ceil(canvas.width / cw), rows = Math.ceil(canvas.height / ch);
    var density = 0.006 * (cw * ch) / (dpr * dpr) / 78; // about one per 13 000 square pixels
    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < cols; x++) {
        if (hash(x, y, 1) >= density) continue;
        if (x >= box.x0 - 2 && x < box.x1 + 2 && y >= box.y0 - 1 && y < box.y1 + 1) continue;
        var k = hash(x, y, 2);
        stars.push({
          x: x, y: y, i: k < 0.8 ? 1 : k < 0.95 ? 5 : 6, // . + *
          base: 0.3 + 0.45 * hash(x, y, 3),
          amp: hash(x, y, 4) < 0.45 ? 0.3 : 0,
          speed: 0.4 + 1.2 * hash(x, y, 5),
          phase: 6.283 * hash(x, y, 6),
          g: -1,
        });
      }
    }
  }

  function drawStars(t) {
    for (var n = 0; n < stars.length; n++) {
      var st = stars[n];
      var level = st.base + st.amp * Math.sin(t * st.speed + st.phase);
      var g = Math.max(0, Math.min(GREYS - 1, Math.round(level * (GREYS - 1))));
      if (g !== st.g) { glyph(st.i, g, st.x, st.y); st.g = g; }
    }
  }

  // only the cells whose glyph or grey changed are drawn; the disk turns slowly, so
  // that is a small share of them (an empty glyph is a black cell, which clears)
  function drawHole(t) {
    var halo = SPIN * 0.8 * t;
    for (var n = 0; n < cells.length; n++) {
      var c = cells[n];
      var v = c.ring;
      if (c.halo) v += c.halo * (0.45 + 0.55 * noise(c.hp - halo, 9));
      if (c.disk) v += c.disk * (0.35 + 0.65 * noise(c.dp - spin[c.band] * t, c.band));
      var i = 0, g = 0;
      if (v >= 0.07) {
        v = Math.min(1, v);
        i = Math.min(RAMP.length - 1, Math.round(v * (RAMP.length - 1)));
        g = Math.round(v * dim * (GREYS - 1));
      }
      var code = i * GREYS + g;
      if (code !== c.last) { glyph(i, g, c.x, c.y); c.last = code; }
    }
  }

  function setup() {
    var d = Math.min(window.devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (d === dpr && w === W && h === H) return; // e.g. a phone's address bar came or went
    dpr = d; W = w; H = h;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    var family = window.getComputedStyle(doc.body).fontFamily;
    ctx.font = FONT * dpr + 'px ' + family;
    cw = Math.max(1, Math.round(ctx.measureText('M').width));
    ch = Math.round(FONT * 1.3 * dpr);
    buildAtlas(family);
    placeHole();
    placeStars();
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    frame();
  }
  function frame() { var t = clock(); drawStars(t); drawHole(t); }

  // The animation: 20 frames a second, each drawn in an animation frame but woken by a
  // timer, so the page is not woken at every refresh in between. If a frame takes
  // more than 3ms on average, fewer; below 6 a second it stops and stays still.
  var running = false, timer = 0, raf = 0, step = 1000 / 20, cost = 0;
  function tick() {
    raf = 0;
    if (!running) return;
    var t0 = performance.now();
    frame();
    var took = performance.now() - t0;
    cost = cost * 0.8 + took * 0.2;
    if (cost > 3) {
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
  reduce.addEventListener('change', function () { if (reduce.matches) stop(); else start(); });
  var resizing = 0;
  window.addEventListener('resize', function () {
    window.clearTimeout(resizing);
    resizing = window.setTimeout(setup, 120);
  });
})();

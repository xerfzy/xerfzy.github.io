/* Space background (December 2026): dim ASCII stars and a black hole behind every
   page, in the page's colours: glyphs from just above --bg up to --art (site.css). It
   is decoration only: hidden from assistive technology, and not shown in print or
   with forced colours (site.css). With reduced motion it is drawn once and stays still.

   It is kept cheap, because a browser repaints a whole canvas whenever any part of it
   changes, and a canvas the size of a large screen is millions of pixels (repainting
   one 20 times a second made every page lag on large screens). So there are two
   canvases:
   - the sky, the size of the window, with the stars; drawn once per window size and
     then never changed, so it costs nothing while the page is open;
   - the black hole, a canvas only as large as the black hole, laid over the sky. Its
     disk turns, and each frame redraws only the glyphs that changed, at up to 15
     frames a second, and fewer (or none) if drawing is slow on this device.
   Glyphs come from a small atlas drawn once. The picture follows the clock, so it is
   the same on every page and does not jump when another opens. */
(function () {
  'use strict';
  var doc = document;
  function layer(name) {
    var c = doc.createElement('canvas');
    c.className = name;
    c.setAttribute('aria-hidden', 'true');
    return c;
  }
  var sky = layer('space'), hole = layer('space hole');
  var sctx = sky.getContext && sky.getContext('2d', { alpha: false });
  var hctx = hole.getContext && hole.getContext('2d', { alpha: false });
  if (!sctx || !hctx) return;
  doc.body.insertBefore(hole, doc.body.firstChild);
  doc.body.insertBefore(sky, doc.body.firstChild); // the hole is drawn over the sky

  var RAMP = ' .:-=+*#%@';  // glyphs, faint to bright
  var GREYS = 12;           // grey steps in the atlas
  var FAINT = 0.3;          // the faintest grey, as a share of the way from --bg to --art
  var FONT = 9;             // glyph size in CSS pixels
  var FPS = 15;
  var R_IN = 1.7, R_OUT = 4, K = 0.17;   // disk edges (in shadow radii) and tilt
  var SPIN = 0.35;          // radians a second at the disk's inner edge
  var BANDS = 6;            // the disk turns in rings, faster inside (Kepler)
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  var dpr = 0, W = 0, H = 0, cw, ch, atlas, dim;
  var box, cells, spin = [];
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
  // a colour of the page as [r, g, b]; the canvas turns any CSS colour into #rrggbb
  function colour(name) {
    sctx.fillStyle = '#000';
    sctx.fillStyle = window.getComputedStyle(doc.documentElement).getPropertyValue(name).trim() || '#000';
    var h = sctx.fillStyle;
    return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); });
  }

  // every glyph in every grey, on the page colour, so drawing a cell also clears it
  function buildAtlas(family) {
    var bg = colour('--bg'), art = colour('--art');
    atlas = doc.createElement('canvas');
    atlas.width = RAMP.length * cw;
    atlas.height = GREYS * ch;
    var a = atlas.getContext('2d');
    a.fillStyle = 'rgb(' + bg.join(',') + ')';
    a.fillRect(0, 0, atlas.width, atlas.height);
    a.font = FONT * dpr + 'px ' + family;
    a.textAlign = 'center';
    a.textBaseline = 'middle';
    for (var g = 0; g < GREYS; g++) {
      var f = FAINT + (1 - FAINT) * g / (GREYS - 1);
      a.fillStyle = 'rgb(' + bg.map(function (v, k) { return Math.round(v + (art[k] - v) * f); }).join(',') + ')';
      for (var i = 1; i < RAMP.length; i++) a.fillText(RAMP[i], (i + 0.5) * cw, (g + 0.5) * ch);
    }
  }
  function glyph(ctx, i, g, x, y) { ctx.drawImage(atlas, i * cw, g * ch, cw, ch, x * cw, y * ch, cw, ch); }

  // The black hole sits right of the text column on wide screens, lower and dimmer
  // on small ones, where text passes over it. Lengths are in shadow radii (s). Its
  // canvas covers just its box of glyph cells, on the sky's grid.
  function placeHole() {
    var wide = W >= 1024;
    var cx = W * (wide ? 0.81 : 0.66), cy = H * (wide ? 0.52 : 0.72);
    var s = Math.max(24, wide ? Math.min(W * 0.068, H * 0.125) : Math.min(W * 0.11, H * 0.075));
    dim = wide ? 1 : 0.6;
    var cols = Math.ceil(sky.width / cw), rows = Math.ceil(sky.height / ch);
    box = {
      x0: Math.max(0, Math.floor((cx - (R_OUT + 0.2) * s) * dpr / cw)), x1: Math.min(cols, Math.ceil((cx + (R_OUT + 0.2) * s) * dpr / cw)),
      y0: Math.max(0, Math.floor((cy - 2 * s) * dpr / ch)), y1: Math.min(rows, Math.ceil((cy + 2 * s) * dpr / ch)),
    };
    hole.width = (box.x1 - box.x0) * cw;
    hole.height = (box.y1 - box.y0) * ch;
    hole.style.left = box.x0 * cw / dpr + 'px';
    hole.style.top = box.y0 * ch / dpr + 'px';
    hole.style.width = hole.width / dpr + 'px';
    hole.style.height = hole.height / dpr + 'px';
    hctx.drawImage(atlas, 0, 0, cw, ch, 0, 0, hole.width, hole.height); // the page colour
    var ringW = Math.max(0.05, 0.8 * ch / dpr / s); // never thinner than a line of glyphs
    cells = [];
    for (var y = box.y0; y < box.y1; y++) {
      for (var x = box.x0; x < box.x1; x++) {
        var u = ((x + 0.5) * cw / dpr - cx) / s, v = ((y + 0.5) * ch / dpr - cy) / s;
        var r = Math.hypot(u, v);
        var c = { x: x - box.x0, y: y - box.y0, ring: 0, halo: 0, hp: Math.atan2(v, u), disk: 0, dp: 0, band: 0, last: -1 };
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
  function drawSky() {
    sctx.drawImage(atlas, 0, 0, cw, ch, 0, 0, sky.width, sky.height); // the page colour
    var cols = Math.ceil(sky.width / cw), rows = Math.ceil(sky.height / ch);
    var density = 0.006 * (cw * ch) / (dpr * dpr) / 78; // about one per 13 000 square pixels
    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < cols; x++) {
        if (hash(x, y, 1) >= density) continue;
        if (x >= box.x0 - 2 && x < box.x1 + 2 && y >= box.y0 - 1 && y < box.y1 + 1) continue;
        var k = hash(x, y, 2);
        var g = Math.round((0.3 + 0.45 * hash(x, y, 3)) * (GREYS - 1));
        glyph(sctx, k < 0.8 ? 1 : k < 0.95 ? 5 : 6, g, x, y); // . + *
      }
    }
  }

  // only the cells whose glyph or grey changed are drawn; the disk turns slowly, so
  // that is a small share of them (an empty glyph is a cell of page colour, which clears)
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
      if (code !== c.last) { glyph(hctx, i, g, c.x, c.y); c.last = code; }
    }
  }

  function setup() {
    var d = Math.min(window.devicePixelRatio || 1, 2), w = sky.clientWidth, h = sky.clientHeight;
    if (!w || !h) return;
    if (d === dpr && w === W && h === H) return; // e.g. a phone's address bar came or went
    dpr = d; W = w; H = h;
    sky.width = Math.round(W * dpr);
    sky.height = Math.round(H * dpr);
    var family = window.getComputedStyle(doc.body).fontFamily;
    sctx.font = FONT * dpr + 'px ' + family;
    cw = Math.max(1, Math.round(sctx.measureText('M').width));
    ch = Math.round(FONT * 1.3 * dpr);
    buildAtlas(family);
    placeHole();
    drawSky();
    drawHole(clock());
  }

  // The animation: 15 frames a second, each drawn in an animation frame but woken by a
  // timer, so the page is not woken at every refresh in between. If a frame takes
  // more than 3ms on average, fewer; below 6 a second it stops and stays still.
  var running = false, timer = 0, raf = 0, step = 1000 / FPS, cost = 0;
  function tick() {
    raf = 0;
    if (!running) return;
    var t0 = performance.now();
    drawHole(clock());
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

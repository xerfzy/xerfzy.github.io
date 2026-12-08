// Keyboard movement and the key-hint bar, in the spirit of the niri window manager:
// the homepage rows are workspaces stacked vertically, the cards in a row are columns
// on a strip, and each row remembers which card was focused.
//
//   homepage     ↑↓ / k j : rows    ←→ / h l : cards    Enter : open    / : search
//   card pages   ↑↓←→ / hjkl : move between boxes    Esc : up a level
//   text pages   j k : scroll    g G : top / end    Esc : up a level
//   every page   m : motion on or off (also a button in the footer)
//
// On wide screens with a mouse and keyboard the homepage is a deck (the .deck class;
// the layout is in site.css). The selected card sits large at the centre of the window,
// every other row shows its remembered card in the same column, and moving slides the
// rows so the next card passes through the centre. The deck opens on About, in the
// middle of the middle row. A click on a card away from the centre brings it there; a
// click on the centred card opens it. Elsewhere the strips scroll sideways instead.
//
// Every page works without this file: links, Tab order and native scrolling are
// unchanged, and nothing is focused on load. The script never handles a key typed
// into a form field or pressed with Ctrl, Alt or Meta.
(function () {
  'use strict';
  var doc = document;
  var root = doc.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var arr = function (list) { return Array.prototype.slice.call(list); };

  // ---- motion on or off ----------------------------------------------------------
  // One switch for everything that moves: the space background (space.js), the deck's
  // slides and smooth scrolling. It starts off where the system asks for reduced
  // motion and on elsewhere; a choice made with it (the footer button, or m) wins over
  // either, is kept in localStorage for every page and reaches other open tabs through
  // the storage event. Where storage is refused the choice lasts for the page. The
  // state is data-motion="on" or "off" on <html>, set here before anything is drawn
  // (this script runs before space.js); site.css and space.js read it, and a change
  // fires motionchange on the document. Without this script nothing moves but what CSS
  // animates, and reduced motion turns that off.
  var MOTION = 'motion', choice = stored(), toggle = null, state = null;
  function stored() { try { return window.localStorage.getItem(MOTION); } catch (e) { return null; } }
  function moves() { return choice === 'on' || choice === 'off' ? choice === 'on' : !reduce.matches; }
  function showMotion() {
    var on = moves();
    if (root.getAttribute('data-motion') === (on ? 'on' : 'off')) return;
    root.setAttribute('data-motion', on ? 'on' : 'off');
    pressed();
    doc.dispatchEvent(new Event('motionchange'));
  }
  function switchMotion() {
    choice = moves() ? 'off' : 'on';
    try { window.localStorage.setItem(MOTION, choice); } catch (e) { /* for this page only */ }
    showMotion();
  }
  showMotion();
  reduce.addEventListener('change', showMotion);
  window.addEventListener('storage', function (e) {
    if (e.key !== MOTION && e.key !== null) return;
    choice = stored();
    showMotion();
  });
  function pressed() {
    if (!toggle) return;
    toggle.setAttribute('aria-pressed', String(moves()));
    state.textContent = moves() ? ' on' : ' off';
  }
  var calm = function () { return root.getAttribute('data-motion') === 'off'; };
  var motion = function () { return calm() ? 'auto' : 'smooth'; };

  // the button, at the end of the footer line, after the date; the visible "on" or
  // "off" is for the eye, and screen readers hear the pressed state instead
  var footer = doc.querySelector('footer p');
  if (footer) {
    toggle = doc.createElement('button');
    toggle.type = 'button';
    toggle.className = 'motion';
    toggle.appendChild(doc.createTextNode('Motion'));
    state = doc.createElement('span');
    state.setAttribute('aria-hidden', 'true');
    toggle.appendChild(state);
    pressed();
    toggle.addEventListener('click', switchMotion);
    footer.appendChild(doc.createTextNode('\u00a0| '));
    footer.appendChild(toggle);
  }

  var rowsEl = doc.querySelector('.rows');
  var entries = doc.querySelector('main .entries');
  var mode = rowsEl ? 'home' : entries ? 'cards' : 'text';
  var crumbs = arr(doc.querySelectorAll('.crumbs a'));
  var parent = crumbs.length ? crumbs[crumbs.length - 1].href : null;
  var pageSearch = doc.getElementById('q'); // the Experiments filter, if this page has one

  // ---- key bar --------------------------------------------------------------
  var bar = doc.createElement('aside');
  bar.className = 'keys';
  bar.setAttribute('aria-label', 'Keyboard shortcuts');
  var hints = doc.createElement('p');
  hints.className = 'hints';
  var pos = doc.createElement('p');
  pos.className = 'pos';
  pos.setAttribute('aria-hidden', 'true');

  function hint(keys, what) {
    var span = doc.createElement('span');
    var kbd = doc.createElement('kbd');
    kbd.textContent = keys;
    span.appendChild(kbd);
    span.appendChild(doc.createTextNode(' : ' + what));
    hints.appendChild(span);
  }
  if (mode === 'home') {
    hint('↑↓', 'rows'); hint('←→', 'select'); hint('Enter', 'open'); hint('/', 'search');
  } else if (mode === 'cards') {
    hint('↑↓←→', 'move'); hint('Enter', 'open');
    if (pageSearch) hint('/', 'search');
    if (parent) hint('Esc', 'up');
  } else {
    hint('j k', 'scroll'); hint('g G', 'top / end');
    if (parent) hint('Esc', 'up');
  }
  hint('m', 'motion');
  bar.appendChild(hints);

  // homepage search lives in the bar, like a command line
  var find, findInput, findCount;
  if (mode === 'home') {
    find = doc.createElement('p');
    find.className = 'find';
    var prompt = doc.createElement('kbd');
    prompt.textContent = '/';
    prompt.setAttribute('aria-hidden', 'true');
    findInput = doc.createElement('input');
    findInput.type = 'search';
    findInput.id = 'find';
    findInput.autocomplete = 'off';
    findInput.spellcheck = false;
    findInput.setAttribute('aria-label', 'Search projects');
    findCount = doc.createElement('output');
    findCount.setAttribute('for', 'find');
    findCount.setAttribute('aria-live', 'polite');
    find.appendChild(prompt);
    find.appendChild(findInput);
    find.appendChild(findCount);
    bar.appendChild(find);
  }
  bar.appendChild(pos);
  doc.body.appendChild(bar);

  var visible = function (el) { return !el.closest('[hidden]'); };
  var deck = false; // homepage shown as a deck (set below)
  function reveal(el) {
    beforeFocus(el); // no address in the corner (below)
    el.focus({ preventScroll: true });
    if (deck) showStage();
    else el.scrollIntoView({ behavior: motion(), block: 'nearest', inline: 'nearest' });
  }
  // The deck moves the cards itself; the window only needs to show the whole stage.
  // Where the stage is comes from the deck's measurements (below) and the last scroll
  // position, so a move does not make the browser lay out the page to answer.
  var scrolled = window.scrollY;
  window.addEventListener('scroll', function () { scrolled = window.scrollY; }, { passive: true });
  function showStage() {
    if (!size) return;
    var top = size.top - scrolled;
    if (top < 0 || top + size.sh > size.vh) rowsEl.scrollIntoView({ behavior: motion(), block: 'nearest' });
  }
  function typing(el) {
    return el && el.closest && el.closest('input, select, textarea, [contenteditable=""], [contenteditable="true"]');
  }

  // ---- no address in the corner ------------------------------------------------
  // Browsers show a link's address in the bottom corner while the pointer rests on it
  // or the keyboard has focused it, and the deck keeps a card focused, so an address
  // sat over the key bar all the time. The owner asked for it gone. A link with no
  // href has no address to show, so a link sets its href aside (in data-href, with
  // role="link" and tabindex="0" so it stays a link in the Tab order and to screen
  // readers, and site.css keeps its pointer cursor) before the browser would look:
  //   - pointer: on pointerover, which comes before Firefox's mouseover (where it shows
  //     the address) and before Chromium's look after the pointer event;
  //   - keyboard: before focus moves, for the arrow keys (reveal) and for the stop Tab
  //     is about to reach; Firefox shows the address as focus arrives, before any
  //     focus handler, and clears it on blur only if the link has its href then.
  // A link that gets focus with its href anyway (focus from elsewhere) keeps it until
  // it loses focus, so the browser can clear what it showed. The href comes back as
  // a click or middle click is handled (both engines read it after the page's click
  // handlers), for the right-click menu, for Enter and when the link is left, so
  // opening links stays the browser's own: new tabs, Ctrl/⌘ and Shift, "copy link".
  // Touch has no corner address and is left alone; without this script links are plain.
  function address(a) { // a link's URL, wherever its href is
    var href = a && (a.getAttribute('href') || a.getAttribute('data-href'));
    return href ? new URL(href, doc.baseURI) : null;
  }
  var linkOf = function (el) { return el && el.closest ? el.closest('a[href], a[data-href]') : null; };
  var held = null; // focused with its href: it keeps it until it loses focus
  var ahead = null; // set aside for the stop Tab is about to reach
  function aside(a) {
    var href = a.getAttribute('href');
    if (href === null || a === held) return;
    a.setAttribute('data-href', href);
    a.setAttribute('role', 'link');
    a.setAttribute('tabindex', '0');
    a.setAttribute('draggable', 'true');
    a.removeAttribute('href');
  }
  function back(a) {
    var href = a.getAttribute('data-href');
    if (href === null) return;
    a.setAttribute('href', href);
    a.removeAttribute('data-href');
    a.removeAttribute('role');
    a.removeAttribute('tabindex');
    a.removeAttribute('draggable');
  }
  // before focusing a link from a key (see reveal)
  function beforeFocus(el) {
    if (el && el.tagName === 'A' && el !== doc.activeElement) aside(el);
  }
  // pointerover for each link entered and for content moving under a still pointer,
  // pointermove for coming back from a menu or a new tab
  function rest(e) {
    if (e.pointerType === 'touch' || e.buttons) return;
    var a = linkOf(e.target);
    if (a) aside(a);
  }
  doc.addEventListener('pointerover', rest);
  doc.addEventListener('pointermove', rest);
  doc.addEventListener('pointerout', function (e) {
    var a = linkOf(e.target);
    if (a && !(e.relatedTarget && a.contains(e.relatedTarget)) && a !== doc.activeElement) back(a);
  });
  // the middle button: back now, so Windows does not start autoscroll on a non-link
  doc.addEventListener('pointerdown', function (e) {
    var a = e.button === 1 && linkOf(e.target);
    if (a) back(a);
  });
  function opening(e) {
    var a = linkOf(e.target);
    if (a && !e.defaultPrevented) back(a);
  }
  doc.addEventListener('click', opening);
  doc.addEventListener('auxclick', opening);
  doc.addEventListener('contextmenu', opening); // the menu offers to open or copy it
  doc.addEventListener('dragstart', function (e) {
    var a = linkOf(e.target);
    if (!a || !a.hasAttribute('data-href')) return;
    var url = address(a).href;
    e.dataTransfer.setData('text/uri-list', url);
    e.dataTransfer.setData('text/plain', url);
  });
  // the stop Tab goes to: the focusable elements in page order (this site sets no
  // positive tabindex). A wrong guess only means that link shows its address.
  var STOPS = 'a[href], a[data-href], button, input, select, textarea, summary, iframe, [tabindex]';
  function nextStop(from, backwards) {
    var all = arr(doc.querySelectorAll(STOPS)).filter(function (el) {
      return el.tabIndex >= 0 && !el.disabled && el.type !== 'hidden' && el.getClientRects().length && !el.closest('[inert]');
    });
    var i = all.indexOf(from);
    if (i < 0) return backwards ? all[all.length - 1] : all[0];
    return all[i + (backwards ? -1 : 1)];
  }
  doc.addEventListener('keydown', function (e) {
    var a = doc.activeElement;
    if (e.key === 'Enter' && a && a.hasAttribute && a.hasAttribute('data-href')) back(a);
    else if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      var next = nextStop(a, e.shiftKey);
      if (next && next.tagName === 'A' && next.hasAttribute('href')) { aside(next); ahead = next; }
    }
  }, true);
  doc.addEventListener('focusin', function (e) {
    var el = e.target;
    if (ahead && ahead !== el && !ahead.matches(':hover')) back(ahead);
    ahead = null;
    if (el.tagName === 'A' && el.hasAttribute('href')) held = el;
  });
  doc.addEventListener('focusout', function (e) {
    var a = linkOf(e.target);
    if (!a) return;
    if (a === held) held = null;
    else if (!a.matches(':hover')) back(a);
  });

  // ---- instant navigation ------------------------------------------------------
  // The pages are a few kilobytes, so the wait after a click is the network round
  // trip. Browsers with speculation rules (Chromium) prerender a page of this site
  // while the pointer rests on its link or presses it, and fetch the page whose link
  // the keyboard has selected, so it opens at once; the page's CSP allows these rules
  // ('inline-speculation-rules'). The rule for a link the pointer rests on is added
  // here, after the same 200ms the browser's own hover rule waits, because that rule
  // only sees links with an href (see above). Other browsers fetch the page into the
  // HTTP cache on hover, touch or keyboard selection instead, and with it this page's
  // stylesheet and scripts, which every page shares: GitHub Pages lets browsers keep
  // them for 10 minutes, after which the next page waits for a check on the stylesheet
  // before it can show anything; fetched ahead, that check is already done (when the
  // copy is still fresh, the fetch costs nothing). Fetches are redone after 5 minutes.
  // PDFs are left alone.
  var speculation = !!(window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules'));
  function rules(json) {
    var s = doc.createElement('script');
    s.type = 'speculationrules';
    s.textContent = JSON.stringify(json);
    doc.head.appendChild(s);
    return s;
  }
  function sitePage(a) {
    var u = address(a);
    return !!u && u.origin === location.origin && u.pathname !== location.pathname && !/\.pdf$/i.test(u.pathname);
  }
  var warmed = {};
  function fetchAhead(url) {
    var now = Date.now();
    if (now - (warmed[url] || -Infinity) < 3e5) return;
    warmed[url] = now;
    window.fetch(url, { credentials: 'same-origin', priority: 'low' }).catch(function () {});
  }
  function prefetch(a) {
    if (!sitePage(a)) return;
    fetchAhead(address(a).href);
    arr(doc.querySelectorAll('link[rel="stylesheet"], script[src]')).forEach(function (el) {
      fetchAhead(el.href || el.src);
    });
  }
  var keyRule = null, keyTimer = 0;
  // the link the keyboard rests on, after a short pause so holding an arrow key down
  // does not start a load for every card it passes
  function warm(a) {
    window.clearTimeout(keyTimer);
    keyTimer = window.setTimeout(function () {
      if (!sitePage(a)) return;
      if (!speculation) { prefetch(a); return; }
      // a fetch, not a prerender: cheap enough to change on every pause while the
      // keyboard walks the deck. One at a time; a fetched page stays usable.
      if (keyRule) keyRule.remove();
      keyRule = rules({ prefetch: [{ urls: [address(a).href] }] });
    }, 150);
  }
  // the link the pointer rests on: one prerender at a time
  var hovered = null, hoverTimer = 0, hoverRule = null, hoverURL = '';
  doc.addEventListener('pointerover', function (e) {
    var a = linkOf(e.target);
    if (a === hovered) return;
    hovered = a;
    window.clearTimeout(hoverTimer);
    if (!sitePage(a)) return;
    hoverTimer = window.setTimeout(function () {
      if (!speculation) { prefetch(a); return; }
      var url = address(a).href;
      if (url === hoverURL) return;
      if (hoverRule) hoverRule.remove();
      hoverRule = rules({ prerender: [{ urls: [url] }] });
      hoverURL = url;
    }, speculation ? 200 : 65);
  });
  if (speculation) {
    // links with an href (touch, or without this script's help) get the browser's own
    rules({ prerender: [{ where: { and: [{ href_matches: '/*' }, { not: { href_matches: '/*.pdf' } }] }, eagerness: 'moderate' }] });
  } else {
    doc.addEventListener('touchstart', function (e) {
      prefetch(e.target.closest && e.target.closest('a'));
    }, { passive: true });
  }
  doc.addEventListener('focusin', function (e) {
    if (e.target.tagName === 'A') warm(e.target);
  });

  // ---- homepage: rows and remembered columns ---------------------------------
  var rows = [], memory = [], cur = { r: 0, c: 0 }, selected = null;
  var deckQuery = window.matchMedia('(min-width: 64rem) and (hover: hover) and (pointer: fine)');
  var cardsIn = function (r) { return arr(rows[r].querySelectorAll('.card')).filter(visible); };
  var shownRows = function () { return rows.filter(function (row) { return !row.hidden; }); };
  var cards = [];
  if (mode === 'home') {
    rows = arr(rowsEl.querySelectorAll('.row'));
    // the deck starts each row on its middle card, so every row has cards on both sides
    // of the centre column; the strips start at the first card
    memory = rows.map(function (row, r) { return deckQuery.matches ? Math.floor((cardsIn(r).length - 1) / 2) : 0; });
    // each card's text goes in a box of its own, which the deck scales apart from the
    // card (site.css; outside the deck it is display: contents)
    cards = arr(rowsEl.querySelectorAll('.card'));
    cards.forEach(function (card) {
      var inner = doc.createElement('span');
      inner.className = 'in';
      while (card.firstChild) inner.appendChild(card.firstChild);
      card.appendChild(inner);
    });
  }

  // ---- the deck's measurements ---------------------------------------------------
  // Read once when the deck is laid out anew (on load, a resize, a search), never on
  // a move: the slots' size and the gaps between them, the large card's width, the
  // strips' width, where the stage is, and how tall each card's text is when it is the
  // large one. For that last, every card is laid out as the large one for a moment
  // (.measure in site.css); the cards are drawn over their slots, so that changes
  // nothing around them, and nothing is painted in between.
  var size = null, needs = [];
  function measure() {
    var fresh = !size;
    if (!fresh && cards.every(function (card, k) { return needs[k] || !visible(card); })) return;
    rowsEl.classList.add('measure');
    if (fresh) {
      var slot = rowsEl.querySelector('.strip > li:not([hidden])');
      if (!slot) { rowsEl.classList.remove('measure'); return; }
      // sizes unrounded (offsetWidth rounds), and none of these boxes is scaled now
      var px = function (el, name) { return parseFloat(window.getComputedStyle(el)[name]) || 0; };
      var box = function (el) { return el.getBoundingClientRect(); };
      var stage = box(rowsEl), at = box(slot);
      size = {
        rem: px(doc.documentElement, 'fontSize'),
        top: stage.top + window.scrollY,
        sh: stage.height,
        vh: window.innerHeight,
        sw: box(slot.parentNode).width,
        cw: at.width,
        ch: at.height,
        cg: px(slot.parentNode, 'columnGap'),
        rg: px(rowsEl, 'rowGap'),
        bw: box(slot.firstElementChild).width,
        pad: px(slot.firstElementChild.firstElementChild, 'paddingBottom'),
      };
      scrolled = window.scrollY;
      needs = [];
    }
    // from the top border to the end of the last line, plus the bottom padding and border
    cards.forEach(function (card, k) {
      if (needs[k] || !visible(card)) return;
      var last = card.firstElementChild.lastElementChild;
      needs[k] = Math.ceil(last.offsetTop + last.offsetHeight + size.pad + 2);
    });
    rowsEl.classList.remove('measure');
  }
  // the large card's height: what its text needs, at least 13rem, and never more than
  // fits in the stage around the window's middle
  function tall(card) {
    var s = size;
    return Math.round(Math.min(Math.max(13 * s.rem, needs[cards.indexOf(card)] || 0), s.sh - 3 * s.rem, s.vh - 2 * s.top - s.rem));
  }

  // ---- the large card grows, the last one shrinks -----------------------------------
  // Each card is laid out at its new size at once, and then drawn scaled from the size
  // it had to the new one (FLIP), with the text inside scaled by the inverse so it keeps
  // its size; the card's edge reveals the text as it grows, as before. The browser runs
  // these on its compositor, like the slides in site.css, with the same duration and
  // easing; the keyframes follow that easing in small linear steps, so the card and its
  // text stay in step. A card still moving when the next key comes starts from where it
  // is drawn. Its last colour fades out over it (the card's own colour changes at once).
  var MOVE = 200, STEPS = 12; // --move in site.css: 0.2s cubic-bezier(0.2, 0.8, 0.2, 1)
  var ease = (function (x1, y1, x2, y2) {
    var at = function (a1, a2, t) { return 3 * a1 * t * (1 - t) * (1 - t) + 3 * a2 * t * t * (1 - t) + t * t * t; };
    return function (x) {
      var lo = 0, hi = 1, t = x;
      for (var k = 0; k < 24; k++) { t = (lo + hi) / 2; if (at(x1, x2, t) < x) lo = t; else hi = t; }
      return at(y1, y2, t);
    };
  })(0.2, 0.8, 0.2, 1);
  var flips = [];
  var still = function () { return calm() || rowsEl.classList.contains('still'); };
  function shown(f) { // the size f's card is drawn at now
    var p = ease(Math.min(1, (f.box.currentTime || 0) / MOVE));
    return { w: f.from.w + (f.to.w - f.from.w) * p, h: f.from.h + (f.to.h - f.from.h) * p };
  }
  function flip(card, from, to) {
    var was = flips.filter(function (f) { return f.card === card; })[0];
    if (was) { from = shown(was); stopFlip(was); }
    var sx = from.w / to.w, sy = from.h / to.h;
    if (Math.abs(sx - 1) < 0.002 && Math.abs(sy - 1) < 0.002) return;
    var box = [], text = [];
    for (var k = 0; k <= STEPS; k++) {
      var p = ease(k / STEPS), x = sx + (1 - sx) * p, y = sy + (1 - sy) * p;
      box.push({ transform: 'scale(' + x + ', ' + y + ')' });
      text.push({ transform: 'scale(' + 1 / x + ', ' + 1 / y + ')' });
    }
    var timing = { duration: MOVE, easing: 'linear' };
    var f = { card: card, from: from, to: to, box: card.animate(box, timing), text: card.firstElementChild.animate(text, timing) };
    if (!was) f.fade = card.animate([{ opacity: 1 }, { opacity: 0 }], { duration: MOVE, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', pseudoElement: '::before' });
    f.box.onfinish = function () { stopFlip(f); };
    flips.push(f);
  }
  function stopFlip(f) {
    f.box.cancel();
    f.text.cancel();
    if (f.fade) f.fade.cancel();
    flips = flips.filter(function (x) { return x !== f; });
  }

  // Put the deck's rows, strips and slots in place (see site.css), as transforms in
  // pixels from the measurements. A transform is not inherited, so the browser
  // restyles only the rows and slots that move, not the cards inside them. `instant`
  // applies them without animation, measuring the deck first if need be. Outside the
  // deck the strips have no positions of their own.
  var written = new WeakMap(); // the values last written, so only changes are written
  function put(el, name, value) {
    var w = written.get(el);
    if (!w) written.set(el, w = {});
    if (w[name] === value) return;
    w[name] = value;
    if (value === null) el.style.removeProperty(name);
    else el.style.setProperty(name, value);
  }
  var strips = rows.map(function (row) { return row.querySelector('.strip'); });
  function layout(instant) {
    if (instant) {
      rowsEl.classList.add('still');
      flips.slice().forEach(stopFlip);
    }
    if (deck && instant) measure();
    var s = deck && size, shown = shownRows(), i = Math.max(0, shown.indexOf(rows[cur.r]));
    var bh = s && selected ? tall(selected) : 0;
    if (selected) put(selected, '--bh', s ? bh + 'px' : null);
    rows.forEach(function (row, k) {
      var r = shown.indexOf(row), list = cardsIn(k);
      var m = Math.max(0, Math.min(memory[k], list.length - 1));
      if (!s || r < 0) {
        put(row, 'transform', null);
        put(strips[k], 'transform', null);
        arr(strips[k].children).forEach(function (li) { put(li, 'translate', null); });
        return;
      }
      // the current row in the middle of the window; the rows before it move up and
      // those after it down, by half what the large card adds to its row
      var side = Math.max(-1, Math.min(1, r - i));
      put(row, 'transform', 'translateY(' + (s.vh / 2 - s.top - i * (s.ch + s.rg) - s.ch / 2 + side * (bh - s.ch) / 2).toFixed(2) + 'px)');
      // the remembered card in the middle column (the strip is as wide as the page's
      // content, which is centred in the window)
      put(strips[k], 'transform', 'translateX(' + (s.sw / 2 - m * (s.cw + s.cg) - s.cw / 2).toFixed(2) + 'px)');
      // in the current row, the cards before the selected one move left and those
      // after it right, by half what the large card adds
      list.forEach(function (card, j) {
        var d = r === i ? Math.max(-1, Math.min(1, j - m)) : 0;
        put(card.parentNode, 'translate', (d * (s.bw - s.cw) / 2).toFixed(2) + 'px 0px');
      });
    });
    if (instant) {
      void rowsEl.offsetWidth; // apply the new positions now, while transitions are off
      rowsEl.classList.remove('still');
    }
  }

  function mark(r, c, instant) {
    var list = cardsIn(r);
    if (!list.length) return null;
    c = Math.max(0, Math.min(c, list.length - 1));
    var last = selected;
    // the scales first: the browser brings the page's style up to date to start an
    // animation, which costs little while the deck is unchanged
    if (deck && size && !instant && !still() && last !== list[c]) {
      doc.dispatchEvent(new Event('deckmove')); // space.js holds its frames for the slide
      var small = { w: size.cw, h: size.ch };
      if (last) flip(last, { w: size.bw, h: tall(last) }, small);
      flip(list[c], small, { w: size.bw, h: tall(list[c]) });
    }
    if (last) last.classList.remove('sel');
    rows.forEach(function (row, i) { row.classList.toggle('cur', i === r); });
    selected = list[c];
    selected.classList.add('sel');
    cur = { r: r, c: c };
    memory[r] = c;
    var shown = shownRows();
    pos.textContent = (shown.indexOf(rows[r]) + 1) + ' / ' + shown.length;
    layout(instant);
    return selected;
  }
  var markCard = function (card, instant) {
    var r = rows.indexOf(card.closest('.row'));
    return mark(r, cardsIn(r).indexOf(card), instant);
  };

  function setDeck() {
    deck = deckQuery.matches;
    rowsEl.classList.toggle('deck', deck);
    size = null;
    layout(true);
  }

  function moveHome(key) {
    var r = cur.r, c = cur.c;
    if (key === 'right' || key === 'left') {
      c += key === 'right' ? 1 : -1; // niri does not wrap either (clamped below)
    } else {
      var shown = shownRows();
      var i = shown.indexOf(rows[r]) + (key === 'down' ? 1 : -1);
      if (i >= 0 && i < shown.length) r = rows.indexOf(shown[i]);
      c = memory[r];
    }
    var list = cardsIn(r), target = list[Math.max(0, Math.min(c, list.length - 1))];
    if (!target) return;
    // Focus first; focusin then selects the card (below). The browser brings the page
    // up to date before it moves focus, which costs nothing while the deck is as it
    // was, and lays out the deck's change once, in the next frame.
    reveal(target);
    if (target !== selected) markCard(target);
  }

  function filter(text) {
    text = text.trim().toLowerCase();
    var n = 0;
    rows.forEach(function (row) {
      var label = row.querySelector('h2').textContent.toLowerCase();
      var any = false;
      arr(row.querySelectorAll('.strip > li')).forEach(function (li) {
        var show = !text || label.indexOf(text) !== -1 || li.textContent.toLowerCase().indexOf(text) !== -1;
        li.hidden = !show;
        if (show) { any = true; n++; }
      });
      row.hidden = !any;
    });
    findCount.textContent = text ? n + (n === 1 ? ' match' : ' matches') : '';
    // keep the selection on a card that is still shown; the deck jumps rather than
    // sliding, since the cards around it have just appeared or gone
    if (!selected || !visible(selected)) {
      var first = shownRows()[0];
      if (first) mark(rows.indexOf(first), 0, true);
      else { if (selected) selected.classList.remove('sel'); selected = null; pos.textContent = '0 / 0'; layout(true); }
    } else {
      markCard(selected, true);
    }
  }
  function openSearch() {
    bar.classList.add('searching');
    findInput.focus();
    findInput.select();
  }
  function closeSearch() {
    findInput.value = '';
    filter('');
    bar.classList.remove('searching');
    if (selected) reveal(selected);
  }

  if (mode === 'home') {
    deck = deckQuery.matches;
    rowsEl.classList.toggle('deck', deck);
    // start on About when the page has it, otherwise on the first row
    var home = rowsEl.querySelector('.me > .card');
    if (home) markCard(home, true); else mark(0, memory[0], true);
    // Enter on load opens the centred card; with a keyboard to hand, have it ready
    if (deck && selected) warm(selected);
    deckQuery.addEventListener('change', setDeck);
    // the deck's sizes follow the window; follow it without animating, then measure the
    // centred card again at its new width
    var resizing = 0;
    window.addEventListener('resize', function () {
      rowsEl.classList.add('still');
      flips.slice().forEach(stopFlip);
      size = null;
      window.clearTimeout(resizing);
      resizing = window.setTimeout(function () { layout(true); }, 150);
    });

    // Tab and clicks move the selection too
    rowsEl.addEventListener('focusin', function (e) {
      var card = e.target.closest('.card');
      if (!card) return;
      if (card !== selected) markCard(card); // arrow keys have already moved it here
      // Tab may have scrolled the window towards where the card was before the deck
      // moved it; bring the stage back into view
      if (deck) window.requestAnimationFrame(showStage);
    });
    // In the deck a plain click on a card away from the centre brings it to the centre
    // instead of opening it. Whether it was centred is read on pointerdown, before the
    // focus that comes with the press moves the selection. Only a click that follows a
    // press on the same card counts: clicks from the keyboard (Enter, which Firefox
    // gives detail 1 like a mouse click) or a screen reader, and clicks with a modifier
    // or another button, open as usual.
    var pressed = null; // the card the pointer pressed, and whether it was centred
    rowsEl.addEventListener('pointerdown', function (e) {
      var card = e.target.closest('.card');
      pressed = card ? { card: card, centred: card === selected } : null;
    });
    rowsEl.addEventListener('keydown', function () { pressed = null; }); // a press let go elsewhere
    rowsEl.addEventListener('click', function (e) {
      var p = pressed, card = e.target.closest('.card');
      pressed = null;
      if (!deck || !card || !p || p.card !== card || e.detail === 0 || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      if (p.centred) return;
      e.preventDefault();
      markCard(card);
      card.focus({ preventScroll: true });
    });
    findInput.addEventListener('input', function () { filter(findInput.value); });
    findInput.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); closeSearch(); }
      else if (e.key === 'Enter' || e.key === 'ArrowDown') {
        e.preventDefault();
        if (selected) reveal(selected);
      }
    });
  }

  // ---- card pages: move between boxes by position -------------------------
  var boxes = function () { return arr(entries.querySelectorAll(':scope > li')).filter(visible); };
  function nearest(from, key) {
    var a = from.getBoundingClientRect();
    var ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    var best = null, score = Infinity;
    boxes().forEach(function (li) {
      if (li === from) return;
      var b = li.getBoundingClientRect();
      var bx = b.left + b.width / 2, by = b.top + b.height / 2;
      var main, cross;
      if (key === 'right') { main = b.left - a.right; cross = Math.abs(by - ay); }
      else if (key === 'left') { main = a.left - b.right; cross = Math.abs(by - ay); }
      else if (key === 'down') { main = b.top - a.bottom; cross = Math.abs(bx - ax); }
      else { main = a.top - b.bottom; cross = Math.abs(bx - ax); }
      if (main < -1) return; // not in that direction
      var s = main + 2 * cross;
      if (s < score) { score = s; best = li; }
    });
    return best;
  }
  function updateCardPos(li) {
    var list = boxes();
    var i = li ? list.indexOf(li) : -1;
    pos.textContent = (i < 0 ? '–' : i + 1) + ' / ' + list.length;
  }
  function moveCards(key) {
    var active = doc.activeElement;
    var from = active && active.closest && active.closest('.entries > li');
    var to = from && entries.contains(from) ? nearest(from, key) : boxes()[0];
    if (!to) return;
    var link = to.querySelector('a.t');
    if (link) { reveal(link); updateCardPos(to); }
  }
  if (mode === 'cards') {
    updateCardPos(null);
    entries.addEventListener('focusin', function (e) { updateCardPos(e.target.closest('.entries > li')); });
    if (pageSearch) pageSearch.addEventListener('input', function () { updateCardPos(null); });
    if (pageSearch) doc.getElementById('cat').addEventListener('change', function () { updateCardPos(null); });
  }

  // ---- text pages: scroll position, like a pager -------------------------
  function updateScrollPos() {
    var max = doc.documentElement.scrollHeight - window.innerHeight;
    var y = window.scrollY;
    pos.textContent = max <= 1 ? 'All' : y <= 1 ? 'Top' : y >= max - 1 ? 'Bot' : Math.round((y / max) * 100) + '%';
  }
  if (mode === 'text') {
    var pending = false;
    window.addEventListener('scroll', function () {
      if (pending) return;
      pending = true;
      window.requestAnimationFrame(function () { pending = false; updateScrollPos(); });
    }, { passive: true });
    window.addEventListener('resize', updateScrollPos);
    updateScrollPos();
  }

  // ---- keys -------------------------------------------------------------
  var DIRS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', k: 'up', j: 'down', h: 'left', l: 'right' };

  // arrows only steer the grid when focus is on the page itself or inside the grid,
  // so they keep scrolling as usual from a header link or a link in running text
  function inGrid(el) {
    if (!el || el === doc.body || el === doc.documentElement) return true;
    var grid = mode === 'home' ? rowsEl : entries;
    return grid.contains(el);
  }

  doc.addEventListener('keydown', function (e) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    var active = doc.activeElement;
    if (typing(active)) return;
    var key = e.key;

    if (key === '/' && (mode === 'home' || pageSearch)) {
      e.preventDefault();
      if (mode === 'home') openSearch(); else pageSearch.focus();
      return;
    }
    if (key === 'm') {
      e.preventDefault();
      switchMotion();
      return;
    }
    if (key === 'Escape') {
      if (mode === 'home') {
        if (bar.classList.contains('searching')) { e.preventDefault(); closeSearch(); }
      } else if (parent) {
        e.preventDefault();
        window.location.href = parent;
      }
      return;
    }

    // the selected card is drawn even before it has focus (on load, or after a click on
    // empty space), so Enter opens it then too; a focused link still opens as usual
    if (key === 'Enter' && mode === 'home' && selected && (!active || active === doc.body || active === doc.documentElement)) {
      e.preventDefault();
      selected.click();
      return;
    }

    var dir = DIRS[key];
    if (mode === 'text') {
      if (key === 'j' || key === 'k') {
        e.preventDefault();
        window.scrollBy({ top: (key === 'j' ? 1 : -1) * Math.round(window.innerHeight * 0.4), behavior: motion() });
      } else if (key === 'g' || key === 'G') {
        e.preventDefault();
        window.scrollTo({ top: key === 'g' ? 0 : doc.documentElement.scrollHeight, behavior: motion() });
      }
      return;
    }
    if (!dir || e.shiftKey) return;
    // h j k l always steer; arrows only when focus is on the page or inside the grid
    if (key.indexOf('Arrow') === 0 && !inGrid(active)) return;
    e.preventDefault();
    if (mode === 'home') moveHome(dir); else moveCards(dir);
  });
})();

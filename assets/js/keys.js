// Keyboard movement and the key-hint bar, in the spirit of the niri window manager:
// the homepage rows are workspaces stacked vertically, the cards in a row are columns
// on a strip that scrolls sideways, and each row remembers which card was focused.
//
//   homepage     ↑↓ / k j : rows    ←→ / h l : cards    Enter : open    / : search
//   card pages   ↑↓←→ / hjkl : move between boxes    Esc : up a level
//   text pages   j k : scroll    g G : top / end    Esc : up a level
//
// Every page works without this file: links, Tab order and native scrolling are
// unchanged, and nothing is focused on load. The script never handles a key typed
// into a form field or pressed with Ctrl, Alt or Meta.
(function () {
  'use strict';
  var doc = document;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var motion = function () { return reduce.matches ? 'auto' : 'smooth'; };
  var arr = function (list) { return Array.prototype.slice.call(list); };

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
  function reveal(el) {
    el.focus({ preventScroll: true });
    el.scrollIntoView({ behavior: motion(), block: 'nearest', inline: 'nearest' });
  }
  function typing(el) {
    return el && el.closest && el.closest('input, select, textarea, [contenteditable=""], [contenteditable="true"]');
  }

  // ---- homepage: rows and remembered columns ---------------------------------
  var rows = [], memory = [], cur = { r: 0, c: 0 }, selected = null;
  if (mode === 'home') {
    rows = arr(rowsEl.querySelectorAll('.row'));
    memory = rows.map(function () { return 0; });
  }
  var cardsIn = function (r) { return arr(rows[r].querySelectorAll('.card')).filter(visible); };
  var shownRows = function () { return rows.filter(function (row) { return !row.hidden; }); };

  function mark(r, c) {
    var list = cardsIn(r);
    if (!list.length) return null;
    c = Math.max(0, Math.min(c, list.length - 1));
    if (selected) selected.classList.remove('sel');
    rows.forEach(function (row, i) { row.classList.toggle('cur', i === r); });
    selected = list[c];
    selected.classList.add('sel');
    cur = { r: r, c: c };
    memory[r] = c;
    var shown = shownRows();
    pos.textContent = (shown.indexOf(rows[r]) + 1) + ' / ' + shown.length;
    return selected;
  }

  function moveHome(key) {
    var r = cur.r, c = cur.c, target;
    if (key === 'right' || key === 'left') {
      var list = cardsIn(r);
      var next = c + (key === 'right' ? 1 : -1);
      if (next < 0 || next >= list.length) next = c; // niri does not wrap either
      target = mark(r, next);
    } else {
      var shown = shownRows();
      var i = shown.indexOf(rows[r]) + (key === 'down' ? 1 : -1);
      if (i < 0 || i >= shown.length) i = shown.indexOf(rows[r]);
      var nr = rows.indexOf(shown[i]);
      target = mark(nr, memory[nr]);
    }
    if (target) reveal(target);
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
    // keep the selection on a card that is still shown
    if (!selected || !visible(selected)) {
      var first = shownRows()[0];
      if (first) mark(rows.indexOf(first), 0);
      else { if (selected) selected.classList.remove('sel'); selected = null; pos.textContent = '0 / 0'; }
    } else {
      var r = rows.indexOf(selected.closest('.row'));
      mark(r, cardsIn(r).indexOf(selected));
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
    mark(0, 0);
    // Tab and clicks move the selection too
    rowsEl.addEventListener('focusin', function (e) {
      var card = e.target.closest('.card');
      if (!card) return;
      var r = rows.indexOf(card.closest('.row'));
      mark(r, cardsIn(r).indexOf(card));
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

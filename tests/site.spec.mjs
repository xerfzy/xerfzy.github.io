// Browser checks for the built site: layout at many widths, accessibility, keyboard
// order, CSP/console errors, the experiments filter and downloadable PDFs.
// Run with `npx playwright test` (starts a local server on port 4173).
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';

const PAGES = {
  home: '',
  projects: 'projects/',
  category: 'projects/graphics/',
  detail: 'projects/censface-cpp/',
  'detail-images': 'projects/xrivenixai/',
  experiments: 'experiments/',
  research: 'research/',
  about: 'about/',
  resumes: 'resumes/',
  'reaper-privacy': 'reaper/privacy/',
  notfound: '404.html',
};
const WIDTHS = [320, 360, 375, 390, 414, 768, 1024, 1366, 1920];
const SHOTS = { mobile: 360, desktop: 1366 };

for (const [name, path] of Object.entries(PAGES)) {
  test(`${name}: no horizontal overflow at ${WIDTHS.join('/')}px`, async ({ page }) => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${path} at ${width}px`).toBeLessThanOrEqual(0);
    }
  });

  test(`${name}: axe finds no violations with the system set to light or dark, no console or CSP errors`, async ({ page }) => {
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: 1366, height: 900 });
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme });
      await page.goto(path);
      // axe cannot see through a canvas and would leave the contrast of all text over
      // the space background unchecked; text is measured against the page colour
      // instead (the drawing is one quiet tone, --art)
      await page.evaluate(() => { for (const c of document.querySelectorAll('canvas.space')) c.style.display = 'none'; });
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      const summary = results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
      expect(summary, `${path} (${colorScheme})`).toEqual([]);
    }
    expect(errors, path).toEqual([]);
  });
}

test('black and white whatever the system setting; space background behind every page, drawn in a worker, in the page colours, moving, still with reduced motion, not printed', async ({ browser }) => {
  for (const [reducedMotion, colorScheme] of [['no-preference', 'light'], ['reduce', 'dark']]) {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion, colorScheme });
    const page = await ctx.newPage();
    for (const path of Object.values(PAGES)) {
      await page.goto(path);
      const c = await page.evaluate(() => [...document.querySelectorAll('canvas.space')].map((el) => {
        const s = getComputedStyle(el), r = el.getBoundingClientRect();
        // a canvas handed to a worker can no longer be drawn on here
        let worker = false;
        try { el.getContext('2d'); } catch { worker = true; }
        return { hidden: el.getAttribute('aria-hidden'), position: s.position, z: s.zIndex, cssW: Math.round(r.width), cssH: Math.round(r.height), worker };
      }));
      expect(c.length, path).toBe(2);
      expect(c[0], `${path}: the stars fill the window`).toEqual({ hidden: 'true', position: 'fixed', z: '-1', cssW: 1366, cssH: 768, worker: true });
      // the black hole's canvas covers only the black hole: under a third of the window
      expect(c[1], path).toMatchObject({ hidden: 'true', position: 'fixed', z: '-1', worker: true });
      expect(c[1].cssW * c[1].cssH, `${path}: the black hole's canvas is small`).toBeLessThan((1366 * 768) / 3);
    }
    await page.goto('about/');
    // black and white, with the system set to light too
    expect(await page.evaluate(() => [getComputedStyle(document.documentElement).backgroundColor, getComputedStyle(document.body).color]), colorScheme)
      .toEqual(['rgb(0, 0, 0)', 'rgb(255, 255, 255)']);
    // The canvases belong to the worker, so they are read from screenshots, with the
    // page's own content hidden: the window (stars and black hole), and the part of it
    // left of the black hole, where there are only stars.
    await page.evaluate(() => { for (const el of document.body.children) if (!el.matches('canvas.space')) el.style.visibility = 'hidden'; });
    await page.waitForTimeout(300);
    const hole = page.locator('canvas.space.hole');
    const left = Math.floor((await hole.boundingBox()).x);
    const look = async () => ({ all: await page.screenshot(), stars: await page.screenshot({ clip: { x: 0, y: 0, width: left, height: 768 } }), hole: await hole.screenshot() });
    const count = (png) => page.evaluate(async (src) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + src;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const x = c.getContext('2d');
      x.drawImage(img, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data;
      const art = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--art').trim().slice(1, 3), 16);
      let stray = 0, lit = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i] !== d[i + 1] || d[i] !== d[i + 2] || d[i] > art + 2) stray++;
        if (d[i] > 2) lit++;
      }
      return { stray, lit };
    }, png.toString('base64'));
    // the worker draws a moment after the page loads, later when the machine is busy
    await expect.poll(async () => (await count(await page.screenshot({ clip: { x: 0, y: 0, width: left, height: 768 } }))).lit,
      { message: `${colorScheme}: stars are drawn`, timeout: 5000 }).toBeGreaterThan(150);
    const a = await look();
    await page.waitForTimeout(600);
    const b = await look();
    const all = await count(a.all), stars = await count(a.stars), disk = await count(a.hole);
    // nothing but greys from the page's black up to the art colour
    expect(all.stray, `${colorScheme}: only greys up to --art`).toBe(0);
    expect(stars.lit, `${colorScheme}: stars are drawn`).toBeGreaterThan(150);
    expect(disk.lit, `${colorScheme}: the black hole is drawn`).toBeGreaterThan(5000);
    expect(await hole.evaluate((el) => el.getBoundingClientRect().left > innerWidth / 2), 'the black hole is right of the text column').toBe(true);
    if (reducedMotion === 'reduce') {
      expect(b.stars.equals(a.stars), 'the stars are still').toBe(true);
      expect(b.hole.equals(a.hole), 'the disk is still').toBe(true);
    } else {
      expect(b.stars.equals(a.stars), 'the stars fly').toBe(false);
      expect(b.hole.equals(a.hole), 'the disk turns').toBe(false);
    }
    await page.emulateMedia({ media: 'print' });
    expect(await page.locator('canvas.space').evaluateAll((els) => els.map((el) => getComputedStyle(el).display))).toEqual(['none', 'none']);
    // browsers skip backgrounds when printing: the page prints black on white
    expect(await page.evaluate(() => [getComputedStyle(document.body).color, getComputedStyle(document.querySelector('.facts dt')).color]))
      .toEqual(['rgb(0, 0, 0)', 'rgb(94, 94, 94)']);
    await ctx.close();
  }
});

// While the page itself moves (a scroll, a slide of the deck) the background draws no
// frames, so the browser's time goes to the page; it moves again a moment after.
test('space background: held while the page scrolls, moving again once it is still', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  // the messages the page sends its worker
  await page.addInitScript(() => {
    window.sent = [];
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (m, t) { window.sent.push(Object.keys(m).join()); return post.call(this, m, t); };
  });
  await page.goto('projects/xrivenixai/');
  // a real scroll asks the worker to hold its frames
  await page.mouse.wheel(0, 300);
  await expect.poll(() => page.evaluate(() => window.sent.includes('hold')), { message: 'a scroll holds the frames' }).toBe(true);
  await page.evaluate(() => scrollTo(0, 0));
  // and held frames are not drawn: scroll events without the page moving (screenshots
  // taken while it moves catch the fixed canvas a scroll step off)
  await page.evaluate(() => { for (const el of document.body.children) if (!el.matches('canvas.space')) el.style.visibility = 'hidden'; });
  await page.waitForTimeout(500);
  const stars = () => page.screenshot({ clip: { x: 0, y: 0, width: 600, height: 768 } });
  await page.evaluate(() => { window.scroller = setInterval(() => document.dispatchEvent(new Event('scroll')), 40); });
  await page.waitForTimeout(400);
  const a = await stars();
  await page.waitForTimeout(600);
  const b = await stars();
  await page.evaluate(() => clearInterval(window.scroller));
  await page.waitForTimeout(800);
  const c = await stars();
  expect(b.equals(a), 'still while the page scrolls').toBe(true);
  expect(c.equals(b), 'moving again once the page is still').toBe(false);
});

// Where the background does not get the frames it asks for, it draws less, a level at
// a time, down to a floor that still moves (space.js, "quality"). The worker's reports
// are stood in for here: a real overload is measured with scripts/perf.mjs.
test('space background: draws less where frames go missing, down to a floor that still moves', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    const W = window.Worker;
    window.Worker = function (...a) { const w = new W(...a); window.drawer = w; return w; };
  });
  await page.goto('about/');
  const level = () => page.evaluate(() => sessionStorage.getItem('space-level') || '0');
  const report = (share, n) => page.evaluate(([share, n]) => {
    for (let i = 0; i < n; i++) window.drawer.dispatchEvent(new MessageEvent('message', { data: { share } }));
  }, [share, n]);
  await report(0.97, 5);
  expect(await level(), 'full windows change nothing').toBe('0');
  await report(0.6, 1);
  expect(await level(), 'one short window is not enough').toBe('0');
  await report(0.6, 1);
  expect(await level(), 'two in a row go down a level').toBe('1');
  await report(0.6, 20);
  expect(await level(), 'never below the floor').toBe('4');
  // at the floor it still moves (polled: a browser under the load of the whole suite
  // can go most of a second without a frame)
  await page.evaluate(() => { for (const el of document.body.children) if (!el.matches('canvas.space')) el.style.visibility = 'hidden'; });
  await page.waitForTimeout(800);
  const stars = () => page.screenshot({ clip: { x: 0, y: 0, width: 600, height: 768 } });
  const a = await stars();
  await expect.poll(async () => (await stars()).equals(a), { message: 'the floor still moves', timeout: 5000 }).toBe(false);
  // the next page starts where this one left off, and full windows bring it back up
  await page.goto('projects/');
  expect(await level()).toBe('4');
  await report(0.99, 11);
  expect(await level()).toBe('4');
  await report(0.99, 1);
  expect(await level(), 'half a minute of full windows goes up a level').toBe('3');
  // a level set in localStorage stays put (for measurements)
  await page.evaluate(() => localStorage.setItem('space-level', '0'));
  await page.goto('about/');
  await report(0.5, 6);
  expect(await page.evaluate(() => sessionStorage.getItem('space-level'))).toBe('3');
  await ctx.close();
});

// One switch for all motion (keys.js, "motion on or off"): the background, the deck's
// slides and smooth scrolling.
test('motion switch: in every footer, off by default with reduced motion, chosen once for every page and tab', async ({ browser }) => {
  // the background alone: still if nothing changes in a second; moving if something
  // changes within five (a loaded browser can go most of a second without a frame)
  const look = async (page, test) => {
    await page.evaluate(() => { for (const el of document.body.children) if (!el.matches('canvas.space')) el.style.visibility = 'hidden'; });
    const shot = () => page.screenshot({ clip: { x: 0, y: 0, width: 600, height: 768 } });
    await page.waitForTimeout(300);
    await test(shot, await shot());
    await page.evaluate(() => { for (const el of document.body.children) el.style.visibility = ''; });
  };
  const still = (page, message) => look(page, async (shot, a) => {
    await page.waitForTimeout(1000);
    expect((await shot()).equals(a), message).toBe(true);
  });
  const moving = (page, message) => look(page, (shot, a) =>
    expect.poll(async () => (await shot()).equals(a), { message, timeout: 5000 }).toBe(false));
  const button = (page) => page.getByRole('button', { name: 'Motion', exact: true });
  for (const [reducedMotion, on] of [['no-preference', true], ['reduce', false]]) {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion });
    const page = await ctx.newPage();
    for (const path of ['', 'about/', 'projects/', '404.html']) {
      await page.goto(path);
      await expect(button(page), `${path} (${reducedMotion})`).toHaveAttribute('aria-pressed', String(on));
      await expect(button(page)).toHaveText(on ? 'Motion on' : 'Motion off');
      await expect(page.locator('html')).toHaveAttribute('data-motion', on ? 'on' : 'off');
    }
    if (on) await moving(page, `the background, ${reducedMotion}`);
    else await still(page, `the background, ${reducedMotion}`);
    await ctx.close();
  }

  // with reduced motion asked for, the switch still turns it on, for every page, and m
  // turns it off again; another open tab follows
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage(), other = await ctx.newPage();
  await other.goto('research/');
  await page.goto('about/');
  await button(page).click();
  await expect(button(page)).toHaveAttribute('aria-pressed', 'true');
  await moving(page, 'switched on');
  await expect(other.locator('html'), 'the other tab follows').toHaveAttribute('data-motion', 'on');
  await page.goto('projects/');
  await expect(button(page), 'kept for the next page').toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('m');
  await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
  await still(page, 'm switches it off');
  // axe with the switch off (the page tests run it on)
  await page.evaluate(() => { for (const c of document.querySelectorAll('canvas.space')) c.style.display = 'none'; });
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
  await ctx.close();
});

test('motion switch: off means no slides in the deck; works where storage is refused; absent without JavaScript', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  await page.goto('');
  await expect(page.locator('.rows.deck')).toHaveCount(1);
  const slides = async () => {
    await page.keyboard.press('ArrowRight');
    const n = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);
    await page.waitForTimeout(400);
    return n;
  };
  expect(await slides(), 'motion on: the deck slides').toBeGreaterThan(0);
  await page.keyboard.press('m');
  expect(await slides(), 'motion off: it moves at once').toBe(0);
  await ctx.close();

  const refused = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  await refused.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } }));
  const p2 = await refused.newPage();
  await p2.goto('about/');
  const b = p2.getByRole('button', { name: 'Motion', exact: true });
  await expect(b).toHaveAttribute('aria-pressed', 'true');
  await b.click();
  await expect(b, 'switched for this page').toHaveAttribute('aria-pressed', 'false');
  await refused.close();

  const nojs = await browser.newContext({ javaScriptEnabled: false });
  const p3 = await nojs.newPage();
  for (const path of ['', 'about/']) {
    await p3.goto(path);
    await expect(p3.locator('footer button')).toHaveCount(0);
  }
  await nojs.close();
});

// LibreWolf, and Firefox with privacy.resistFingerprinting, round clocks to 16.7 ms and
// cap pages at 60 frames a second. An earlier version timed its own frames, read them as
// slow there and stopped the stars within seconds; the background must keep moving.
test('space background still moves after 60 s with privacy.resistFingerprinting (Firefox)', async ({ playwright, browserName }) => {
  test.skip(browserName !== 'firefox', 'a Firefox setting');
  test.setTimeout(120_000);
  const browser = await playwright.firefox.launch({ firefoxUserPrefs: { 'privacy.resistFingerprinting': true } });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  await page.goto('http://127.0.0.1:4173/about/');
  // the setting is on: performance.now() comes in steps of 1/60 s
  const steps = await page.evaluate(async () => {
    const t = [];
    for (let i = 0; i < 8; i++) { t.push(performance.now()); await new Promise((r) => setTimeout(r, 5)); }
    return t.map((x) => Math.abs(x / (1000 / 60) - Math.round(x / (1000 / 60))) < 1e-3);
  });
  expect(steps.every(Boolean), 'clocks are rounded to 1/60 s').toBe(true);
  await page.evaluate(() => { for (const el of document.body.children) if (!el.matches('canvas.space')) el.style.visibility = 'hidden'; });
  await page.waitForTimeout(60_000);
  const hole = page.locator('canvas.space.hole');
  const left = Math.floor((await hole.boundingBox()).x);
  const look = async () => ({ stars: await page.screenshot({ clip: { x: 0, y: 0, width: left, height: 768 } }), hole: await hole.screenshot() });
  const a = await look();
  await page.waitForTimeout(1000);
  const b = await look();
  expect(b.stars.equals(a.stars), 'the stars still fly after 60 s').toBe(false);
  expect(b.hole.equals(a.hole), 'the disk still turns after 60 s').toBe(false);
  await browser.close();
});

// Phones and docks cover the bottom of the screen, so on long pages the footer must
// end well above the viewport edge, and "Last updated <date>" must not split.
test('footer clears the bottom edge on long pages and keeps the date on one line', async ({ browser }) => {
  for (const [width, height] of [[320, 568], [360, 740], [390, 844], [1366, 768]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, isMobile: width < 800, hasTouch: width < 800 });
    const page = await ctx.newPage();
    for (const path of ['projects/', 'experiments/', 'projects/censface-cpp/']) {
      await page.goto(path);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const m = await page.evaluate(() => {
        const nw = document.createRange();
        nw.selectNodeContents(document.querySelector('footer .nw'));
        return {
          clear: innerHeight - document.querySelector('footer p').getBoundingClientRect().bottom,
          lines: new Set([...nw.getClientRects()].map((r) => Math.round(r.top))).size,
        };
      });
      expect(m.clear, `${path} at ${width}x${height}`).toBeGreaterThanOrEqual(60);
      expect(m.lines, `${path} at ${width}x${height}`).toBe(1);
    }
    await ctx.close();
  }
});

test('screenshots of representative pages (docs/screenshots)', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'one set of screenshots, from Chromium');
  fs.mkdirSync('docs/screenshots', { recursive: true });
  for (const name of ['home', 'category', 'detail', 'detail-images', 'experiments', 'research', 'resumes']) {
    for (const [label, width] of Object.entries(SHOTS)) {
      await page.setViewportSize({ width, height: label === 'mobile' ? 780 : 900 });
      await page.goto(PAGES[name]);
      // Lazy images load only near the viewport: scroll through, then wait for them.
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 50)); }
        await Promise.all([...document.images].map((img) => img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; })));
        window.scrollTo(0, 0);
      });
      // a full-page capture would freeze the sticky key bar mid-page; show it at the end instead
      await page.evaluate(() => { const k = document.querySelector('.keys'); if (k) k.style.position = 'static'; });
      await page.screenshot({ path: `docs/screenshots/${name}-${label}.png`, fullPage: true });
    }
  }
});

test('keyboard: skip link first, then title, then navigation in order', async ({ page }) => {
  await page.goto('');
  const order = [];
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    order.push(await page.evaluate(() => document.activeElement.textContent.trim()));
  }
  expect(order).toEqual(['Skip to content', 'xerf — KISP', 'Projects', 'Experiments', 'About', 'Resumes']);
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  expect(outline).not.toBe('none');
});

test('experiments filter narrows the list and is hidden without JavaScript', async ({ page, browser }) => {
  await page.goto('experiments/');
  const total = await page.locator('#list > li').count();
  await page.fill('#q', 'vulkan');
  await expect(page.locator('#list > li:visible')).toHaveCount(1);
  await expect(page.locator('#count')).toHaveText('1 entry');
  await page.fill('#q', '');
  await page.selectOption('#cat', 'ai');
  const ai = await page.locator('#list > li:visible').count();
  expect(ai).toBeGreaterThan(0);
  expect(ai).toBeLessThan(total);

  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const nojs = await ctx.newPage();
  await nojs.goto('http://127.0.0.1:4173/experiments/');
  await expect(nojs.locator('#filter')).toBeHidden();
  await expect(nojs.locator('#list > li:visible')).toHaveCount(total);
  await ctx.close();
});

test('filter controls are at least 16px on phones (iOS Safari zooms on smaller inputs)', async ({ page }) => {
  for (const width of [320, 360, 390, 414]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('experiments/');
    for (const id of ['#q', '#cat']) {
      const px = await page.locator(id).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      expect(px, `${id} at ${width}px`).toBeGreaterThanOrEqual(16);
    }
  }
});

test('resume and patent PDFs download as PDFs', async ({ page, request }) => {
  const links = [];
  for (const p of ['resumes/', 'research/']) {
    await page.goto(p);
    for (const href of await page.locator('a[href$=".pdf"]').evaluateAll((as) => as.map((a) => a.href))) links.push(href);
  }
  expect(links.length).toBe(6);
  for (const href of links) {
    const res = await request.get(href);
    expect(res.status(), href).toBe(200);
    expect(res.headers()['content-type'], href).toContain('application/pdf');
    expect((await res.body()).subarray(0, 5).toString(), href).toBe('%PDF-');
  }
});

test('homepage has the required wording and no introduction paragraph', async ({ page }) => {
  await page.goto('');
  await expect(page.locator('h1')).toHaveText('xerf — KISP');
  await expect(page.locator('h1 abbr')).toHaveAttribute('title', 'Keep It Secure, Performant');
  await expect(page.locator('nav.main')).toHaveText('Projects Experiments About Resumes');
  expect(await page.locator('main p').count()).toBe(0);
  // no pictures; the only canvases are the space background, which is decoration
  expect(await page.locator('img, video, canvas:not(.space)').count()).toBe(0);
  expect(await page.locator('canvas.space').evaluateAll((els) => els.map((el) => el.getAttribute('aria-hidden')))).toEqual(['true', 'true']);
});

// The homepage moves like the niri window manager: rows are workspaces, cards are
// columns, and each row remembers its focused card. On wide screens with a mouse it is
// a deck: the selected card sits large in the middle and the rows slide to bring the
// next card there. Reduced motion turns the slide off, so positions settle at once.
const deckBox = (page) => page.evaluate(() => {
  const c = document.querySelector('.card.sel').getBoundingClientRect();
  const others = [...document.querySelectorAll('.row.cur .card:not(.sel)')].map((n) => n.getBoundingClientRect().width);
  // offsets of the card's centre from the centre of the window
  return {
    dx: (c.left + c.right) / 2 - document.documentElement.clientWidth / 2,
    dy: (c.top + c.bottom) / 2 - innerHeight / 2,
    w: c.width, others: Math.max(...others),
  };
});
const focusedTitle = (page) => page.evaluate(() => document.activeElement.querySelector('.tt')?.textContent.trim());

test('homepage deck: opens on About in the centre; arrows and hjkl slide the next card into its place', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('');
  const pos = page.locator('.keys .pos');
  await expect(page.locator('.rows')).toHaveClass(/\bdeck\b/);
  await expect(page.locator('.card.sel .tt')).toHaveText('About');  // selected on load, not focused
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  await expect(pos).toHaveText('5 / 9');
  const home = await deckBox(page);
  expect(Math.abs(home.dx), 'About is at the centre of the window').toBeLessThan(2);
  expect(Math.abs(home.dy), 'About is at the centre of the window').toBeLessThan(2);
  expect(home.w, 'the centred card is the large one').toBeGreaterThan(home.others * 1.5);

  await page.keyboard.press('ArrowRight');
  expect(await focusedTitle(page)).toBe('GitHub');
  await page.keyboard.press('ArrowUp');                     // rows start on their middle card
  expect(await focusedTitle(page)).toBe('Slot Machine');
  await expect(pos).toHaveText('4 / 9');
  await page.keyboard.press('k');
  await page.keyboard.press('k');
  expect(await focusedTitle(page)).toBe('CPU Ray Tracer');
  for (let i = 0; i < 3; i++) await page.keyboard.press('l');
  expect(await focusedTitle(page)).toBe('learning-opengl');
  await page.keyboard.press('ArrowRight');                  // no wrap-around at the end of a row
  expect(await focusedTitle(page)).toBe('learning-opengl');
  const moved = await deckBox(page);
  expect(Math.abs(moved.dx), 'the centre stays put; the cards move').toBeLessThan(2);
  expect(Math.abs(moved.dy)).toBeLessThan(2);
  expect(moved.w).toBeGreaterThan(moved.others * 1.5);
  await page.keyboard.press('k');                           // Systems starts on its middle card
  expect(await focusedTitle(page)).toMatch(/^eos-oneplus-nord/);
  await page.keyboard.press('j');                           // and Graphics kept its 6th
  expect(await focusedTitle(page)).toBe('learning-opengl');
  await expect(page.locator('.row.cur h2')).toHaveText('02 / Graphics & GPU');
  expect(await page.evaluate(() => scrollY), 'the window does not scroll; the deck does').toBe(0);

  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/projects\/graphics\/#learning-opengl$/);
});

test('homepage deck: a click on a side card centres it, a click on the centred card opens it', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('');
  await page.locator('.rows .card', { hasText: 'Breast Cancer' }).click();   // in the row below About
  await expect(page.locator('.card.sel .tt')).toHaveText('Breast Cancer Classification');
  await expect(page.locator('.keys .pos')).toHaveText('6 / 9');
  expect(new URL(page.url()).pathname).toBe('/');
  expect(Math.abs((await deckBox(page)).dx)).toBeLessThan(2);
  await page.locator('.card.sel').click();
  await expect(page).toHaveURL(/projects\/ai\/#breast-cancer-classification$/);
});

test('homepage deck: Tab moves the deck too, without scrolling the window away from it', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('');
  await page.locator('.card').first().focus();
  const last = page.locator('.card').last();
  for (let i = 0; i < 60 && !(await last.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(last).toBeFocused();                         // Tab passes every card and row label
  await expect(page.locator('.card.sel')).toBeFocused();
  expect(await focusedTitle(page)).toBe('Multi-UAV Monitoring');
  await expect(page.locator('.keys .pos')).toHaveText('9 / 9');
  await expect.poll(() => page.evaluate(() => {
    const s = document.querySelector('.rows').getBoundingClientRect();
    return s.top >= 0 && s.bottom <= innerHeight;
  }), { message: 'the whole stage is in view' }).toBe(true);
  await page.evaluate(() => scrollTo(0, 0));
  const box = await deckBox(page);
  expect(Math.abs(box.dx)).toBeLessThan(2);
  expect(Math.abs(box.dy)).toBeLessThan(2);
});

test('homepage deck: the centred card has room for all its text at 1024, 1366 and 1920 px', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [width, height] of [[1024, 768], [1366, 768], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    await page.goto('');
    const clipped = await page.evaluate(() => {
      const out = [];
      for (const c of document.querySelectorAll('.rows .card')) {
        c.focus({ preventScroll: true });
        // the card, the box keys.js puts its text in, and each part of the text
        if ([c, ...c.querySelectorAll('.in, .in > *')].some((e) => e.scrollHeight > e.clientHeight + 1)) out.push(c.querySelector('.tt').textContent.trim());
      }
      return out;
    });
    expect(clipped, `${width}x${height}`).toEqual([]);
  }
});

// Narrower windows, and touch screens, keep the rows of sideways-scrolling strips.
test('homepage strips: below 64rem the rows scroll sideways and each row remembers its card', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto('');
  await expect(page.locator('.rows')).not.toHaveClass(/\bdeck\b/);
  await expect(page.locator('.card.sel .tt')).toHaveText('About');
  await expect(page.locator('.keys .pos')).toHaveText('5 / 9');
  for (const key of ['ArrowUp', 'ArrowUp', 'ArrowUp']) await page.keyboard.press(key);
  expect(await focusedTitle(page)).toBe('ChaCha20 GPU Encryption');  // strips start at the first card
  await expect(page.locator('.keys .pos')).toHaveText('2 / 9');
  for (let i = 0; i < 5; i++) await page.keyboard.press('l');        // to the 6th card, off-screen at first
  expect(await focusedTitle(page)).toBe('learning-opengl');
  await expect.poll(() => page.evaluate(() => {
    const c = document.activeElement.getBoundingClientRect();
    const s = document.activeElement.closest('.strip').getBoundingClientRect();
    return c.left >= s.left - 1 && c.right <= s.right + 1;
  }), { message: 'the strip scrolled the focused card into view' }).toBe(true);
  await page.keyboard.press('k');
  expect(await focusedTitle(page)).toMatch(/^censface-cpp/);
  await page.keyboard.press('j');
  expect(await focusedTitle(page)).toBe('learning-opengl');
});

// The browser shows a link's address in the bottom corner on hover and keyboard focus;
// keys.js sets the href aside then (the owner asked for no address there).
test('links: no address while pointed at or focused; clicks, middle and Ctrl clicks, right clicks and Enter still work', async ({ page, context }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('');
  const state = (sel) => page.locator(sel).evaluate((a) => ({ href: a.getAttribute('href'), aside: a.getAttribute('data-href'), role: a.getAttribute('role'), tab: a.getAttribute('tabindex'), cursor: getComputedStyle(a).cursor }));
  const about = '.rows .card.sel';
  const rest = { href: './about/', aside: null, role: null, tab: null, cursor: 'pointer' };
  const held = { href: null, aside: './about/', role: 'link', tab: '0', cursor: 'pointer' };
  expect(await state(about)).toEqual(rest);
  // whether a link had its href as focus or mouseover reached it: the moment Firefox
  // shows the address (Chromium looks later)
  await page.evaluate(() => {
    window.seen = [];
    for (const type of ['focus', 'mouseover']) {
      document.addEventListener(type, (e) => {
        const a = e.target.closest && e.target.closest('a');
        if (a) window.seen.push(`${type} ${a.textContent.trim().slice(0, 12)} ${a.hasAttribute('href') ? 'HREF' : 'none'}`);
      }, true);
    }
  });
  await page.locator(about).hover();
  expect(await state(about), 'pointed at').toEqual(held);
  await page.mouse.move(683, 880);                          // the key bar
  expect(await state(about), 'left').toEqual(rest);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator(about)).toBeFocused();
  expect(await state(about), 'focused from the keyboard').toEqual(held);
  await page.keyboard.press('ArrowRight');
  expect(await state('.rows .card:has(.tt:text-is("About"))'), 'focus moved on').toEqual(rest);
  await page.keyboard.press('ArrowLeft');
  const seen = await page.evaluate(() => window.seen);
  expect(seen.length).toBeGreaterThan(3);
  expect(seen.filter((x) => x.endsWith('HREF')), 'no href as focus or mouseover arrived').toEqual([]);

  // a right click finds the href back, for the menu's "open in new tab" and "copy link"
  await page.locator(about).click({ button: 'right' });
  expect((await state(about)).href).toBe('./about/');
  // middle and Ctrl clicks open a new tab, as usual
  for (const how of [{ button: 'middle' }, { modifiers: ['ControlOrMeta'] }]) {
    const tab = context.waitForEvent('page');
    await page.locator(about).click(how);
    await expect(await tab).toHaveURL(/\/about\/$/);
    expect(new URL(page.url()).pathname, 'this tab stays').toBe('/');
  }
  // a click from elsewhere (a screen reader's default action) while the href is aside
  await page.locator(about).hover();
  expect((await state(about)).href).toBe(null);
  await page.locator(about).dispatchEvent('click');
  await expect(page).toHaveURL(/\/about\/$/);

  // Tab: the link it reaches has no href by the time focus arrives
  await page.mouse.move(683, 880);
  const projects = 'nav.main a:text-is("Projects")';
  await page.evaluate(() => {
    window.seen = [];
    document.addEventListener('focus', (e) => { if (e.target.tagName === 'A') window.seen.push(`focus ${e.target.hasAttribute('href') ? 'HREF' : 'none'}`); }, true);
  });
  for (let i = 0; i < 5 && !(await page.locator(projects).evaluate((a) => a === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(page.locator(projects)).toBeFocused();
  expect(await page.evaluate(() => window.seen.filter((x) => x.startsWith('focus') && x.endsWith('HREF'))), 'Tab').toEqual([]);
  expect(await state(projects)).toMatchObject({ href: null, aside: '../projects/', role: 'link', tab: '0' });
  expect(await state('nav.main a:text-is("Experiments")'), 'the link left behind').toMatchObject({ href: '../experiments/', aside: null });
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/projects\/$/);

  // a link focused from elsewhere keeps its href until it loses focus (Firefox shows
  // the address as focus arrives and clears it on blur only from a link with an href)
  await page.locator('nav.main a', { hasText: 'About' }).focus();
  await page.locator('nav.main a', { hasText: 'About' }).hover();
  expect((await state('nav.main a:text-is("About")')).href).toBe('../about/');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/about\/$/);
});

test('homepage: Enter opens the card shown as selected (About) before any other key', async ({ page }) => {
  await page.goto('');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/about\/$/);
});

test('homepage: / searches the cards and Esc clears the search', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('');
  const total = await page.locator('.card').count();
  await page.keyboard.press('/');
  await expect(page.locator('#find')).toBeFocused();
  await page.keyboard.type('vulkan');
  await expect(page.locator('.card:visible')).toHaveCount(1);
  await expect(page.locator('.row:visible')).toHaveCount(1);
  await expect(page.locator('.keys output')).toHaveText('1 match');
  await page.keyboard.press('Enter');
  await expect(page.locator('.card:focus .tt')).toHaveText('learning-vulkan');
  await page.keyboard.press('Escape');
  await expect(page.locator('.card:visible')).toHaveCount(total);
  await expect(page.locator('#find')).toBeHidden();
});

test('key bar: absent without JavaScript, hidden on touch phones', async ({ browser }) => {
  const nojs = await browser.newContext({ javaScriptEnabled: false });
  const p1 = await nojs.newPage();
  await p1.goto('http://127.0.0.1:4173/');
  await expect(p1.locator('.keys')).toHaveCount(0);
  await expect(p1.locator('.card')).toHaveCount(32);
  await nojs.close();

  const phone = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
  const p2 = await phone.newPage();
  await p2.goto('http://127.0.0.1:4173/');
  await expect(p2.locator('.keys')).toBeHidden();
  // cards on a phone: one in view, and the next one peeks in at the edge
  const peek = await p2.locator('.row').nth(1).evaluate((row) => {
    const s = row.querySelector('.strip').getBoundingClientRect();
    const second = row.querySelectorAll('.card')[1].getBoundingClientRect();
    return second.left < s.right && second.right > s.right;
  });
  expect(peek).toBe(true);
  await phone.close();
});

test('card pages: arrows move between boxes, Esc goes up a level', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('projects/graphics/');
  const title = () => page.evaluate(() => document.activeElement.textContent.trim());
  await page.keyboard.press('ArrowDown');
  expect(await title()).toBe('ChaCha20 GPU Image Encryption');
  await page.keyboard.press('ArrowRight');
  expect(await title()).toBe('Ray Marcher (OpenGL fragment shader)');
  await page.keyboard.press('ArrowDown');
  expect(await title()).toBe('Ray Marcher (compute shader demo)');
  await page.keyboard.press('h');
  expect(await title()).toBe('learning-vulkan');
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/projects\/$/);
});

test('text pages: j and k scroll, G goes to the end, Esc goes up a level', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 700 });
  await page.goto('projects/xrivenixai/');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.keys .pos')).toHaveText('Top');
  await page.keyboard.press('j');
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
  await page.keyboard.press('Shift+G');
  await expect(page.locator('.keys .pos')).toHaveText('Bot');
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/projects\/mobile\/$/);
});

test('typing in the Experiments search is not captured by the keyboard shortcuts', async ({ page }) => {
  await page.goto('experiments/');
  await page.keyboard.press('/');
  await expect(page.locator('#q')).toBeFocused();
  await page.keyboard.type('hjkl/');
  await expect(page.locator('#q')).toHaveValue('hjkl/');
});

# Technical overview

Written 7 December 2026, after 8.0 and the fix that keeps the starfield running. It describes how the site is built and where its time goes, as the basis for an optimisation plan. Numbers are measured unless marked otherwise. Each says what it was measured with.

Updated 8 December 2026, after the smoothness work that plan led to. Sections 2, 4, 5, 6 and 8 describe the site as it is now. Sections 9–11 are kept as they were measured and weighed before it, with notes. Section 12 says what changed, what it bought and what could not be checked. Every step's numbers are in `docs/perf/results.md`.

`docs/PERFORMANCE_REPORT.md` dates from 31 October 2026, before the space background and the deck. Its sizes and scores are out of date.

## 1. What the site is

- **Static HTML, CSS and JavaScript.** No build step, framework, dependencies at runtime, web fonts, or third-party requests.
- **Hosting:** the repository root is the site, served by GitHub Pages (`.nojekyll`).
- **Pages:** 24 HTML pages. They share one stylesheet and two scripts. A third script is used on Experiments only.
- **Without JavaScript,** every page works: links, Tab order and scrolling are the browser's own. The scripts add the keyboard deck, the key bar, faster page opening and the space background.
- **Look:** black and white, the same whatever the system's light/dark setting (`color-scheme: dark`). The system monospace font is used.
- **Background:** behind every page is a moving ASCII picture, the "space background". ascii.rest's starfield flies out of an ASCII black hole. It is drawn on two canvases, in a Web Worker.

## 2. Files

```
/
├── index.html                      homepage: 7 rows of cards (a "deck" on wide screens), then "Recently updated"   15.0 KB (4.6 KB gzip)
├── 404.html                        not-found page; root-absolute links
├── about/index.html                About                                                      3.0 KB (1.3 KB gzip)
├── experiments/index.html          Experiments and Archive; the only page with filter.js      10.5 KB (3.2 KB gzip)
├── research/index.html             Research and publications
├── resumes/
│   ├── index.html                  Resumes page
│   ├── pdf/*.pdf                   5 resume PDFs (49–164 KB each)
│   ├── sources/*.typ               Typst sources for the PDFs
│   └── README.md
├── projects/
│   ├── index.html                  all projects, by category
│   ├── <category>/index.html       7 category pages: systems, graphics, mobile, games, ai, robotics, web
│   └── <slug>/index.html           9 project detail pages (some with images)
├── reaper/privacy/index.html       an app's privacy policy
├── assets/
│   ├── css/site.css                the only stylesheet, 686 lines                             28.5 KB (8.8 KB gzip)
│   ├── js/keys.js                  keys, deck, key bar, motion switch, links, navigation      37.4 KB (11.9 KB gzip)
│   ├── js/space.js                 the space background (also runs as its own worker)        28.2 KB (10.5 KB gzip)
│   ├── js/filter.js                Experiments filter                                          1.1 KB (0.6 KB gzip)
│   ├── images/*.webp               5 project images (5–58 KB), lazy-loaded
│   ├── documents/*.pdf             patent publication (364 KB)
│   └── favicon.svg
├── sitemap.xml, robots.txt, .nojekyll
├── scripts/
│   ├── check.mjs                   static checks: HTML validity, links, homepage counts, sitemap, private strings
│   ├── check-external-links.mjs    every external URL in pages and PDFs
│   ├── check-resumes.py            text checks on the resume PDFs
│   ├── build-resumes.sh            builds the 5 PDFs from Typst
│   └── perf.mjs                    repeatable CPU and frame measurements (docs/perf/README.md)
├── tests/site.spec.mjs             Playwright browser tests (47, run in Chromium and in Firefox)
├── playwright.config.mjs           serves the repo on 127.0.0.1:4173 for the tests
├── package.json                    dev tools only: @playwright/test, @axe-core/playwright, html-validate
├── .htmlvalidate.json
└── docs/
    ├── ARCHITECTURE.md             this file
    ├── CONTENT_DECISIONS.md        what was decided and why (colours, background, links, …)
    ├── PERFORMANCE_REPORT.md       Lighthouse run of 31 Oct 2026 (out of date)
    ├── PROJECT_AUDIT.md, RESUME_KEYWORD_MATRIX.md
    ├── perf/                       baseline.md, results.md (each step, before and after), README.md
    └── screenshots/*.png           taken by the browser tests on every run
```

Git-ignored and never published: `Text File.txt` (private notes) and `.private-patterns` (strings `check.mjs` must never find in published files).

## 3. How a page loads

Every page has the same `<head>`, in this order:

1. `<meta http-equiv="Content-Security-Policy">`:
   `default-src 'none'; style-src 'self'; script-src 'self' 'inline-speculation-rules'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'`.
   It is a meta tag because GitHub Pages cannot set headers. The worker is allowed by `script-src 'self'`, since `worker-src` falls back to it.
2. `<meta name="color-scheme" content="dark">`. Without it, Android browsers that darken light pages darkened the text but not the canvas, and text was unreadable on phones.
3. Title, description, canonical and Open Graph tags.
4. `<link rel="stylesheet" href="…/assets/css/site.css">`. It blocks rendering: nothing shows until it has loaded.
5. `<script src="…/assets/js/keys.js" defer>`, then `<script src="…/assets/js/space.js" defer>`. They run in that order after the HTML is parsed.

On a load:

1. **HTML:** 1–5 KB gzip.
2. **Stylesheet:** 8 KB gzip. First paint follows it.
3. **`keys.js` runs.** It works out the page type from the DOM:
   - `.rows` means the homepage;
   - `main .entries` means a card page;
   - anything else is a text page.

   It then attaches its listeners and, on the homepage, lays out the deck.
4. **`space.js` runs on the page.** It creates two `<canvas class="space">` elements at the start of `<body>` and starts a Worker from its own URL. That URL is already in the HTTP cache, but it is parsed a second time. It hands both canvases to the worker with `transferControlToOffscreen()`, then posts the geometry and colours.
5. **The worker** builds its glyph atlases, draws the first frame, and starts the animation.

**Caching and network:**
- GitHub Pages sends `cache-control: max-age=600` and an ETag. Files are fresh for 10 minutes, then revalidated.
- LibreWolf turns the disk cache off by default (`browser.cache.disk.enable = false`) and keeps a memory cache only.
- Time to first byte from GitHub Pages, measured 7 Dec 2026 from the owner's connection: 0.14–0.25 s. Earlier in the day it was 0.5–0.67 s.

## 4. `assets/css/site.css`

| Lines | Section |
|---|---|
| 1–77 | Tokens in `:root`: `--bg #000`, `--fg #fff`, greys `#b3b3b3` / `#949494`, `--glass` (60% black card fill over the background), `--art #6c6c6c` (the brightest glyph). Base type, links. |
| 78–92 | The black-and-white swap: the selected card and focused boxes invert to black on white. |
| 93–133 | The space canvases: `position: fixed; z-index: -1; width: 100vw; height: 100lvh; pointer-events: none`. Hidden in print and with forced colours. Print: black on white. |
| 134–172 | Page width, header, navigation. |
| 173–302 | Homepage rows. Below 64rem they are sideways-scrolling strips with scroll snapping. 2 or 3 cards in view, depending on width. |
| 303–508 | The **deck** (see below). |
| 509–551 | Card grids on other pages (`.entries`), badges, directory list. |
| 552–615 | Project and record pages; the Experiments filter, with its space reserved so nothing shifts. |
| 616–686 | Footer and its motion switch (added by `keys.js`); the key bar (`position: sticky`, added by `keys.js`); touch-screen sizes; motion off and reduced motion. |

**The deck** is used on screens at least 64rem wide with `(hover: hover) and (pointer: fine)`. Since 8 December a move animates only `transform`, `translate` and `opacity`:
- **The stage.** The rows become a stage of fixed height, `--sh`, with `contain: strict`. Every card keeps a fixed slot, `--cw × --ch`.
- **The selected card.** It is drawn over its slot at `--bw × --bh`. Its neighbours make room with `translate`.
- **Positions.** The rows' `transform` and the strips' `transform` are pixel values that `keys.js` writes from measurements taken once per resize. Each is written only when it changes, so a move restyles only the elements that move.
- **The card's growth is a FLIP.** The selected card is laid out at its final size, then animated from the small size with `scale()`. Its text gets the inverse scale, so it does not stretch. A white `::before` fades out over it. The last card shrinks the same way.
- **The fades at the top and bottom** are two gradient overlays (`::before`, `::after`) in the page colour. Row labels sit over the cards with a `linear-gradient` background, so cards slide under them.
- **Slots and rows** have `contain: size layout style`, so a change inside one does not lay out the others.
- With motion off (section 5), nothing slides.

**Before 8 December** (as measured in sections 9–10): every position was a `calc()` of custom properties on the stage (`--i`, `--m`, `--top`, `--need`), so each move restyled every card. Measurements were read on every move.
- **What a move animated,** for `--move: 0.2s cubic-bezier(0.2, 0.8, 0.2, 1)`:
  - `.row`: `transform` (vertical slide) **and `height`** (the current row grows to `--bh`);
  - `.strip`: `transform` (horizontal slide);
  - `.strip > li`: **`flex-basis` and `height`** (the selected card grows from `--cw × --ch` to `--bw × --bh`);
  - `.card`: `background-color`, plus `border-color` over 0.12 s;
  - the selected card's description fades in: `opacity`, 0.15 s after a 0.05 s delay.
- The stage has a **`mask-image: linear-gradient(...)`** over its whole area, which fades the rows out at the top and bottom.
- Row labels sit over the cards with a `linear-gradient` background, so cards slide under them.
- `transform` and `opacity` can be animated by the compositor alone. `height` and `flex-basis` make the page lay out again on every frame of the slide, on the page's main thread. `background-color` repaints. The mask makes the browser draw the stage into its own layer and mask it whenever anything inside changes.

## 5. `assets/js/keys.js` (806 lines, every page)

| Lines | Part | What runs, and when |
|---|---|---|
| 1–26 | Setup | The key map in a comment. |
| 27–90 | Motion switch | One switch for the space background, the deck's slides and smooth scrolling: "Motion on / off" at the end of the footer line, and `m`. It starts off where reduced motion is asked for and on elsewhere; a choice made with it wins over either, is kept in localStorage (in try/catch) and reaches other tabs through the `storage` event. The state is `data-motion="on"` or `"off"` on `<html>`, set before `space.js` runs; a change fires `motionchange`. |
| 91–168 | Key bar | Works out the page mode (home, cards or text), then builds a sticky bar of key hints at the bottom. Hidden on touch phones. |
| 169–279 | No address in the corner | Browsers show a link's URL in the corner on hover or focus, and the owner asked for it gone. On `pointerover` and `pointermove` (every mouse move, though it returns at once when not over a link), and before keyboard focus, a link's `href` moves to `data-href`, with `role="link" tabindex="0"`. It comes back on click, middle click, the context menu, Enter and pointer-out. Each swap is four attribute changes, so the link is restyled. |
| 280–362 | Instant navigation | **Chromium:** speculation rules prerender a site page 200 ms after the pointer rests on its link, and the browser's own "moderate" rule covers links that keep their href (touch). A keyboard-selected link is prefetched after 150 ms. **Firefox and LibreWolf** have no speculation rules, so on hover (after 65 ms), touch or keyboard selection they `fetch()` the page, the stylesheet and both scripts at low priority, at most once per URL per 5 minutes. That only warms the HTTP cache. The page is still parsed, styled and painted after the click. |
| 363–685 | Homepage | Rows, the remembered card for each row, and `/` search. `measure()` reads the stage, slot and card sizes once per resize, through a `.measure` class that lays every card out at the large size at once. `layout()` writes pixel transforms from those numbers, each only when it changes, and reads nothing. `flip()` animates the selected card's size with the Web Animations API. A move focuses the card first, then changes classes, so `focus()` does not force a layout. It also sends `deckmove`, so the background holds its frames for the slide. |
| 686–726 | Card pages | Arrow keys move between boxes by their on-screen position. |
| 727–743 | Text pages | The key bar shows the scroll position (Top, 42%, Bot): one `textContent` write per animation frame while scrolling. |
| 744–806 | Keys | One `keydown` handler for everything. Keys typed in form fields or with modifiers are left alone. |

## 6. `assets/js/space.js` (589 lines, every page)

The same file runs in two places: on the page, and as the worker (`typeof document === 'undefined'`).

**On the page** (lines 425–589):
- Creates the canvases:
  - `canvas.space` (the stars) fills the window: `100vw × 100lvh`, at one canvas pixel per CSS pixel at most (`STARS_RATIO`). The browser scales it up to the screen. Before 8 December it was at the device pixel ratio, capped at 2. Measured, that cost a third more, and a ratio of 0.5 cost more still, as scaling up three times is dear for a software compositor;
  - `canvas.space.hole` (the black hole) is a small canvas placed over the black hole's box, at the device pixel ratio, capped at 2, so its fine glyphs stay sharp.
- Measures the font and reads `--bg` and `--art` from CSS.
- Works out the geometry:
  - **The black hole's centre:** 81% across and 52% down on wide screens, 66% and 72% on narrow ones.
  - **The black hole's size** follows the window.
  - **Cells:** the hole's 9 px glyphs, the stars' 13 px (wide), 11 px or 9 px glyphs. Star cells are twice as tall as wide.
- Posts the geometry to the worker. On resize, waits 120 ms first.
- Sends `run: false` when the tab is hidden or motion is off: `data-motion` on `<html>`, from the switch in `keys.js`. Without `keys.js`, reduced motion.
- **Holds** (since 8 December). While the page moves, it sends `hold: 300`, and the worker draws no frames until 300 ms after the last hold. It is sent at most every 100 ms. Two things trigger it:
  - a `scroll` event anywhere: a capture listener on the document hears every scroller;
  - `deckmove` from `keys.js`.

  The picture follows the clock, so it carries on from where it would be.
- **Quality** (since 8 December, lines 461–520). The worker counts the frames it draws against those due, over windows of 2.5 s or more of drawing time, and reports the share. No single frame's timing is read, so coarse clocks do not matter.
  - **Going down:** two windows in a row under 85% go down one level.
  - **Going back up:** twelve full ones, about half a minute, go back up. A level that fails again within a minute of going up waits twice as long next time.
  - **The levels:**
    - 0: as designed;
    - 1: the black hole at one canvas pixel per CSS pixel (skipped on 1× screens);
    - 2: 12 frames a second;
    - 3: 10;
    - 4, the floor: 8 frames a second with 60% of the stars.
  - **Memory:** the level is kept in sessionStorage, so each page starts where the last left off. localStorage `space-level` fixes it, for `perf.mjs --level` and the tests.
- **Fallback:** if `transferControlToOffscreen` or Worker is missing, or the worker fails, everything below runs on the page instead. Older Safari, for example.

**In the worker** (lines 60–424):

- **The starfield** (lines 100–160) is ported from ascii.rest (MIT; the notice is in the file).
  - The star count is 30% of ascii.rest's density, scaled to the window's cells: at 1920×1080 that is about 190 stars.
  - The stars move at 0.6 of ascii.rest's speed, and their streaks are about half as long.
  - Each frame, each star's position is a function of the clock. The star is drawn as a streak of glyphs (` .+*-|/\`) from its tail to its head.
  - Stars never enter the black hole's cells.
- **Drawing** (lines 194–340). Glyphs are pre-drawn once into two atlases (small offscreen canvases); after that, drawing is only `drawImage` copies:
  - **Stars:** each frame, the glyph grid is recomputed, compared with what is on screen, and only the cells that changed are copied from the atlas.
  - **Black hole:** about 12 greys × 10 glyphs. Each cell's brightness comes from the photon ring, the halo and a turning disk (noise per band). Only changed cells are cleared and redrawn.
- **The animation** (lines 341–401):
  - **Wake-up:** a timer wakes the worker on a fixed beat, 66.7 ms at 15 frames a second (`FPS`; 20 before 8 December), or slower at a lower quality level. Each frame is drawn in the worker's `requestAnimationFrame`. The black hole is drawn every other frame (7.5 a second).
  - **Why 15:** every frame repaints nearly the whole window, as the stars are all over it, so the background's cost follows its frame rate. 15 brought idle Chromium at 2560×1440@1.5 from 20–25% of a core to 16–18%.
  - **Late frames:** a late frame makes the next one come sooner, and falling a whole frame behind restarts the beat.
  - **Stopping:** never, while the tab is visible.
  - **The clock** is `Date.now()` modulo a day, so the picture is the same on every page and does not jump when another page opens.

**What one frame did** before 8 December, with the star canvas at the device pixel ratio. Measured in Playwright's Chromium, drawing on the page with OffscreenCanvas disabled so calls could be counted, on About, 5 s:

| Window | Star canvas | Hole canvas | `drawImage` calls per frame | Time per frame |
|---|---|---|---|---|
| 1920×1080, ratio 1 | 1920×1080 (2.07 Mpx) | 915×528 | avg 571, max 887 | avg 1.65 ms, p95 3.6 ms |
| 1707×960, ratio 1.5 (a 2560×1440 screen at 150%) | 2561×1440 (3.69 Mpx) | 1232×702 | avg 394, max 627 | avg 2.14 ms, p95 3.6 ms |
| 392×751, ratio 2.75 (a phone) | 784×1502 (1.18 Mpx) | 638×368 | avg 52, max 91 | avg 0.52 ms, p95 0.9 ms |

**The bug fixed on 7 December.**
- **What 8.0 did:** it timed its frames. When 20 frames averaged over 4 ms, it slowed down 1.5×, and below 6 a second it stopped for good.
- **What went wrong in LibreWolf:**
  - LibreWolf rounds `performance.now()` to 16.7 ms steps (resist fingerprinting), so a 2 ms frame measured as either 0 or 16.7 ms.
  - Averages over 4 ms came often, so the stars slowed, stuttered and stopped.
  - Measured in headless LibreWolf at 1920×1080: the stars were still 11 s after load.
  - With the fixed beat they are still moving at 90 s.

## 7. `assets/js/filter.js`

Experiments page only. A text box and a category select filter the list. Its space is reserved in CSS, so it causes no layout shift.

## 8. Checks and tests

- `node scripts/check.mjs` checks:
  - HTML validity (html-validate);
  - every internal link and anchor;
  - that the homepage row counts and card descriptions match the category pages;
  - the sitemap;
  - no private strings.
- `npx playwright test` runs 47 tests in **Chromium and in Firefox** (94 in all; 2 apply to one engine only and are skipped in the other):
  - no sideways overflow from 320 to 1920 px;
  - axe with the system set to light and to dark, and with motion off;
  - keyboard order;
  - deck behaviour;
  - link handling;
  - the filter;
  - PDF downloads;
  - the space background: in a worker, moving, still with reduced motion, not printed;
  - the background held while the page scrolls and moving again after;
  - the quality levels (stepping down, the floor still moving, stepping back up, kept between pages);
  - still moving after 60 s with `privacy.resistFingerprinting` (Firefox);
  - the motion switch:
    - on every page, off by default with reduced motion, kept between pages and tabs;
    - with motion off, the deck does not slide;
    - it works where storage is refused;
    - it is absent without JavaScript.
- `node scripts/perf.mjs` measures CPU and dropped frames (docs/perf/README.md).
- **Not covered:**
  - real-GPU frame timing;
  - 120 Hz screens;
  - phones. Headless browsers run at 60 Hz, composite in software and run on this laptop's CPU.

## 9. Measured costs (before 8 December)

These are the costs that led to the smoothness work. For the current numbers see section 12 and `docs/perf/results.md`.

All in headless browsers on the development laptop (Intel Core i5-13450HX, Linux). **Headless browsers draw and composite in software, with no GPU.** These numbers show how cost scales, not what a GPU-composited desktop browser pays.

**CPU, all browser processes, About page, idle** (Playwright's Chromium, 4 s per window size, two runs):

| Window | With the background | Without it |
|---|---|---|
| 1920×1080, ratio 1 | 21–22% of a core | 0% |
| 2560×1440, ratio 1.5 | 62–67% of a core | 0% |

**The homepage deck, 8 moves in 4 s** (same browser):

| Window | With the background | Without it |
|---|---|---|
| 1920×1080 | 61–62% CPU, 0 frames over 20 ms | 44% CPU, 0 slow frames |
| 2560×1440 at 1.5 | 98% CPU, 6–18 of about 240 frames over 20 ms | 45–47% CPU, 0 slow frames |

The larger screen draws fewer cells per frame (394 against 571), yet costs three times the CPU. So the cost follows the canvas's pixel count × frames per second, not the drawing work. Each new frame of the full-window canvas has to be copied and composited whole.

**LibreWolf, headless, its own defaults** (resist fingerprinting on), About page, 1920×1080, 10 s after 20 s of settling:

| | With the background | Without it |
|---|---|---|
| CPU | 57–69% of a core | 25–29% of a core |

The background costs about 30–40% of a core. The baseline is high because LibreWolf's built-in blocker and its other background work keep running.

**Main thread** (Chromium, About, 1920×1080, CDP `Performance.getMetrics`):
- 6.0 drew the starfield on the page: 124–143 ms of main-thread work per second.
- 8.0 draws it in the worker: about 0.8 ms per second.
- On the test phone (Chromium 153), about 4 ms per second, against 1 ms per second without the background.

**Transfer for a first visit to About:**
- HTML 1.3 KB, CSS 8.0 KB, `keys.js` 8.1 KB and `space.js` 7.9 KB (gzip): about 25 KB in 4 requests.
- The worker reuses the `space.js` download.

## 10. Why Chrome feels smooth and LibreWolf does not

Each item says whether it was verified.

1. **LibreWolf caps every page at 60 frames a second. (Verified as Firefox behaviour; LibreWolf turns it on.)**
   - With `privacy.resistFingerprinting` on, which LibreWolf does by default, Firefox renders at 60 fps whatever the screen.
   - Mozilla bug [1774247](https://bugzilla.mozilla.org/show_bug.cgi?id=1774247) reports it, and [1897251](https://bugzilla.mozilla.org/show_bug.cgi?id=1897251) asks for a way out. `layout.frame_rate` is ignored while it is on.
   - On the owner's 120 Hz laptop screen, Chrome draws scrolling, the deck slide and hover changes at 120 fps, and LibreWolf at 60.
   - The site cannot change this.
2. **Clocks rounded to 16.7 ms. (Verified.)** This broke 8.0's self-timing loop, and the stars slowed and stopped. Fixed; see section 6.
3. **No prerendering. (By design: Firefox has no speculation rules.)**
   - In Chrome, a page under the pointer for 200 ms is loaded, styled, painted and has its scripts run in the background, so the click shows it at once.
   - In LibreWolf, the click starts a real load: the HTML from cache or network, then the stylesheet, scripts, layout and paint. Then a new worker starts and the background is drawn from scratch.
4. **Canvas drawing path. (Not verified on this machine.)**
   - Chrome draws 2D canvases on the GPU.
   - Firefox on Linux may draw a 2D canvas in software and upload all of it to the GPU on every frame: 8 MB per frame at 1920×1080.
   - To check, look at LibreWolf's `about:support`, Graphics section: "Compositing" (WebRender, or WebRender (Software)) and the canvas acceleration rows.
5. **The deck animates layout, under a mask. (Not measured in Firefox. Fixed 8 December; see section 4.)**
   - `height` and `flex-basis` transitions make the browser lay out the page on every frame of a slide, and the `mask-image` re-masks the whole stage.
   - At 120 Hz on a fast CPU, Chrome absorbs this. Capped at 60 Hz, with the canvas also being composited, it shows more.

## 11. Options to weigh

These are levers, with what each costs. They are not a plan. What became of each is in section 12.

**Space background**

| Option | Effect | Cost |
|---|---|---|
| Draw the star canvas at a lower resolution, scaled up by CSS: ratio 1, or 0.5 with `image-rendering: pixelated` | 2.25–9× fewer pixels to copy and composite per frame on a 150% screen | Glyphs softer or blockier |
| Lower star frame rate: 15 or 12 fps | Proportionally less | Motion choppier; it is already 20 |
| Raise it to 30 fps | Smoother stars | 1.5× the cost above |
| Pause while the deck slides or the page scrolls | Frees the compositor when smoothness matters most | Stars freeze briefly |
| Make the star canvas smaller: only the band around the black hole, the rest still | Fewer pixels | Stars no longer cross the whole window |
| Move stars as elements animated by CSS `transform` (compositor only: no canvas, no per-frame JavaScript) | Probably the cheapest per frame in both engines | A rewrite. Stars move smoothly instead of snapping to the character grid. About 190 elements |
| WebGL instead of 2D canvas | GPU drawing in Firefox too | More code; WebGL may be off in hardened browsers, so the 2D path stays as a fallback |

**Deck**

| Option | Effect | Cost |
|---|---|---|
| Animate only `transform` and `opacity`: grow the selected card with `scale` from its final size (FLIP), or cross-fade two boxes | No layout per frame | Text inside a scaled box scales too, so it needs care |
| Replace the stage's `mask-image` with two gradient overlays at the top and bottom | No masking pass | Overlays must match the background (it is black, so easy) |
| `contain: layout paint` on rows and cards; `will-change: transform` on strips while moving | Smaller layout and paint areas | Little |
| Read `--top` and `--need` once per resize, not on every move | Removes a forced layout before each slide | Little |

**Navigation in Firefox and LibreWolf**

| Option | Effect | Cost |
|---|---|---|
| Inline the critical CSS in each page | One fewer round trip before first paint | Every page grows by up to 8 KB gzip, and the CSS stops being shared |
| A service worker that keeps the site's files | Instant repeat visits offline and online | Risk of serving old files after a deploy, unless versioned carefully (rejected once for that reason) |
| Cross-document View Transitions | Smooth hand-over between pages in browsers that support them | Does not make loading faster |

**Testing**
- Add a Firefox project to `playwright.config.mjs` (`npx playwright install firefox`).
- Add a test that the background is still moving after 30 s, with resist fingerprinting's coarse clocks simulated or a LibreWolf binary.

## 12. How things were measured

- **Chromium:**
  - Playwright scripts reading CDP `Performance.getMetrics` for main-thread time;
  - `/proc/<pid>/stat` for CPU of the whole process tree;
  - a wrapped `requestAnimationFrame` for frame gaps;
  - a wrapped `drawImage` to count calls (with `transferControlToOffscreen` deleted, so the drawing happens on the page).
- **LibreWolf and Firefox:**
  - the browser binary run `--headless --no-remote` with a throwaway profile and `--remote-debugging-port`, driven over WebDriver BiDi from Node's built-in WebSocket;
  - screenshots compared over time to see if the picture moves;
  - CPU from `/proc`.
- **Phone:**
  - the phone's Chromium-based browser over `adb forward tcp:9333 localabstract:chrome_devtools_remote`, with `adb reverse tcp:8000 tcp:8000` so it reaches the local server;
  - pages opened in new tabs through CDP;
  - the real screen captured with `adb exec-out screencap -p`.

## 12. The smoothness work (8 December 2026)

**The brief:**
- Smooth on 60 and 120 Hz screens, in Chrome and in Firefox/LibreWolf (resistFingerprinting included), at pixel ratios 1 to 2+, and on weak laptops and phones.
- Static, with no framework and no user-agent sniffing.
- The CSP unchanged, everything working without JavaScript, and the look kept.

Each step was measured before and after with `scripts/perf.mjs` and committed on its own. A step that did not improve its numbers was reverted. The numbers below are 2560×1440@1.5 unless marked. "E-cores" means the browsers were pinned to this laptop's 4 efficiency cores, standing in for a weak laptop. The full tables are in `docs/perf/results.md`.

| Change | Measured effect | Visual cost |
|---|---|---|
| **Deck: only `transform`, `translate` and `opacity` animate.** FLIP for the card's growth, gradient overlays instead of the mask, containment, measured once per resize. | Chromium deck main thread 44–46 → 30–31 ms/s (4×: 105–111 → 58.5); paint over 8 moves 43.8 → 9.4 ms. Firefox 4× drops 20–23 → 11–13. Chromium E-core drops 42–43 → 6–25. | A growing or shrinking card's 1 px border scales with it for 0.2 s. Border brightness changes at once on a row change. The stage's top and bottom fades also darken the stars behind. At rest, within a pixel of before. |
| **Stars' canvas at 1 canvas pixel per CSS pixel** at most (was the device ratio) | Idle Chromium 35–39% → 22–25% (E-cores 61% → 30–33%). Firefox 31–38% → 23–28%. resistFingerprinting 1920×1080: 47–55% → 31–32%. Chromium E-core deck drops → 0. | Stars slightly softer on screens sharper than 1×. Unchanged on 1× screens. Ratio 0.5 was tried, shown and measured costlier, so it was not used. |
| **No star frames while the page scrolls or the deck slides** | Firefox 4× scroll drops 2–3 → 0 (E-cores 15–18 → 2). Chromium scroll CPU down a third. | The stars stand still during a scroll or a slide and carry on 0.2–0.3 s after. |
| **Adaptive quality,** from frames drawn against frames due over windows of 2.5 s or more | Changes nothing where the device keeps up: level 0 in every normal run, resistFingerprinting included. A starved Firefox (1/24 of a core) stepped down to the floor in 43 s and kept moving (measured with the 20 fps ladder). Each level costs less than the one above. Idle on the E-cores, Chromium, levels 0–4: 21.9, 17.4, 15, 11.8–12.2 and 8.6–9.6%. | Only where frames go missing: a softer black hole, then 12, 10 and 8 frames a second, the last with 60% of the stars. |
| **Motion switch** in every footer, and `m` | With motion off: idle 0–2%, and the deck moves at once. | A fifth item on the footer line. |
| **Stars at 15 frames a second** (was 20) | Idle Chromium 20–25% → 16–18% (interleaved runs). Firefox 22–23% → 16.5–17%. Chromium E-cores 28–30% → 23%. | Fast stars near the edges jump a little further each frame. |

**Tried and dropped** (measured; see results.md):
- the stars' canvas at ratio 0.5: costlier, as a software compositor scales up three times;
- WebGL for the stars: 2–3× the cost in headless Chromium, which runs WebGL on a software GL, and headless Firefox has no WebGL;
- `desynchronized` canvases: no change;
- the black hole on every third frame: no change;
- fewer rows on screen, and no FLIP: neither lowered Firefox's deck drops.

DOM stars were not built, by reasoning rather than measurement:
- The page's own work would grow. 400–600 cells change each frame, and that work would move to the page's thread.
- The compositing cost would stay. In Chromium, which composites only what changed, the change would still span the window: it merges it into one rectangle (measured above with a canvas). Firefox recomposites the whole canvas on every commit (also measured), but how it would treat moving elements was not measured.

**Against the targets** (2560×1440@1.5, 4× slowdown, all cores):

| Target | Before | Now |
|---|---|---|
| Deck: no frames over 20 ms in 8 moves | Chromium 0, Firefox 20–23 | Chromium 0; **Firefox 9–10, not met** |
| Idle background under 20% of a core in headless Chromium (no slowdown) | 35–39% | 16.3–17.3% (1920×1080: 15.7–16.7%); E-cores 23–26%, from 61% |
| Scrolling a text page: no frames over 20 ms | Chromium 0, Firefox 1–3 | Chromium 0, Firefox 0 (E-cores 1–3, from 17) |
| Background still moving after 60 s with resistFingerprinting | yes | yes (test) |

**Phones and other ratios.** A phone, 392×751@2.75 (all cores):
- Idle: Chromium 13.1–14.6% → 5.2–6.4%, Firefox 15.6–18.3% → 8.3–8.7%.
- Scrolling a text page: Chromium 28.7–30.5% → 10.8–11.3%, Firefox 42.8–48.3% → 21.8–24.8%.
- No frames over 20 ms at 1×, and at most 1 at 4×.

resistFingerprinting tells pages the ratio is 2. Idle there: 1920×1080, 47–55% → 19.3–22.6%; 2560×1440, 33.5–36.8% → 11.6–13.8%.

**The Firefox deck at 4×.** The page itself costs this, not the background:
- Firefox drops 5–6 frames even with the background blocked. Before the work, with it blocked, it dropped 6–7.
- Each move costs Firefox's main thread about 20 ms of CPU, spread over the move and its slide.
- The 4× setting for Firefox is a cgroup quota of a quarter core, given in 10 ms periods. Any burst over 2.5 ms waits for the next period.
- Nothing tried on the page side changed it (results.md, step 7). At 1× Firefox drops none.

**Not verified here, and how to check in a minute or two:**
- **Real 120 Hz screens and real GPUs.** Every number above comes from headless browsers, which composite in software at 60 Hz. With a GPU the compositing share mostly disappears. To check in Chrome:
  1. Open DevTools › More tools › Rendering and turn on "Frame Rendering Stats".
  2. On the homepage, hold → for a few seconds, then ↓. The frame rate should stay at the screen's rate, 120 on a 120 Hz screen.
  3. Open About and leave it idle. The browser's task manager (Shift+Esc) should show the tab's CPU low and steady.
- **LibreWolf.** It renders at 60 Hz whatever the screen; that cannot be changed from a page.
  1. In `about:support`, check that Compositing says WebRender (not Software).
  2. In `about:processes`, idle About should sit at a few percent of a core.
  3. Hold → on the homepage and watch for stutter.
- **Phones.** On a mid-range Android phone in Chrome:
  1. Open About and scroll for a few seconds. The stars should pause while it moves and carry on after.
  2. Check the footer switch: "Motion off" should stop the stars at once.
  3. In remote debugging (`chrome://inspect`), the Performance panel shows dropped frames, and `sessionStorage.getItem('space-level')` in the console shows whether it stepped down.
- **The adaptive levels on a slow device.** In the console, `sessionStorage.getItem('space-level')` gives 0–4, and 0 is as designed. `localStorage.setItem('space-level', '2')` fixes a level, to compare by eye; `localStorage.removeItem('space-level')` returns it to adapting.

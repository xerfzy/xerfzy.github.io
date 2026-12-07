# Technical overview

Written 7 December 2026, after 8.0 and the fix that keeps the starfield running. It describes how the site is built and where its time goes, as the basis for an optimisation plan. Numbers are measured unless marked otherwise. Each says what it was measured with.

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
│   ├── css/site.css                the only stylesheet, 609 lines                             25.6 KB (8.0 KB gzip)
│   ├── js/keys.js                  keys, deck, key bar, link handling, instant navigation     25.7 KB (8.1 KB gzip)
│   ├── js/space.js                 the space background (also runs as its own worker)        20.9 KB (7.9 KB gzip)
│   ├── js/filter.js                Experiments filter                                          1.1 KB (0.6 KB gzip)
│   ├── images/*.webp               5 project images (5–58 KB), lazy-loaded
│   ├── documents/*.pdf             patent publication (364 KB)
│   └── favicon.svg
├── sitemap.xml, robots.txt, .nojekyll
├── scripts/
│   ├── check.mjs                   static checks: HTML validity, links, homepage counts, sitemap, private strings
│   ├── check-external-links.mjs    every external URL in pages and PDFs
│   ├── check-resumes.py            text checks on the resume PDFs
│   └── build-resumes.sh            builds the 5 PDFs from Typst
├── tests/site.spec.mjs             Playwright browser tests (42 tests, Chromium only)
├── playwright.config.mjs           serves the repo on 127.0.0.1:4173 for the tests
├── package.json                    dev tools only: @playwright/test, @axe-core/playwright, html-validate
├── .htmlvalidate.json
└── docs/
    ├── ARCHITECTURE.md             this file
    ├── CONTENT_DECISIONS.md        what was decided and why (colours, background, links, …)
    ├── PERFORMANCE_REPORT.md       Lighthouse run of 31 Oct 2026 (out of date)
    ├── PROJECT_AUDIT.md, RESUME_KEYWORD_MATRIX.md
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
| 93–111 | The space canvases: `position: fixed; z-index: -1; width: 100vw; height: 100lvh; pointer-events: none`. Hidden in print and with forced colours. |
| 112–130 | Print: black on white. |
| 131–172 | Page width, header, navigation. |
| 173–302 | Homepage rows. Below 64rem they are sideways-scrolling strips with scroll snapping. 2 or 3 cards in view, depending on width. |
| 303–449 | The **deck** (see below). |
| 450–492 | Card grids on other pages (`.entries`), badges, directory list. |
| 493–556 | Project and record pages; the Experiments filter, with its space reserved so nothing shifts. |
| 557–609 | Footer; the key bar (`position: sticky`, added by `keys.js`); touch-screen sizes; reduced motion. |

**The deck** is used on screens at least 64rem wide with `(hover: hover) and (pointer: fine)`.
- The rows become a stage of fixed height, `--sh`.
- `keys.js` sets the custom properties `--i` (the current row), `--m` (each row's remembered card), `--top` (the stage's offset) and `--need` (the centred card's text height). Every position is a `calc()` of those.
- **What a move animates,** for `--move: 0.2s cubic-bezier(0.2, 0.8, 0.2, 1)`:
  - `.row`: `transform` (vertical slide) **and `height`** (the current row grows to `--bh`);
  - `.strip`: `transform` (horizontal slide);
  - `.strip > li`: **`flex-basis` and `height`** (the selected card grows from `--cw × --ch` to `--bw × --bh`);
  - `.card`: `background-color`, plus `border-color` over 0.12 s;
  - the selected card's description fades in: `opacity`, 0.15 s after a 0.05 s delay.
- The stage has a **`mask-image: linear-gradient(...)`** over its whole area, which fades the rows out at the top and bottom.
- Row labels sit over the cards with a `linear-gradient` background, so cards slide under them.
- `transform` and `opacity` can be animated by the compositor alone. `height` and `flex-basis` make the page lay out again on every frame of the slide, on the page's main thread. `background-color` repaints. The mask makes the browser draw the stage into its own layer and mask it whenever anything inside changes.

## 5. `assets/js/keys.js` (587 lines, every page)

| Lines | Part | What runs, and when |
|---|---|---|
| 1–32 | Setup | Works out the page mode (home, cards or text). |
| 33–104 | Key bar | A sticky bar of key hints at the bottom. Hidden on touch phones. |
| 105–215 | No address in the corner | Browsers show a link's URL in the corner on hover or focus, and the owner asked for it gone. On `pointerover` and `pointermove` (every mouse move, though it returns at once when not over a link), and before keyboard focus, a link's `href` moves to `data-href`, with `role="link" tabindex="0"`. It comes back on click, middle click, the context menu, Enter and pointer-out. Each swap is four attribute changes, so the link is restyled. |
| 216–298 | Instant navigation | **Chromium:** speculation rules prerender a site page 200 ms after the pointer rests on its link, and the browser's own "moderate" rule covers links that keep their href (touch). A keyboard-selected link is prefetched after 150 ms. **Firefox and LibreWolf** have no speculation rules, so on hover (after 65 ms), touch or keyboard selection they `fetch()` the page, the stylesheet and both scripts at low priority, at most once per URL per 5 minutes. That only warms the HTTP cache. The page is still parsed, styled and painted after the click. |
| 299–471 | Homepage | Rows, the remembered card for each row, and `/` search. `layout()` writes the custom properties above. It reads `getBoundingClientRect().top` and, through `need()`, `offsetTop`, `offsetHeight` and `getComputedStyle` on each move. Those reads force a style and layout pass before the transition starts. |
| 472–512 | Card pages | Arrow keys move between boxes by their on-screen position. |
| 513–529 | Text pages | The key bar shows the scroll position (Top, 42%, Bot): one `textContent` write per animation frame while scrolling. |
| 530–587 | Keys | One `keydown` handler for everything. Keys typed in form fields or with modifiers are left alone. |

## 6. `assets/js/space.js` (464 lines, every page)

The same file runs in two places: on the page, and as the worker (`typeof document === 'undefined'`).

**On the page** (lines 375–464):
- Creates the canvases:
  - `canvas.space` (the stars) fills the window: `100vw × 100lvh`, times the device pixel ratio, capped at 2;
  - `canvas.space.hole` (the black hole) is a small canvas placed over the black hole's box.
- Measures the font and reads `--bg` and `--art` from CSS.
- Works out the geometry:
  - **The black hole's centre:** 81% across and 52% down on wide screens, 66% and 72% on narrow ones.
  - **The black hole's size** follows the window.
  - **Cells:** the hole's 9 px glyphs, the stars' 13 px (wide), 11 px or 9 px glyphs. Star cells are twice as tall as wide.
- Posts the geometry to the worker. On resize, waits 120 ms first.
- Sends `run: false` when the tab is hidden or reduced motion is on.
- **Fallback:** if `transferControlToOffscreen` or Worker is missing, or the worker fails, everything below runs on the page instead. Older Safari, for example.

**In the worker** (lines 61–374):

- **The starfield** (lines 88–148) is ported from ascii.rest (MIT; the notice is in the file).
  - The star count is 30% of ascii.rest's density, scaled to the window's cells: at 1920×1080 that is about 190 stars.
  - The stars move at 0.6 of ascii.rest's speed, and their streaks are about half as long.
  - Each frame, each star's position is a function of the clock. The star is drawn as a streak of glyphs (` .+*-|/\`) from its tail to its head.
  - Stars never enter the black hole's cells.
- **Drawing** (lines 175–316). Glyphs are pre-drawn once into two atlases (small offscreen canvases); after that, drawing is only `drawImage` copies:
  - **Stars:** each frame, the glyph grid is recomputed, compared with what is on screen, and only the cells that changed are copied from the atlas.
  - **Black hole:** about 12 greys × 10 glyphs. Each cell's brightness comes from the photon ring, the halo and a turning disk (noise per band). Only changed cells are cleared and redrawn.
- **The animation** (lines 317–352):
  - **Wake-up:** a timer wakes the worker on a fixed 50 ms beat (20 frames a second). Each frame is drawn in the worker's `requestAnimationFrame`. The black hole is drawn every other frame (10 a second).
  - **Late frames:** a late frame makes the next one come sooner, and falling a whole frame behind restarts the beat.
  - **Stopping:** never, while the tab is visible.
  - **The clock** is `Date.now()` modulo a day, so the picture is the same on every page and does not jump when another page opens.

**What one frame does.** Measured in Playwright's Chromium, drawing on the page with OffscreenCanvas disabled so calls could be counted, on About, 5 s:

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
- `npx playwright test` runs 42 tests in **Chromium only**:
  - no sideways overflow from 320 to 1920 px;
  - axe with the system set to light and to dark;
  - keyboard order;
  - deck behaviour;
  - link handling;
  - the filter;
  - PDF downloads;
  - the space background: in a worker, moving, still with reduced motion, not printed.
- **Not covered:**
  - Firefox and LibreWolf;
  - real-GPU frame timing;
  - phones;
  - an animation that stops after some seconds. The 8.0 bug passed every test.

## 9. Measured costs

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
5. **The deck animates layout, under a mask. (Not measured in Firefox.)**
   - `height` and `flex-basis` transitions make the browser lay out the page on every frame of a slide, and the `mask-image` re-masks the whole stage.
   - At 120 Hz on a fast CPU, Chrome absorbs this. Capped at 60 Hz, with the canvas also being composited, it shows more.

## 11. Options to weigh

These are levers, with what each costs. They are not a plan.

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

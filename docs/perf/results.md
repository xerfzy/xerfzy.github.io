# Results, step by step

Each step of the smoothness work, measured with `scripts/perf.mjs` against the step before it. The starting point is `baseline.md`. 2560×1440@1.5 is the main condition, measured twice: with the browsers left to the scheduler ("all cores"), and pinned to the 4 efficiency cores ("E-cores", a weak laptop).

## Targets

At 2560×1440@1.5 with 4× CPU slowdown, in Chromium and Firefox:

| Target | Baseline, all cores | Baseline, E-cores |
|---|---|---|
| Deck: no frames over 20 ms in 8 moves | Chromium 0, Firefox 20–23 | Chromium 30–31, Firefox 32–33 |
| Idle background under 20% of a core (headless Chromium, no slowdown) | 35–39% | 61% |
| Scrolling a text page: no frames over 20 ms | Chromium 0, Firefox 1–3 | Chromium 0, Firefox 17 |
| Background still moving after 60 s with resistFingerprinting (Firefox) | yes (test added in step 1) | – |

## Step 2: the deck animates only transforms and opacity

What changed (site.css "homepage deck", keys.js):

- Every card has a fixed small slot, and every row a fixed height, whichever card is selected. The selected card is drawn over its slot at the large size, and its neighbours and the other rows are pushed aside with `translate`. A move no longer changes heights, widths or `flex-basis`, so the browser does not lay out the deck on every frame of a move.
- The large card grows, and the last one shrinks, with a scale animation (FLIP). The text inside gets the inverse scale, so it keeps its size, and the card's edge reveals it as before. The fill colour changes at once, and a fading overlay stands in for the old colour transition.
- The stage's `mask-image` became two bands of the page colour at its top and bottom.
- The deck's sizes and each card's text height are measured once, on load, on resize and on search, never on a move. keys.js writes positions as transforms in pixels. The old custom properties on the stage (`--i`, `--need`) made the browser restyle every card on every move, which cost 1.1 ms in Chromium and 2.4 ms in Firefox each time.
- Containment (`contain`) on the stage, rows, slots and cards.
- The arrow keys move focus first and then change the deck, so focusing doesn't force a layout of the changed deck.

2560×1440@1.5, deck scene (8 moves), two runs each:

| | Baseline | Step 2 |
|---|---|---|
| **All cores** | | |
| Chromium 1×: main thread ms/s | 43.6–46 | 29.6–30.9 |
| Chromium 1×: frames over 20 ms | 0–2 | 0 |
| Chromium 4×: main thread ms/s | 105–110.9 | 58.5–58.6 |
| Chromium 4×: frames over 20 ms | 0 | 0 |
| Chromium 1×: CPU, all processes | 60.4–62.3% | 53.6–54.9% |
| Firefox 1×: main thread ms/s | 82.3–84.7 | 52.4–54.8 |
| Firefox 1×: CPU, all processes | 86.3–90.9% | 74.5–74.8% |
| Firefox 4×: frames over 20 ms | 20–23 | 11–13 |
| **E-cores** | | |
| Chromium 1×: frames over 20 ms | 42–43 | 6–25 (two sessions: 6–15, 14–25) |
| Chromium 4×: frames over 20 ms | 30–31 | 2–6 |
| Chromium 4×: main thread ms/s | 158.6–164.1 | 102.7–111.6 |
| Firefox 1×: frames over 20 ms | 0–2 | 0–1 |
| Firefox 4×: frames over 20 ms | 32–33 | 20–22 |
| Firefox 4×: main thread ms/s | 84.6–89.8 | 62.3–67.2 |
| **No background (space.js blocked), all cores** | | |
| Chromium 1×: CPU, all processes | 32.9–36.6% | 20.2–21.9% |
| Chromium 4×: main thread ms/s | 125.8–125.9 | 55.5–65.6 |
| Firefox 1×: main thread ms/s | 77.3–79.7 | 44.8–54.8 |
| Firefox 4×: frames over 20 ms | 6–7 | 4–7 |

**Inside a move (full speed, all cores, no background).** A Chromium trace of 8 moves:

| Main-thread work | Before | After |
|---|---|---|
| Paint | 43.8 ms | 9.4 ms |
| Pre-paint | 18.9 ms | 11.7 ms |
| Layerize | 15.0 ms | 8.2 ms |
| Commit | 21.6 ms | 15.2 ms |
| Style | 51.0 ms | 45.5 ms |

What is left of the style work is Chromium restyling each animated element on every frame, which it does even for animations its compositor runs.

The key handler itself, with the layout that follows it, averaged over 64 moves:

| | Before | After |
|---|---|---|
| Chromium | 2.0 ms | 2.8 ms |
| Firefox | 4.6 ms | 3.6 ms |

In Chromium the handler now also starts the scale animations, but the frames that follow are much cheaper (the trace above).

**Kept.** Main-thread time during moves fell by about a third in both browsers, and Chromium's dropped frames on the efficiency cores fell from 42–43 to 6–25.

**What still drops frames** is mostly the background:
- In Firefox at 4×, the page's main thread and the background's worker share the one limited process: with the background blocked, 4–7 frames drop; with it, 11–13.
- On the efficiency cores, Chromium's compositor is busy with the full-window star canvas (VizCompositorThread at 55–60% of a core).

Steps 3–5 are for these.

**Visual cost:**
- While a card grows or shrinks, its 1 px border is scaled with it for 0.2 s: a shrinking card's border starts about 2.5 px thick.
- Card borders change brightness at once on a row change, instead of over 0.12 s.
- The top and bottom 2.5rem of the stage now darken the stars behind the cards too: the mask faded only the cards.
- At rest the deck matches the old one to within a pixel. The thin card edges that showed under a row's label are gone.

## Step 3: the stars' canvas at a lower resolution

What changed (space.js, `geometry`): the stars' canvas is drawn at up to 1 canvas pixel per CSS pixel (`STARS_RATIO`), and the browser scales it up on sharper screens. The glyph cells keep their size in CSS pixels (8 px on wide screens), so the field, its star count and its motion are the same. The black hole's canvas keeps the screen's resolution.

Ratios 1 and 0.5 were compared, with the same moment drawn in each (screenshots shown to the owner).
- **Ratio 1** looks nearly the same as before on 1.5× and 2× screens, a little softer. On a 1× screen it is exactly as before. On a phone (2.75×) the 9 px glyphs are softer.
- **Ratio 0.5** turns `*` and `+` into blobs and `.` into dashes, whether scaled smooth or pixelated. It was no cheaper than ratio 1: scaling the smaller canvas up costs the compositor more.

Idle on About, no slowdown, two runs each:

| | Before (native ratio) | Ratio 1 | Ratio 0.5 |
|---|---|---|---|
| Chromium 2560×1440@1.5, all cores | 36.8–39% | 24.4–26.2% | 24.2–27.9% |
| Chromium 2560×1440@1.5, E-cores | 57.1–57.9% | 32.3–33.1% | 38–39.6% |
| Firefox 2560×1440@1.5, all cores | 38.4–43.8% | 26.8–28.5% | 27.4–28.7% |
| Firefox 2560×1440@1.5, E-cores | 53.3–54.7% | 32.8–34.9% | 41.2–41.3% |
| Chromium 392×751@2.75 (phone) | 14.8–15.1% | 9.5–9.7% | 8.1–9.7% |
| Firefox 392×751@2.75 (phone) | 17.5–18.2% | 13.5–14.1% | 11.6–12.7% |
| Chromium 1920×1080@1 | 23.3–23.9% | 21.3–24.5% | 24.8–27% |

**Picked ratio 1.** The full measurement with it, at 2560×1440@1.5:

| | Baseline | Step 2 | Step 3 |
|---|---|---|---|
| **All cores** | | | |
| Idle, Chromium 1× | 35.4–39.1% | – | 22.1–24.9% |
| Idle, Firefox 1× | 30.7–37.8% | – | 23.4–28.2% |
| Deck, Chromium 1×: CPU | 60.4–62.3% | 53.6–54.9% | 43.9–45.6% |
| Deck, Chromium 4×: frames over 20 ms | 0 | 0 | 0 |
| Deck, Firefox 1×: CPU | 86.3–90.9% | 74.5–74.8% | 58.1–58.6% |
| Deck, Firefox 4×: frames over 20 ms | 20–23 | 11–13 | 10–14 |
| Scroll, Chromium 4×: frames over 20 ms | 0 | – | 0 |
| Scroll, Firefox 4×: frames over 20 ms | 1–3 | – | 2–3 |
| **E-cores** | | | |
| Idle, Chromium 1× | 60.6–61.5% | – | 29.9–32.5% |
| Idle, Firefox 1× | 54.8–57.4% | – | 34.6–35.2% |
| Deck, Chromium 1×: frames over 20 ms | 42–43 | 6–25 | 0 |
| Deck, Chromium 4×: frames over 20 ms | 30–31 | 2–6 | 0 |
| Deck, Firefox 4×: frames over 20 ms | 32–33 | 20–22 | 17–20 |
| Scroll, Firefox 4×: frames over 20 ms | 17 | – | 15–18 |
| **Firefox with resistFingerprinting (told ratio 2)** | | | |
| Idle, 1920×1080@1 | 47–55% | – | 30.7–32.1% |
| Idle, 2560×1440@1.5 | – | – | 26–27.8% |

**Kept.**
- Idle cost fell by a third with all cores and by about half on the efficiency cores.
- Chromium no longer drops deck frames on the efficiency cores.
- LibreWolf's case improved most. resistFingerprinting tells pages the ratio is 2, so the stars were drawn at 4× the pixels of a 1× screen; at ratio 1 that no longer matters for the stars.

**Not yet met:**
- Idle under 20% in Chromium: 22–25% with all cores, 30–32.5% on the efficiency cores.
- Firefox's deck and scrolling at 4× still drop frames: the background's worker shares the limited process with the page.

Steps 4 and 5 are next.

**Visual cost:**
- Stars are slightly softer on screens sharper than 1×. On a 1× screen nothing changed.
- On phones the 9 px star glyphs are visibly softer.

## Step 4: no star frames while the page moves

What changed:
- space.js holds its frames while the page scrolls (scroll events from the window or any scroller, caught on the document) and during a slide of the deck: keys.js sends a `deckmove` event.
- A hold lasts 300 ms from its message, and messages go at most every 100 ms. Drawing resumes 200–300 ms after the page is still, at the positions the clock gives, so nothing jumps. A hold lapses by itself, so a lost message cannot leave the stars stopped.
- A new browser test checks two things: a real scroll sends the hold, and held frames are not drawn but are drawn again afterwards.

2560×1440@1.5, two runs each:

| | Step 3 | Step 4 |
|---|---|---|
| **All cores** | | |
| Deck, Chromium 1×: CPU | 43.9–45.6% | 37.7–40.9% |
| Deck, Chromium 4×: frames over 20 ms | 0 | 0 |
| Deck, Firefox 4×: frames over 20 ms | 10–14 | 8–12 |
| Scroll, Chromium 1×: CPU | 45.9–48.9% | 28.5–30.5% |
| Scroll, Chromium 4×: frames over 20 ms | 0 | 0 |
| Scroll, Firefox 4×: frames over 20 ms | 2–3 | 0 |
| Scroll, Firefox 4×: CPU | 68.7–70.2% | 58.1–59.3% |
| **E-cores** | | |
| Deck, Chromium 1× / 4×: frames over 20 ms | 0 / 0 | 0 / 0 |
| Deck, Firefox 4×: frames over 20 ms | 17–20 | 15–17 |
| Scroll, Chromium 1×: CPU | 58.5–61.4% | 37.3–37.8% |
| Scroll, Firefox 4×: frames over 20 ms | 15–18 | 2 |

**Kept.**
- Scrolling no longer drops frames in Firefox at 4× with all cores, and drops 2 on the efficiency cores, down from 15–18.
- Scrolling costs about a third less CPU in Chromium.

**What is left: the Firefox deck at 4×.**
- It dropped 4–7 frames even with the background blocked (step 2).
- A move costs Firefox's main thread about 3.5 ms at full speed (the key handler, then style and layout).
- The slowed content process gets 2.5 ms in each 10 ms, so a move's frame spans two slices.

**Visual cost:** the stars stand still while a page scrolls and during a deck slide, and carry on 0.2–0.3 s after.

## Step 5: adaptive quality

What changed (space.js, "quality"):
- **The count.** The drawing counts the frames it draws against those due, over windows of 2.5 s or more of drawing time. A hold or a change of frame rate starts a new window. No single frame's timing is read.
- **Going down.** A window is short if under 85% of its frames were drawn, and two short windows in a row go down a level.
- **Going back up.** Twelve full windows in a row, about half a minute, go back up one level. A level that turns out too slow again within a minute of going up is retried twice as late each time.
- **Memory.** The level is kept for the session, so each page starts where the last left off. localStorage `space-level` fixes a level, for `perf.mjs --level` and the tests.
- **Reports.** `perf.mjs` now reports the level at the end of each scene. Its Firefox slowdown takes longer cgroup periods above 10×, as the kernel's smallest quota is 1 ms.

**The signal was checked first, with a patched copy that logged each window.** A device that keeps up draws 96–100% of its frames. None of these went short:
- Chromium and Firefox, all cores;
- the efficiency cores;
- one efficiency core shared with one or two busy processes;
- Firefox at 4×;
- resistFingerprinting's coarse clocks (99.3–100.7%).

Firefox with its content process limited to 1/8 of a core drew 75–89%.

**The levels**, chosen from measurements. Idle on About, 2560×1440@1.5, E-cores, each level fixed:

| Level | What it draws | Chromium | Firefox |
|---|---|---|---|
| 0 | as designed | 29.6–34.9% | 33.3–36% |
| 1 | the black hole at 1 canvas pixel per CSS pixel, like the stars | 23.1–24.9% | 28.7–28.9% |
| 2 | 15 frames a second | 17.8–17.9% | 20.8–22.3% |
| 3 | 12 frames a second | 14.8–15.1% | 17.6–18.7% |
| 4 (floor) | 10 frames a second, 60% of the stars | 10.6–11.7% | 15.4–15.5% |

The brief's order is resolution, then frame rate, then star count.
- **Resolution.** Only the black hole's is lowered. The stars at 0.5 pixel per CSS pixel cost more than at 1 here: 37% against 24–26% with all cores, 55% against 32% on the E-cores. Scaling a small canvas up 3× is dear for a software compositor.
- **On 1× screens** level 1 changes nothing and is skipped.
- **Visual cost.** At level 1 the black hole is visibly softer on 1.5× and 2× screens, so it is not the default.

**In practice** (Firefox, its content process slowed, 2560×1440@1.5, idle):

| Limit | Level after 11 s | Level after 43 s |
|---|---|---|
| 1/4 and 1/8 of a core | 0 (it keeps up) | – |
| 1/12, 1/16, 1/24 of a core | 1 | – |
| 1/24 of a core | – | 4, still drawing |

In every normal condition of the full run the level stayed at 0, and the numbers are those of step 4. For example:
- idle Chromium: 22.5–25.2% with all cores, 31–35% on E-cores;
- deck, Firefox at 4×: 10–11 frames over 20 ms with all cores, 13–17 on E-cores;
- scroll, Firefox at 4×: 0 with all cores, 2–4 on E-cores.

During a deck slide or a scroll the background is held (step 4), so no window completes and nothing adapts. The frames dropped there are the page's own.

**Kept.** It changes nothing where the device keeps up, and it lets a device that cannot keep up draw a third as much while still moving.

## Step 6: a motion switch

**What changed.** keys.js adds a switch, "Motion on / off", at the end of every footer line, and `m` on every page. Without JavaScript it is absent (nothing moves then anyway).

**What it controls.** One switch covers everything that moves:
- the space background;
- the deck's slides;
- smooth scrolling.

Reduced motion already turned those three off together.

**Default and memory.**
- It is off where the system asks for reduced motion, on elsewhere.
- A choice made with it wins over either default. It is kept in localStorage for every page, and other open tabs follow through the storage event.
- Where storage is refused, the choice lasts for the page.

**For the rest of the site.**
- The state is `data-motion` on `<html>`; site.css and space.js read it.
- Without keys.js, the CSS falls back to the reduced-motion query.
- `perf.mjs --motion off` sets it.

**Measured** (2560×1440@1.5, all cores, 2 runs):

| Scene | Motion on (as step 5) | Motion off |
|---|---|---|
| Idle, Chromium 1× | 25.1–26.1% | 0% |
| Idle, Firefox 1× | 23.3–26.4% | 1.7–2% |
| Deck, Chromium 4×: CPU without the main thread; frames over 20 ms | 15.2–19.7%; 0 | 3.2–3.5%; 0 |
| Deck, Firefox 4×: CPU; frames over 20 ms | 51.8–56.8%; 8–12 | 11–14%; 2 |
| Scroll, Firefox 4×: frames over 20 ms | 1–3 | 0–1 |

With motion on, the numbers match step 5. With it off, the background costs nothing at rest. The deck moves at once, so its frames are cheap.

One noisy run: Chromium scroll at 4× dropped 7 frames in one of two runs with motion off and 0 in the other. Nothing that differs between the two settings runs during a scroll, since the background is held then.

**Visual cost:** a fifth item on the footer line, drawn like the links beside it.

## Step 7: the idle target (background under 20% of a core in headless Chromium)

After steps 2–6, idle Chromium at 2560×1440@1.5 was at 22.5–26% with all cores, so step 7 was due. First, where the cost goes. Idle on About, 2 runs each, all cores, with patched copies of space.js:

| Variant | Chromium | Firefox |
|---|---|---|
| Nothing drawn (the loop still runs) | 1.2–1.7% | 3.2–3.5% |
| One pixel changed a frame, no hole | 4.2–5% (compositor 1%) | 17.8–19.6% |
| Stars only, no hole | 18.9% (compositor 10.2%, worker 7.8%) | 22.1–22.2% |
| As shipped | 22–25% | 23–27% |

**Chromium** composites only the area that changed. The stars are all over the window, and the browser merges what changed into one rectangle, so every frame recomposites nearly the whole window.

**Firefox** recomposites the whole canvas on every commit, whatever changed.

**The tries:**
- **DOM stars.** The changed area stays window-wide, and 400–600 changing cells a frame would move to the page's own thread. An earlier version drew the stars as text and was costlier, so this was not built.
- **WebGL for the stars** (a prototype: one textured quad per lit cell, the whole frame redrawn). Chromium idle went to 52.7–72.7% at 2560×1440@1.5 and 59.5–70.6% at 1920×1080. Headless Chromium runs WebGL on a software GL, SwiftShader. Headless Firefox has no WebGL here at all. Dropped. On a real GPU it may well be cheaper, but that cannot be measured here.
- **`desynchronized: true`** on both canvases: Chromium 24.4–25.8%, Firefox 24.4–27.2%. No change; dropped.
- **The black hole on every third frame instead of every other:** Chromium 22.3–24.5%, Firefox 26.2–27.1%. No change; dropped.
- **15 frames a second instead of 20.** Clock speed makes single runs noisy: the governor is powersave, and the performance cores clock down at light load. So 20 and 15 were run interleaved, A B A B A B, idle, one run each:

| | 20 fps | 15 fps |
|---|---|---|
| Chromium, all cores | 24.4, 23.4, 19.7% | 18.4, 17.5, 16.3% |
| Firefox, all cores | 23.3, 22.3, 21.8% | 16.6, 16.9, 16.5% |
| Chromium, E-cores | 27.5, 29.8, 28.1% | 23.1, 23.5, 23% |
| Firefox, E-cores | 27.2, 27.2, 28.7% | 21.8, 20.2, 20.7% |

**Kept: 15 frames a second** (the black hole's disk at 7.5). The quality ladder below it is now:
- the black hole at 1 pixel per CSS pixel;
- 12 fps;
- 10 fps;
- 10 fps with 60% of the stars.

**Full run after the change** (2 runs; all cores unless marked):

| Scene | Before (step 6) | 15 fps |
|---|---|---|
| Idle, Chromium 2560×1440@1.5 | 25.1–26.1% | 16.3–17.3% |
| Idle, Chromium 1920×1080@1 | 21.8–23.6% (step 7 tries) | 15.7–16.7% |
| Idle, Firefox 2560×1440@1.5 | 23.3–26.4% | 16.1–17.7% |
| Idle, Chromium, E-cores | 31–35% (step 5) | 22.9–26.3% |
| Idle, Firefox, E-cores | 32–33.4% (step 5) | 26.5–26.6% |
| Deck, Chromium 4×, frames over 20 ms | 0 | 0 |
| Deck, Firefox 4×, frames over 20 ms | 8–12 | 9–10 (E-cores 13–19) |
| Scroll, Firefox 4×, frames over 20 ms | 1–3 | 0 (E-cores 1–3) |

One Chromium deck run at 1× dropped 2 frames. Four reruns dropped none.

**Visual cost:** the stars step 15 times a second instead of 20, so fast stars near the edges jump a little further each frame. The look is otherwise the same. To go back, set `FPS` in space.js to 20.

**Not met yet:**
- Idle on the E-cores alone (23–26% in Chromium);
- Firefox's deck at 4× (next).

## Step 7, continued: the Firefox deck at 4× (not met)

**Measured.** Firefox, 2560×1440@1.5, its content process limited to a quarter of a core, deck scene (8 moves), frames over 20 ms per run. Each change was tried alone, as a patched copy, 3–4 runs each:

| Variant | Frames over 20 ms | Main thread ms/s |
|---|---|---|
| As shipped | 7, 9, 9, 13 | 57–65 |
| Only the rows next to the current one shown (fewer panels on screen) | 10, 11, 12, 12 | 57–62 |
| No FLIP (the selected card's size changes at once) | 8, 9, 10, 11 | 55–57 |
| No transition on the strips | 9, 11, 12 | 55–62 |
| No transition on the cards' `translate` | 6, 7, 9 | 47–52 |
| No transition on the rows | 7, 7, 12 | 50–52 |
| No background (`--no-space`) | 5, 5, 6, 6 | 55–57 |
| Motion off (step 6: nothing slides) | 2, 2 | 32–37 |
| No moves at all (Shift presses: the measuring loop alone) | 0, 1, 1 | 12–17 |

**What it shows.**
- **The cost per move.** Each move costs Firefox's main thread about 20 ms of CPU. About half of it comes when the move happens: the classes, a restyle and layout of the two cards that change size, and a new display list. The other half is spread over the slide's frames, a little for every element that moves.
- **No single element dominates.** Fewer panels on screen did not lower it, nor did dropping any one animation.
- **Why the frames drop.** Under the quarter-core quota, which comes in 10 ms periods, any burst over 2.5 ms waits for the next period.
- **The background is not drawing during a slide; it competes between moves.** It is held during the slide (step 4) but shares the quota: it draws in the 200 ms between one move's hold ending and the next key.

At 1× Firefox drops none, and Chromium drops none at 1× or 4×.

**Not changed.**
- Fewer rows on screen would change the look and measured no gain.
- A longer hold would keep the stars still for most of any keyboard browsing, for at best the `--no-space` figure, which still misses the target.

The target stays unmet for Firefox at 4× in this setup. The cgroup is the nearest Firefox has to Chromium's CPU slowdown, and it is harsher on bursts (see perf.mjs).

## Step 7, last: the ladder at 15 fps, phones, resistFingerprinting

**The levels after the change to 15 fps.** Idle on About, 2560×1440@1.5, E-cores, each level fixed. Levels 3 and 4 were run interleaved, one run each:

| Level | Chromium | Firefox |
|---|---|---|
| 0, 15 fps | 21.9% | 21.9% |
| 1, softer black hole | 17.4% | 18.6% |
| 2, 12 fps | 15% | 15% |
| 3, 10 fps | 11.8, 11.9, 12.2% | 12.7, 11.7, 12.2% |
| 4, 10 fps with 60% of the stars | 10.6, 10.9, 11.4% | 12.9, 10.7, 13.3% |

**Fewer stars alone saved little.** Level 4 was barely cheaper than level 3, which matches step 7: the cost follows the frames, not the stars drawn.

**The floor is now 8 frames a second with 60% of the stars.** Interleaved against level 3:

| Level | Chromium | Firefox |
|---|---|---|
| 3, 10 fps | 12.2, 11.9, 11.9% | 11.8, 11.4, 12.9% |
| 4, 8 fps with 60% of the stars | 8.6, 9.6, 9.2% | 9.6, 11.4, 11.1% |

**Phone, 392×751@2.75** (all cores, 2 runs), against the baseline:

| Scene | Baseline | Now |
|---|---|---|
| Idle, Chromium | 13.1–14.6% | 5.2–6.4% |
| Idle, Firefox | 15.6–18.3% | 8.3–8.7% |
| Strips (no deck on phones), Chromium 1× | 26.2% | 11.2–12% |
| Strips, Firefox 1× | 29.4–39.1% | 21.2–22.1% |
| Strips, Firefox 4×, frames over 20 ms | 0–2 | 1 |
| Scroll, Chromium 1× | 28.7–30.5% | 10.8–11.3% |
| Scroll, Firefox 1× | 42.8–48.3% | 21.8–24.8% |
| Scroll, frames over 20 ms (both, 1× and 4×) | 0–1 | 0 |

On the E-cores: phone idle 7.5–8.6% in Chromium and 9.2% in Firefox; scrolling dropped no frames.

The star canvas at ratio 1 is scaled up 2.75× here. Unlike ratio 0.5 on a 1.5× screen, it is not dearer: the canvas is small.

**Firefox with resistFingerprinting** (told ratio 2), 1×, 2 runs. Its frame gaps are rounded, so only CPU counts:

| Scene | Baseline | Now |
|---|---|---|
| Idle, 1920×1080@1 | 47–55.3% | 19.3–22.6% |
| Idle, 2560×1440@1.5 | 33.5–36.8% | 11.6–13.8% |
| Deck, 1920×1080@1 | 100.3–101.1% | 50.5–54.6% |
| Deck, 2560×1440@1.5 | 84.2–94.4% | 40.4–48% |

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

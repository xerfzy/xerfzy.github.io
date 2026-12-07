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

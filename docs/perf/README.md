# Performance measurements

- `baseline.md`: the site as it was before the smoothness work (step 1).
- `results.md`: before and after numbers for each step that followed.
- The numbers come from `scripts/perf.mjs`. Its header says exactly what it measures and how.

## Running it

```sh
npx playwright install chromium firefox     # once
node scripts/perf.mjs                       # the full set: about 10 minutes
node scripts/perf.mjs --sizes qhd --scenes idle,deck --runs 1   # a quick check
node scripts/perf.mjs --sizes qhd --no-space                    # the same pages without the background
node scripts/perf.mjs --sizes qhd --cpus 12-15                  # on this laptop's 4 efficiency cores only
node scripts/perf.mjs --sizes qhd --scenes idle --level 2       # the background fixed at a quality level (0-4)
node scripts/perf.mjs --sizes qhd --motion off                  # with the site's motion switch off
```

Each table also gives the background's quality level at the end of each scene. It is 0 unless the background stepped down because frames went missing (space.js, "quality").

The CPU governor here is `powersave`, and the performance cores clock down at light load. A light load then shows as a larger share of a core than its work alone would, and single runs vary by a few points. To compare two versions, run them interleaved (A B A B A B) rather than one after the other. Results.md, step 7, does this.

On the development laptop (i5-13450HX), CPUs 12–15 are the efficiency cores. Pinned there, the browsers behave like a weak laptop's. The figures in ARCHITECTURE.md from before December 2026 match this condition, so each step is measured both with the browsers left to the scheduler and on the efficiency cores.

The script serves the repository itself on a free port. It does not need the test server.

## What the numbers mean, and what they do not

- **They come from headless browsers.** Both engines draw and composite in software, with no GPU. Each new frame of a full-window canvas is copied and composited by the CPU. A desktop browser with a GPU pays much less for this. Read the numbers as how costs scale and how one version compares with another on the same machine. They are not what a visitor's laptop pays.
- **CPU** is the sum over every thread of every process the browser started. 100% means one core fully busy.
- **Chromium's 4× slowdown** (CDP `Emulation.setCPUThrottlingRate`) busy-waits on the page's main thread. While it is on, the main thread shows about 75% of a core even when the page does nothing. The column "without the page's main thread" leaves that thread out.
- **Firefox has no slowdown switch.** The script puts Firefox's content process in a cgroup limited to a quarter of one core (in 10 ms periods; longer periods above 10×, as the kernel's smallest quota is 1 ms). Any burst over the quota waits for the next period, so this is harsher on bursts than Chromium's slowdown. That process holds the page's main thread and the background's worker. This is close to Chromium's slowdown, but not the same: in Chromium only the main thread is slowed, and the worker is not.
- **Frames over 20 ms:** headless browsers run at 60 Hz. One dropped frame shows as a gap of about 33 ms. The frames are counted by a `requestAnimationFrame` loop on the page. A frame dropped only by the compositor, while the main thread keeps up, may not show there.
- **Firefox with `privacy.resistFingerprinting`** (`firefox-rfp`) rounds `performance.now()` to 16.67 ms. Its frame gaps come out as 0 or 33 ms even when no frame was dropped, so only its CPU numbers mean anything. It also tells pages that the pixel ratio is 2, whatever the screen.

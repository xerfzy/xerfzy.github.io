# Baseline, before the smoothness work

Measured 7 December 2026 with `scripts/perf.mjs`, on the code as of commit 68e58fa. That is 9.0 plus the Firefox Enter fix, which changes nothing measured here. The raw records are in `baseline.json`. `README.md` explains what each column means and what headless numbers can and cannot say.

**Machine:** Intel Core i5-13450HX. It has 6 performance cores (CPUs 0–11) and 4 efficiency cores (CPUs 12–15). Governor `powersave`, platform profile `balanced`, on AC, Linux. Chromium 156 (Playwright's headless shell) and Firefox 157 (Playwright's build), both headless.

## Summary

| | Chromium | Firefox |
|---|---|---|
| Idle CPU, About, 2560×1440@1.5 | 35–39% of a core (61% on the efficiency cores) | 31–38% (55–57% on the efficiency cores) |
| Idle CPU, About, 1920×1080@1 | 22–23% | 25% (47–55% with resistFingerprinting) |
| Deck, 8 moves, 2560×1440@1.5, frames over 20 ms | 0–2 (42–43 on the efficiency cores) | 0 (0–2 on the efficiency cores) |
| … with 4× CPU slowdown | 0 (30–31 on the efficiency cores) | 20–23 (32–33 on the efficiency cores; 6–7 without the background) |
| Scrolling a text page, 2560×1440@1.5, 4× slowdown, frames over 20 ms | 0 | 1–3 (17 on the efficiency cores) |
| Deck main-thread time, 2560×1440@1.5 | 44–46 ms/s (105–111 ms/s with 4×) | 82–85 ms/s of CPU |

**What this shows:**

1. **The background's cost is compositing.**
   - Without space.js, idle About costs 0% in Chromium and 2% in Firefox.
   - With it, the busiest threads are the compositors: Chromium's `VizCompositorThread`, and Firefox's `Renderer` and `SwComposite`. Next is the worker that draws (`DedicatedWorker`, `DOM Worker`).
   - The compositors' share grows with the canvas's pixel count: 9% at 1920×1080@1 and 24% at 2560×1440@1.5 in Chromium.
2. **The figures in ARCHITECTURE.md come from the efficiency cores.**
   - ARCHITECTURE.md gives 62–67% idle and 6–18 slow deck frames at 2560×1440@1.5.
   - With the browser left to the scheduler, this machine measures 35–39% and 0–2 slow frames.
   - Pinned to the four efficiency cores, it measures 61% and 42–43 slow frames, close to the earlier figures.
   - Chromium's new headless mode (`channel: 'chromium'`) measures the same as the headless shell (36–37%), so the browser mode does not explain the difference.
   - The efficiency-core runs are therefore kept as a second condition. They stand in for a weak laptop.
3. **The deck drops frames when the CPU is short.**
   - In Firefox at 4×, half or more of the drops are the background's. Without space.js there are 6–7 slow frames, against 20–23 with it.
   - The rest come from the deck's layout animation, about 80 ms of main-thread CPU per second of moving.
   - Chromium's deck costs 44–46 ms/s of main-thread time with the background and 56–61 ms/s without it. That time is the deck's own.
4. **resistFingerprinting tells the page the pixel ratio is 2, whatever the screen.**
   - space.js sizes the star canvas by that ratio, so at 1920×1080 the canvas has 4× the screen's pixels.
   - Firefox then idles at 47–55% of a core, against 25% without the setting.
   - It also rounds `performance.now()` to 16.67 ms. Frame gaps measure 0 or 33 ms, so the "over 20 ms" counts in that table are noise.

## All runs: each browser left to the scheduler


**idle**

| Browser | Size | CPU slowdown | CPU, all processes | … without the page's main thread | Main thread ms/s | Busiest threads (first run, % of a core) |
|---|---|---|---|---|---|---|
| chromium | 1920×1080@1 | 1× | 22.2–23.4% | 22–23.2% | 0.6–0.8 | renderer:DedicatedWorker 12.7, gpu-process:VizCompositorTh 8.6, gpu-process:Chrome_ChildIOT 0.4, renderer:Chrome_ChildIOT 0.4 |
| chromium | 1920×1080@1 | 4× | 86.5–87.4% | 11.8–12.2% | 0.5–0.8 | renderer:(main) 74.7, renderer:DedicatedWorker 5.6, gpu-process:VizCompositorTh 4.9, renderer:CPUThrottlingTh 1.1 |
| chromium | 2560×1440@1.5 | 1× | 35.4–39.1% | 35.3–39% | 0.6 | gpu-process:VizCompositorTh 24.4, renderer:DedicatedWorker 10.3, gpu-process:Chrome_ChildIOT 0.2, renderer:Chrome_ChildIOT 0.2 |
| chromium | 2560×1440@1.5 | 4× | 93.5–93.6% | 18.3% | 0.4–0.9 | renderer:(main) 75.1, gpu-process:VizCompositorTh 12.1, renderer:DedicatedWorker 5.4, renderer:CPUThrottlingTh 0.9 |
| chromium | 392×751@2.75 | 1× | 13.1–14.6% | 12.8–14.3% | 0.7–0.9 | gpu-process:VizCompositorTh 7, renderer:DedicatedWorker 5, gpu-process:Chrome_ChildIOT 0.4, renderer:(main) 0.2 |
| chromium | 392×751@2.75 | 4× | 81.3–81.7% | 5.9–6.7% | 0.5–0.7 | renderer:(main) 75.5, gpu-process:VizCompositorTh 2.4, renderer:DedicatedWorker 2.2, renderer:CPUThrottlingTh 1 |
| firefox | 1920×1080@1 | 1× | 24.9–25.4% | 24.8–25.1% | 1.2–2.5 | content:DOM Worker 11.3, browser:Renderer 4.6, browser:SwComposite 3.9, browser:WRRende~ckend#N 0.9 |
| firefox | 1920×1080@1 | 4× | 23.7–25% | 23.4–24.9% | 1.2–2.5 | content:DOM Worker 10.5, browser:Renderer 4.5, browser:SwComposite 3.6, browser:WRRende~ckend#N 0.9 |
| firefox | 2560×1440@1.5 | 1× | 30.7–37.8% | 30.6–37.7% | 1.2 | browser:Renderer 9.6, browser:SwComposite 9, content:DOM Worker 7.8, browser:Compositor 0.6 |
| firefox | 2560×1440@1.5 | 4× | 38.6–46.9% | 38.5–46.8% | 1.2 | browser:Renderer 14.6, browser:SwComposite 14.2, content:DOM Worker 11.6, browser:(main) 1 |
| firefox | 392×751@2.75 | 1× | 15.6–18.3% | 15.4–18.2% | 1.2 | content:DOM Worker 4.7, browser:Renderer 4, browser:SwComposite 3.1, browser:(main) 1.2 |
| firefox | 392×751@2.75 | 4× | 13–17.8% | 13–17.7% | 0–1.2 | content:DOM Worker 4.6, browser:Renderer 4, browser:SwComposite 3.4, browser:WRRende~ckend#N 0.9 |

**deck**

| Browser | Size | CPU slowdown | CPU, all processes | … without the page's main thread | Main thread ms/s | Frames | Over 20 ms | Longest gap ms | Busiest threads (first run, % of a core) |
|---|---|---|---|---|---|---|---|---|---|
| chromium | 1920×1080@1 | 1× | 51.3–54.4% | 46.6–49.4% | 45.8–50 | 242–243 | 0 | 16.8 | gpu-process:VizCompositorTh 25.4, renderer:DedicatedWorker 10.5, renderer:ThreadPoolForeg 6.7, renderer:(main) 4.7 |
| chromium | 1920×1080@1 | 4× | 116.1–117.1% | 38.5–38.9% | 117.5–122.5 | 242 | 0 | 16.8 | renderer:(main) 77.7, gpu-process:VizCompositorTh 23, renderer:ThreadPoolForeg 6.2, renderer:DedicatedWorker 5.5 |
| chromium | 2560×1440@1.5 | 1× | 60.4–62.3% | 55.9–57.8% | 43.6–46 | 240–242 | 0–2 | 16.8–33.3 | gpu-process:VizCompositorTh 37.9, renderer:DedicatedWorker 8.7, renderer:ThreadPoolForeg 5.7, renderer:(main) 4.5 |
| chromium | 2560×1440@1.5 | 4× | 119.6–121.8% | 41.4–43.9% | 105–110.9 | 242 | 0 | 16.8 | renderer:(main) 78.2, gpu-process:VizCompositorTh 27.7, renderer:DedicatedWorker 5.5, renderer:ThreadPoolForeg 5.2 |
| chromium | 392×751@2.75 (strips, no deck) | 1× | 26.2% | 22.9% | 27.4–29.4 | 243 | 0 | 16.8 | gpu-process:VizCompositorTh 12.7, renderer:DedicatedWorker 5, renderer:(main) 3.5, renderer:Compositor 2.2 |
| chromium | 392×751@2.75 (strips, no deck) | 4× | 84.6–87.4% | 8.5–11% | 28.9–38.5 | 241–242 | 0 | 16.8 | renderer:(main) 76.2, gpu-process:VizCompositorTh 3.7, renderer:DedicatedWorker 2, renderer:Compositor 0.7 |
| firefox | 1920×1080@1 | 1× | 67.3–69% | 59.1–61.3% | 77.2–82.3 | 240–242 | 1–2 | 33.2–33.7 | browser:Renderer 24.9, content:DOM Worker 11.2, browser:SwComposite 9.2, content:(main) 8.2 |
| firefox | 1920×1080@1 | 4× | 61.3–62.1% | 53.8–53.9% | 74.8–82.3 | 183–196 | 21 | 199.6–216.7 | browser:Renderer 22.4, content:DOM Worker 10, browser:SwComposite 8.2, content:(main) 7.5 |
| firefox | 2560×1440@1.5 | 1× | 86.3–90.9% | 78.1–82.5% | 82.3–84.7 | 242–243 | 0 | 17.3 | browser:Renderer 29.4, browser:SwComposite 22.7, content:DOM Worker 13.5, content:(main) 8.5 |
| firefox | 2560×1440@1.5 | 4× | 74.5–79.7% | 67.3–71.4% | 72.3–82.4 | 188–199 | 20–23 | 133.9–166.6 | browser:Renderer 27, browser:SwComposite 21, content:DOM Worker 10.2, content:(main) 8.2 |
| firefox | 392×751@2.75 (strips, no deck) | 1× | 29.4–39.1% | 25.9–34.9% | 34.9–42.4 | 243 | 0 | 17.2–17.3 | browser:Renderer 9, browser:SwComposite 7.5, content:DOM Worker 5.7, content:(main) 4.2 |
| firefox | 392×751@2.75 (strips, no deck) | 4× | 21.4–35.2% | 18.9–30.7% | 24.9–44.9 | 238–242 | 0–2 | 17.2–83.7 | browser:Renderer 8, browser:SwComposite 6.7, content:(main) 4.5, content:DOM Worker 4 |

**scroll**

| Browser | Size | CPU slowdown | CPU, all processes | … without the page's main thread | Main thread ms/s | Frames | Over 20 ms | Longest gap ms | Busiest threads (first run, % of a core) |
|---|---|---|---|---|---|---|---|---|---|
| chromium | 1920×1080@1 | 1× | 42.1–45.9% | 38.1–41.4% | 35.9–38 | 241–242 | 0 | 16.8 | gpu-process:VizCompositorTh 19.2, renderer:DedicatedWorker 13.5, renderer:(main) 4.5, renderer:Compositor 3.7 |
| chromium | 1920×1080@1 | 4× | 97.5–98.4% | 21.4% | 51.8–55.1 | 244–245 | 0 | 16.8 | renderer:(main) 76.1, gpu-process:VizCompositorTh 10.3, renderer:DedicatedWorker 6.1, renderer:Compositor 1.5 |
| chromium | 2560×1440@1.5 | 1× | 61–61.9% | 57.8–59.2% | 24.8–25.9 | 241–243 | 0 | 16.8 | gpu-process:VizCompositorTh 45.6, renderer:DedicatedWorker 7.4, renderer:(main) 2.7, renderer:Compositor 2.5 |
| chromium | 2560×1440@1.5 | 4× | 112.5–113.4% | 35.7–37.1% | 49–49.2 | 244 | 0 | 16.8 | renderer:(main) 76.8, gpu-process:VizCompositorTh 25.1, renderer:DedicatedWorker 6.2, renderer:Compositor 1.2 |
| chromium | 392×751@2.75 | 1× | 28.7–30.5% | 25.4–27% | 26.4–27.3 | 241–245 | 0 | 16.8 | gpu-process:VizCompositorTh 13.5, renderer:DedicatedWorker 5.4, renderer:(main) 3.4, renderer:Compositor 2.5 |
| chromium | 392×751@2.75 | 4× | 87.5–89.1% | 11.3–13.2% | 28.4–37.4 | 241–244 | 0 | 16.8 | renderer:(main) 76.1, gpu-process:VizCompositorTh 5.4, renderer:DedicatedWorker 2.2, renderer:Compositor 1 |
| firefox | 1920×1080@1 | 1× | 60–73.4% | 50.5–61.2% | 94.6–121.9 | 242 | 0 | 17.3–17.4 | content:DOM Worker 13.9, browser:Renderer 9.5, content:(main) 9.5, browser:SwComposite 7.5 |
| firefox | 1920×1080@1 | 4× | 59–61.3% | 49.6–51.1% | 94.2–101.8 | 237–241 | 1–5 | 33.3–50.4 | content:DOM Worker 11.9, browser:Renderer 9.9, content:(main) 9.4, browser:SwComposite 8.2 |
| firefox | 2560×1440@1.5 | 1× | 94–107.5% | 84.5–96.3% | 94.8–111.9 | 241–243 | 0 | 17.3 | browser:Renderer 29.9, browser:SwComposite 28.1, content:DOM Worker 16.7, content:(main) 11.2 |
| firefox | 2560×1440@1.5 | 4× | 80.7–98.1% | 72.6–88.9% | 81.5–91.9 | 240–243 | 1–3 | 33.4–34.2 | browser:Renderer 29.1, browser:SwComposite 27.3, content:DOM Worker 12.9, content:(main) 9.2 |
| firefox | 392×751@2.75 | 1× | 42.8–48.3% | 35.8–40% | 69.7–82.1 | 242 | 0 | 17.3–17.4 | content:(main) 8.2, browser:Renderer 7.7, browser:(main) 7, content:DOM Worker 6.7 |
| firefox | 392×751@2.75 | 4× | 32.9–37.6% | 27.2–31% | 56.8–66.4 | 244 | 0–1 | 17.3–33.3 | content:(main) 6.6, browser:(main) 5.7, browser:Renderer 5.7, content:DOM Worker 4.9 |

## Efficiency cores only (CPUs 12–15): a weak laptop


**idle**

| Browser | Size | CPU slowdown | CPU, all processes | … without the page's main thread | Main thread ms/s | Busiest threads (first run, % of a core) |
|---|---|---|---|---|---|---|
| chromium | 2560×1440@1.5 | 1× | 60.6–61.5% | 60.4–61.3% | 0.6–0.7 | gpu-process:VizCompositorTh 42.8, renderer:DedicatedWorker 16.8, gpu-process:Chrome_ChildIOT 0.2, renderer:(main) 0.2 |
| chromium | 2560×1440@1.5 | 4× | 117.3–117.6% | 41.8–42.2% | 1 | renderer:(main) 75.3, gpu-process:VizCompositorTh 31.5, renderer:DedicatedWorker 8.8, renderer:CPUThrottlingTh 1.2 |
| firefox | 2560×1440@1.5 | 1× | 54.8–57.4% | 54.7–57.1% | 1.2–2.5 | content:DOM Worker 17.8, browser:Renderer 17.2, browser:SwComposite 16.6, browser:WRRende~ckend#N 1.1 |
| firefox | 2560×1440@1.5 | 4× | 51.1–54.3% | 50.9–54.2% | 1.2–2.5 | content:DOM Worker 17.7, browser:Renderer 13.6, browser:SwComposite 13.1, browser:(main) 1.1 |

**deck**

| Browser | Size | CPU slowdown | CPU, all processes | … without the page's main thread | Main thread ms/s | Frames | Over 20 ms | Longest gap ms | Busiest threads (first run, % of a core) |
|---|---|---|---|---|---|---|---|---|---|
| chromium | 2560×1440@1.5 | 1× | 91.2–92.4% | 86.2–87.7% | 47–51.5 | 198–200 | 42–43 | 49.9–50 | gpu-process:VizCompositorTh 63.3, renderer:DedicatedWorker 13.7, renderer:ThreadPoolForeg 7.5, renderer:(main) 4.7 |
| chromium | 2560×1440@1.5 | 4× | 157.7–158.4% | 79.1–79.6% | 158.6–164.1 | 211–212 | 30–31 | 33.4 | renderer:(main) 78.6, gpu-process:VizCompositorTh 59.6, renderer:DedicatedWorker 8.2, renderer:ThreadPoolForeg 7.2 |
| firefox | 2560×1440@1.5 | 1× | 110–113.5% | 99.8–103.5% | 99.8–102.1 | 241–243 | 0–2 | 17.3–34.2 | browser:Renderer 39.7, browser:SwComposite 29.4, content:DOM Worker 18.5, content:(main) 10 |
| firefox | 2560×1440@1.5 | 4× | 82.8–82.9% | 73.8–74.4% | 84.6–89.8 | 136–146 | 32–33 | 250.1–283.6 | browser:Renderer 28.4, browser:SwComposite 21.9, content:DOM Worker 11.9, content:(main) 8.5 |

**scroll**

| Browser | Size | CPU slowdown | CPU, all processes | … without the page's main thread | Main thread ms/s | Frames | Over 20 ms | Longest gap ms | Busiest threads (first run, % of a core) |
|---|---|---|---|---|---|---|---|---|---|
| chromium | 2560×1440@1.5 | 1× | 89.6–95.1% | 86.6–92.4% | 22.5–25.2 | 243 | 0–1 | 16.8–33.3 | gpu-process:VizCompositorTh 77.8, renderer:DedicatedWorker 9.2, renderer:(main) 2.7, renderer:Compositor 2.2 |
| chromium | 2560×1440@1.5 | 4× | 157.7–162.7% | 80.8–85.3% | 64.8–68.5 | 243 | 0 | 16.8 | renderer:(main) 76.9, gpu-process:VizCompositorTh 67.2, renderer:DedicatedWorker 8.7, renderer:Compositor 1.7 |
| firefox | 2560×1440@1.5 | 1× | 118.1–121.2% | 106.1–109.5% | 116.9–119.6 | 242–243 | 0 | 17.3 | browser:Renderer 31.8, browser:SwComposite 30.1, content:DOM Worker 26.9, content:(main) 11.7 |
| firefox | 2560×1440@1.5 | 4× | 102.6–102.8% | 93.1–93.6% | 92.1–94.6 | 223–224 | 17 | 50.2–50.7 | browser:Renderer 31.9, browser:SwComposite 30.4, content:DOM Worker 13.7, content:(main) 9.5 |

## Without the background (space.js blocked): the floor


**idle**

| Browser | Size | CPU slowdown | CPU, all processes | … without the page's main thread | Main thread ms/s | Busiest threads (first run, % of a core) |
|---|---|---|---|---|---|---|
| chromium | 2560×1440@1.5 | 1× | 0–0.1% | 0% | 0.1 |  |
| chromium | 2560×1440@1.5 | 4× | 75.9–76% | 1.1% | 0.1 | renderer:(main) 74.9, renderer:CPUThrottlingTh 1.1 |
| firefox | 2560×1440@1.5 | 1× | 1.9% | 1.7% | 1.2 | browser:(main) 1.1, browser:TaskCon~ller #N 0.2, WebExtensions:(main) 0.2, WebExtensions:TaskCon~ller #N 0.1 |
| firefox | 2560×1440@1.5 | 4× | 1.9–2.1% | 1.7–2% | 1.2 | browser:(main) 1.2, WebExtensions:(main) 0.4, browser:TaskCon~ller #N 0.2, WebExtensions:TaskCon~ller #N 0.1 |

**deck**

| Browser | Size | CPU slowdown | CPU, all processes | … without the page's main thread | Main thread ms/s | Frames | Over 20 ms | Longest gap ms | Busiest threads (first run, % of a core) |
|---|---|---|---|---|---|---|---|---|---|
| chromium | 2560×1440@1.5 | 1× | 32.9–36.6% | 27.4–30.7% | 55.8–60.8 | 242–243 | 0 | 16.8 | gpu-process:VizCompositorTh 16.9, renderer:ThreadPoolForeg 7.5, renderer:(main) 5.5, renderer:Compositor 2.2 |
| chromium | 2560×1440@1.5 | 4× | 100.4–102.3% | 22.5–24.7% | 125.8–125.9 | 242 | 0 | 16.8 | renderer:(main) 77.9, gpu-process:VizCompositorTh 13.7, renderer:ThreadPoolForeg 5.2, renderer:Compositor 1.7 |
| firefox | 2560×1440@1.5 | 1× | 36.9–38.6% | 28.9–30.9% | 77.3–79.7 | 242–243 | 0–1 | 17.2–33.4 | browser:Renderer 17.4, content:(main) 8, browser:WRWorkerLP#N 3.7, browser:(main) 1.7 |
| firefox | 2560×1440@1.5 | 4× | 35.9–38.6% | 27.9–29.4% | 79.7–92.2 | 216–224 | 6–7 | 99.8–132.9 | browser:Renderer 17.2, content:(main) 9.2, browser:WRWorkerLP#N 3.5, browser:(main) 2.2 |

**scroll**

| Browser | Size | CPU slowdown | CPU, all processes | … without the page's main thread | Main thread ms/s | Frames | Over 20 ms | Longest gap ms | Busiest threads (first run, % of a core) |
|---|---|---|---|---|---|---|---|---|---|
| chromium | 2560×1440@1.5 | 1× | 21.9–22.3% | 17.4–17.9% | 38.5–38.9 | 246 | 0 | 16.8 | gpu-process:VizCompositorTh 10.6, renderer:(main) 4.4, renderer:Compositor 3.2, browser:(main) 1.5 |
| chromium | 2560×1440@1.5 | 4× | 85.3–85.9% | 8.6–9.3% | 49–53.3 | 244–245 | 0 | 16.8 | renderer:(main) 76.7, gpu-process:VizCompositorTh 4.7, renderer:Compositor 1.2, renderer:CPUThrottlingTh 1 |
| firefox | 2560×1440@1.5 | 1× | 30.7–33.1% | 21.1–22.3% | 95.8–108 | 246 | 0 | 17.3–17.4 | content:(main) 10.8, browser:(main) 6.6, browser:Renderer 3.4, browser:WRScene~ilder#N 2.2 |
| firefox | 2560×1440@1.5 | 4× | 30.8–32.4% | 20.4–21.7% | 104.3–107 | 242 | 0 | 17.2–17.3 | content:(main) 10.4, browser:(main) 6.7, browser:Renderer 3.2, browser:WRScene~ilder#N 2 |

## Firefox with privacy.resistFingerprinting (as in LibreWolf)

Frame gaps here are rounded to 16.67 ms, so "over 20 ms" counts mean nothing. Only the CPU columns do.


**idle**

| Browser | Size | CPU slowdown | CPU, all processes | … without the page's main thread | Main thread ms/s | Busiest threads (first run, % of a core) |
|---|---|---|---|---|---|---|
| firefox-rfp | 1920×1080@1 (page told ratio 2) | 1× | 47–55.3% | 46.9–55.2% | 1.2 | content:DOM Worker 14.7, browser:Renderer 13.6, browser:SwComposite 13.2, browser:(main) 0.9 |
| firefox-rfp | 2560×1440@1.5 (page told ratio 2) | 1× | 33.5–36.8% | 33.4–36.8% | 0–1.2 | content:DOM Worker 11.2, browser:Renderer 10.6, browser:SwComposite 10, browser:(main) 1.1 |

**deck**

| Browser | Size | CPU slowdown | CPU, all processes | … without the page's main thread | Main thread ms/s | Frames | Over 20 ms | Longest gap ms | Busiest threads (first run, % of a core) |
|---|---|---|---|---|---|---|---|---|---|
| firefox-rfp | 1920×1080@1 (page told ratio 2) | 1× | 100.3–101.1% | 92.4–92.9% | 79.9–82.2 | 241–243 | 22–28 | 33.3 | browser:Renderer 32.2, browser:SwComposite 24.5, content:DOM Worker 20.5, content:(main) 8 |
| firefox-rfp | 2560×1440@1.5 (page told ratio 2) | 1× | 84.2–94.4% | 76.8–86.5% | 74.8–79.7 | 242 | 25–30 | 33.3 | browser:Renderer 26.7, browser:SwComposite 19.9, content:DOM Worker 15.7, content:(main) 7.5 |

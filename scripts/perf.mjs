#!/usr/bin/env node
// Repeatable performance measurement for the space background and the homepage deck.
//
//   node scripts/perf.mjs [options]
//
// For each browser, window size and CPU slowdown it measures three scenes:
//   idle    About, left alone: CPU of all the browser's processes and main-thread time
//   deck    the homepage, 8 moves 0.5 s apart (→→↓↓←←↑↑): frames over 20 ms, CPU, main thread
//   scroll  a long text page, scrolled by the mouse wheel for 4 s: frames over 20 ms, CPU
//
// Options (comma-separated lists):
//   --browsers chromium,firefox     also: chromium-new (Chromium's full browser in its new
//                                   headless mode, instead of the headless shell) and
//                                   firefox-rfp (privacy.resistFingerprinting on)
//   --sizes desktop,qhd,phone       desktop 1920×1080@1, qhd 1707×960@1.5 (a 2560×1440
//                                   screen at 150%), phone 392×751@2.75 with touch
//   --throttle 1,4                  CPU slowdown (see below)
//   --scenes idle,deck,scroll
//   --runs 2                        repeat every measurement
//   --no-space                      block space.js (the page without its background)
//   --level 2                       fix the background's quality level (space.js, "quality"),
//                                   through localStorage 'space-level'; by default it adapts
//   --motion off                    the site's motion switch off (keys.js), through
//                                   localStorage 'motion'
//   --cpus 0-11                     pin the browsers to these CPUs (taskset), e.g. the
//                                   performance cores of a hybrid CPU, for steadier numbers
//   --json file                     also write every record as JSON
//
// How each number is taken:
//   CPU: utime + stime of every thread of every process the browser started, from
//     /proc, over the measuring window, as a share of one core (100% = one core busy).
//   Main thread: Chromium, CDP Performance.getMetrics TaskDuration (wall time of the
//     renderer's main-thread tasks, so it grows with the slowdown); Firefox, the CPU time
//     of the content process's main thread (/proc, tid = pid).
//   Frames: a requestAnimationFrame loop on the page records every frame; a gap over
//     20 ms between two frames is a dropped frame at 60 Hz. Headless browsers run at 60 Hz.
//   Slowdown: Chromium, CDP Emulation.setCPUThrottlingRate (slows the renderer's main
//     thread). Firefox has no such switch: its content process (the page's main thread
//     and its workers) is put in a cgroup limited to 1/rate of one core, in 10 ms
//     periods, through `systemd-run --user --scope -p Delegate=yes`. That is the nearest
//     match, not the same thing: the main thread and the worker share the limit.
//
// Headless browsers draw and composite in software, so absolute numbers are higher than
// a GPU-composited desktop browser pays; compare runs with each other, on one machine.
// Linux only (/proc). Needs `npx playwright install chromium firefox`.

import { chromium, firefox } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HZ = Number(execFileSync('getconf', ['CLK_TCK'], { encoding: 'utf8' }).trim()) || 100;

// ---- options ------------------------------------------------------------------
const argv = process.argv.slice(2);
const opt = (name, def) => {
  const i = argv.indexOf('--' + name);
  return i < 0 ? def : argv[i + 1];
};
const list = (name, def) => opt(name, def).split(',').map((s) => s.trim()).filter(Boolean);
const BROWSERS = list('browsers', 'chromium,firefox');
const SIZES = list('sizes', 'desktop,qhd,phone');
const THROTTLE = list('throttle', '1,4').map(Number);
const SCENES = list('scenes', 'idle,deck,scroll');
const RUNS = Number(opt('runs', '2'));
const NO_SPACE = argv.includes('--no-space');
const CPUS = opt('cpus', '');
const LEVEL = opt('level', '');
const MOTION = opt('motion', '');
const JSON_OUT = opt('json', '');

const SIZE = {
  desktop: { label: '1920×1080@1', viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 },
  qhd: { label: '2560×1440@1.5', viewport: { width: 1707, height: 960 }, deviceScaleFactor: 1.5 },
  phone: { label: '392×751@2.75', viewport: { width: 392, height: 751 }, deviceScaleFactor: 2.75, hasTouch: true, mobile: true },
};
const IDLE_SETTLE = 3000, IDLE_WINDOW = 8000;
const MOVES = ['ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowLeft', 'ArrowUp', 'ArrowUp'];
const MOVE_GAP = 500;
const SCROLL_PAGE = 'projects/xrivenixai/', SCROLL_TIME = 4000;

if (CPUS) execFileSync('taskset', ['-acp', CPUS, String(process.pid)], { stdio: 'ignore' });

// ---- a static server for the repository ----------------------------------------
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.pdf': 'application/pdf', '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

// ---- processes and threads -------------------------------------------------------
function stat(file) {
  const s = fs.readFileSync(file, 'utf8');
  const f = s.slice(s.lastIndexOf(')') + 2).split(' ');
  return { ppid: Number(f[1]), ticks: Number(f[11]) + Number(f[12]) };
}
function descendants(root) {
  const kids = new Map();
  for (const d of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(d)) continue;
    try {
      const { ppid } = stat(`/proc/${d}/stat`);
      if (!kids.has(ppid)) kids.set(ppid, []);
      kids.get(ppid).push(Number(d));
    } catch { /* gone */ }
  }
  const out = [];
  const walk = (p) => { for (const c of kids.get(p) || []) { out.push(c); walk(c); } };
  walk(root);
  return out;
}
const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
// what kind of browser process this is
function kind(pid) {
  // (Chromium rewrites its command line into one string, so search the whole of it)
  const cmd = read(`/proc/${pid}/cmdline`).replace(/\0/g, ' ');
  const type = cmd.match(/--type=(\S+)/);
  if (type) return type[1];                             // Chromium: renderer, gpu-process, utility, zygote
  const comm = read(`/proc/${pid}/comm`).trim();
  if (/^(Web Content|Isolated Web Co)$/.test(comm)) return 'content';  // Firefox
  if (/ -contentproc/.test(cmd)) return comm || 'child';
  return 'browser';
}
// every thread of the browser's processes: ticks so far, keyed by pid/tid
function sample() {
  const out = new Map();
  for (const pid of descendants(process.pid)) {
    const k = kind(pid);
    let tids = [];
    try { tids = fs.readdirSync(`/proc/${pid}/task`); } catch { continue; }
    for (const tid of tids) {
      try {
        const { ticks } = stat(`/proc/${pid}/task/${tid}/stat`);
        const comm = read(`/proc/${pid}/task/${tid}/comm`).trim();
        out.set(`${pid}/${tid}`, { pid, tid: Number(tid), kind: k, comm, main: String(pid) === tid, ticks });
      } catch { /* gone */ }
    }
  }
  return out;
}
// CPU between two samples, in % of one core, in all and by process kind and thread name
function cpuBetween(a, b, ms) {
  const pct = (t) => Math.round((t / HZ) / (ms / 1000) * 1000) / 10;
  let total = 0;
  const byThread = new Map(), byProc = new Map();
  for (const [key, t] of b) {
    const d = t.ticks - (a.get(key)?.ticks || 0);
    if (d <= 0) continue;
    total += d;
    const name = `${t.kind}:${t.main ? '(main)' : t.comm.replace(/\d+/g, 'N')}`;
    byThread.set(name, (byThread.get(name) || 0) + d);
    byProc.set(`${t.kind}/${t.pid}`, (byProc.get(`${t.kind}/${t.pid}`) || 0) + d);
  }
  // the page's process: the busiest renderer (Chromium) or content process (Firefox)
  let page = null, best = -1;
  for (const [k, d] of byProc) if (/^(renderer|content)\//.test(k) && d > best) { best = d; page = Number(k.split('/')[1]); }
  let pageMain = 0;
  for (const [key, t] of b) if (t.pid === page && t.main) pageMain = t.ticks - (a.get(key)?.ticks || 0);
  const threads = Object.fromEntries([...byThread].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, d]) => [k, pct(d)]));
  // Chromium's CPU slowdown busy-waits on the page's main thread, so with it on, CPU is
  // also given without that thread
  return { cpu: pct(total), cpuNotMain: pct(total - pageMain), pageMainMsPerS: Math.round((pageMain / HZ) * 1000 / (ms / 1000) * 10) / 10, threads };
}

// ---- Firefox's slowdown: a cgroup for its content processes ---------------------------
async function firefoxWrapper(dir) {
  try { execFileSync('systemd-run', ['--user', '--scope', '--quiet', 'true'], { stdio: 'ignore' }); } catch { return null; }
  const wrapper = path.join(dir, 'firefox-in-scope.sh');
  fs.writeFileSync(wrapper, `#!/bin/sh\nexec systemd-run --user --scope --quiet -p Delegate=yes -- '${firefox.executablePath()}' "$@"\n`, { mode: 0o755 });
  return wrapper;
}
class Slow {
  constructor() { this.root = null; }
  // the scope's cgroup: processes move to main/, and the content processes to slow/
  setup(rate) {
    const top = descendants(process.pid).find((p) => kind(p) === 'browser');
    const cg = read(`/proc/${top}/cgroup`).trim().split('::')[1];
    if (!cg) throw new Error('no cgroup');
    this.root = path.join('/sys/fs/cgroup', cg);
    fs.mkdirSync(path.join(this.root, 'main'));
    // A cgroup with processes of its own cannot hand controllers to its children, and
    // Firefox may start a process while they are being moved: move, then try again.
    for (let tries = 0; ; tries++) {
      for (const pid of read(path.join(this.root, 'cgroup.procs')).split('\n').filter(Boolean)) {
        try { fs.writeFileSync(path.join(this.root, 'main/cgroup.procs'), pid); } catch { /* gone */ }
      }
      try { fs.writeFileSync(path.join(this.root, 'cgroup.subtree_control'), '+cpu'); break; } catch (e) {
        if (e.code !== 'EBUSY' || tries > 20) throw e;
      }
    }
    fs.mkdirSync(path.join(this.root, 'slow'));
    const period = Math.max(10000, 1000 * rate); // the kernel's smallest quota is 1 ms
    fs.writeFileSync(path.join(this.root, 'slow/cpu.max'), `${Math.round(period / rate)} ${period}`);
  }
  // after each load, as Firefox may have started a new content process
  apply() {
    for (const pid of descendants(process.pid)) {
      if (kind(pid) === 'content') { try { fs.writeFileSync(path.join(this.root, 'slow/cgroup.procs'), String(pid)); } catch { /* gone */ } }
    }
  }
}

// ---- in the page -------------------------------------------------------------------
const startFrames = (page) => page.evaluate(() => {
  window.__frames = [];
  window.__on = true;
  const f = (t) => { if (!window.__on) return; window.__frames.push(t); requestAnimationFrame(f); };
  requestAnimationFrame(f);
});
const stopFrames = async (page) => {
  const t = await page.evaluate(() => { window.__on = false; return window.__frames; });
  const gaps = t.slice(1).map((x, i) => x - t[i]);
  return { frames: t.length, over20: gaps.filter((g) => g > 20).length, maxGap: Math.round(Math.max(0, ...gaps) * 10) / 10 };
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- one browser, one size, one slowdown ---------------------------------------------
async function measure(browserName, sizeName, rate, run, tmp) {
  const size = SIZE[sizeName];
  const isFirefox = browserName.startsWith('firefox');
  const launch = { headless: true, ...(browserName === 'chromium-new' ? { channel: 'chromium' } : {}) };
  if (isFirefox) {
    launch.firefoxUserPrefs = browserName === 'firefox-rfp' ? { 'privacy.resistFingerprinting': true } : {};
    const wrapper = await firefoxWrapper(tmp);
    if (wrapper) launch.executablePath = wrapper;
    else if (rate > 1) return [{ browser: browserName, size: sizeName, rate, run, skipped: 'no systemd-run: Firefox cannot be slowed down here' }];
  }
  const browser = await (isFirefox ? firefox : chromium).launch(launch);
  const records = [];
  let slow = null;
  try {
    if (isFirefox && rate > 1) { slow = new Slow(); slow.setup(rate); }
    const context = await browser.newContext({
      viewport: size.viewport,
      deviceScaleFactor: size.deviceScaleFactor,
      hasTouch: !!size.hasTouch,
      ...(size.mobile && !isFirefox ? { isMobile: true } : {}),
    });
    if (NO_SPACE) await context.route('**/space.js', (r) => r.abort());
    if (LEVEL) await context.addInitScript((n) => localStorage.setItem('space-level', n), LEVEL);
    if (MOTION) await context.addInitScript((m) => localStorage.setItem('motion', m), MOTION);
    const page = await context.newPage();
    let cdp = null;
    if (!isFirefox) {
      cdp = await context.newCDPSession(page);
      await cdp.send('Performance.enable');
      if (rate > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    }
    const taskTime = async () => {
      if (!cdp) return null;
      const { metrics } = await cdp.send('Performance.getMetrics');
      return metrics.find((m) => m.name === 'TaskDuration').value * 1000;
    };
    const record = (scene, ms, a, b, t0, t1, extra) => {
      const c = cpuBetween(a, b, ms);
      const main = t0 === null ? c.pageMainMsPerS : Math.round((t1 - t0) / (ms / 1000) * 10) / 10;
      records.push({ browser: browserName, size: sizeName, rate, run, space: !NO_SPACE, level: LEVEL || null, scene, dpr, cpu: c.cpu, cpuNotMain: c.cpuNotMain, mainMsPerS: main, pageMainCpuMsPerS: c.pageMainMsPerS, ...extra, threads: c.threads });
    };
    const load = async (p) => {
      await page.goto(BASE + p);
      if (slow) slow.apply();
      dpr = await page.evaluate(() => devicePixelRatio);
    };
    let dpr = null; // what the page is told (privacy.resistFingerprinting reports 2)
    // the background's quality level at the end of a scene (space.js, "quality")
    const bg = () => NO_SPACE ? null : page.evaluate(() => Number(localStorage.getItem('space-level') || sessionStorage.getItem('space-level') || 0)).catch(() => null);

    if (SCENES.includes('idle')) {
      await load('about/');
      await wait(IDLE_SETTLE);
      const a = sample(), t0 = await taskTime(), s = Date.now();
      await wait(IDLE_WINDOW);
      const b = sample(), t1 = await taskTime(), ms = Date.now() - s;
      record('idle', ms, a, b, t0, t1, { bg: await bg() });
    }
    if (SCENES.includes('deck')) {
      await load('');
      await wait(2000);
      const deck = await page.evaluate(() => document.querySelector('.rows').classList.contains('deck'));
      await startFrames(page);
      const a = sample(), t0 = await taskTime(), s = Date.now();
      for (let i = 0; i < MOVES.length; i++) {
        await page.keyboard.press(MOVES[i]);
        await wait(s + (i + 1) * MOVE_GAP - Date.now()); // on a fixed beat, whatever a press takes
      }
      const b = sample(), t1 = await taskTime(), ms = Date.now() - s;
      record('deck', ms, a, b, t0, t1, { deck, ...(await stopFrames(page)), bg: await bg() });
    }
    if (SCENES.includes('scroll')) {
      await load(SCROLL_PAGE);
      await wait(1500);
      await page.mouse.move(size.viewport.width / 2, size.viewport.height / 2);
      await startFrames(page);
      const a = sample(), t0 = await taskTime(), s = Date.now();
      let dir = 1;
      while (Date.now() - s < SCROLL_TIME) {
        await page.mouse.wheel(0, dir * 100);
        await wait(50);
        const y = await page.evaluate(() => [scrollY, document.documentElement.scrollHeight - innerHeight]);
        if (y[0] >= y[1] - 1) dir = -1; else if (y[0] <= 0) dir = 1;
      }
      const b = sample(), t1 = await taskTime(), ms = Date.now() - s;
      const height = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      record('scroll', ms, a, b, t0, t1, { scrollable: height, ...(await stopFrames(page)), bg: await bg() });
    }
    await context.close();
  } finally {
    await browser.close();
  }
  return records;
}

// ---- run everything -------------------------------------------------------------------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'perf-'));
const all = [];
const started = Date.now();
try {
  for (let run = 1; run <= RUNS; run++) {
    for (const b of BROWSERS) {
      for (const s of SIZES) {
        for (const r of THROTTLE) {
          let recs;
          try { recs = await measure(b, s, r, run, tmp); } catch (e) { recs = [{ browser: b, size: s, rate: r, run, skipped: 'failed: ' + e.message.split('\n')[0] }]; }
          for (const x of recs) {
            all.push(x);
            if (x.skipped) { console.error(`${b} ${s} ×${r}: skipped (${x.skipped})`); continue; }
            const f = x.frames !== undefined ? `  frames ${x.frames}, over 20 ms ${x.over20}, max ${x.maxGap} ms` : '';
            if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify(all, null, 1) + '\n'); // as it goes, in case a later run fails
            console.error(`run ${run} ${b} ${SIZE[s].label} ×${r} ${x.scene}: CPU ${x.cpu}% (${x.cpuNotMain}% without the page's main thread)  main ${x.mainMsPerS} ms/s${f}${x.scrollable !== undefined ? `  scrollable ${x.scrollable}px` : ''}`);
          }
        }
      }
    }
  }
} finally {
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}

// ---- report ---------------------------------------------------------------------------
const span = (xs) => {
  const v = xs.filter((x) => x !== undefined && x !== null);
  if (!v.length) return '–';
  const lo = Math.min(...v), hi = Math.max(...v);
  return lo === hi ? String(lo) : `${lo}–${hi}`;
};
const rows = new Map();
for (const x of all.filter((x) => !x.skipped)) {
  const key = `${x.scene}|${x.browser}|${x.size}|${x.rate}`;
  if (!rows.has(key)) rows.set(key, []);
  rows.get(key).push(x);
}
const out = [];
const sys = (f) => read(f).trim() || '?';
const power = fs.existsSync('/sys/class/power_supply/AC/online') ? (sys('/sys/class/power_supply/AC/online') === '1' ? 'on AC' : 'on battery') : '';
out.push(`${os.cpus()[0].model}, ${os.cpus().length} threads, governor ${sys('/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor')}${power ? ', ' + power : ''}; ${chromium.name()} ${(await chromium.launch().then(async (b) => { const v = b.version(); await b.close(); return v; }))}, ${firefox.name()} ${(await firefox.launch().then(async (b) => { const v = b.version(); await b.close(); return v; }))}.`);
out.push(`Measured ${new Date().toISOString().slice(0, 10)}, ${RUNS} run(s) each${NO_SPACE ? ', space.js blocked' : ''}${LEVEL ? `, background at quality level ${LEVEL}` : ''}${MOTION ? `, motion ${MOTION}` : ''}${CPUS ? `, pinned to CPUs ${CPUS}` : ''}; ranges are min–max over runs. ${Math.round((Date.now() - started) / 1000)} s in all.`);
for (const scene of SCENES) {
  out.push('', `**${scene}**`, '');
  const frames = scene !== 'idle';
  out.push(`| Browser | Size | CPU slowdown | CPU, all processes | … without the page's main thread | Main thread ms/s |${frames ? ' Frames | Over 20 ms | Longest gap ms |' : ''} Background level at the end | Busiest threads (first run, % of a core) |`);
  out.push(`|---|---|---|---|---|---|${frames ? '---|---|---|' : ''}---|---|`);
  for (const [key, xs] of rows) {
    if (!key.startsWith(scene + '|')) continue;
    const x = xs[0];
    const threads = Object.entries(x.threads).slice(0, 4).map(([k, v]) => `${k} ${v}`).join(', ');
    let note = scene === 'deck' && x.deck === false ? ' (strips, no deck)' : '';
    if (x.dpr && x.dpr !== SIZE[x.size].deviceScaleFactor) note += ` (page told ratio ${x.dpr})`;
    out.push(`| ${x.browser} | ${SIZE[x.size].label}${note} | ${x.rate}× | ${span(xs.map((y) => y.cpu))}% | ${span(xs.map((y) => y.cpuNotMain))}% | ${span(xs.map((y) => y.mainMsPerS))} |${frames ? ` ${span(xs.map((y) => y.frames))} | ${span(xs.map((y) => y.over20))} | ${span(xs.map((y) => y.maxGap))} |` : ''} ${span(xs.map((y) => y.bg))} | ${threads} |`);
  }
}
console.log(out.join('\n'));
if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify(all, null, 1) + '\n');

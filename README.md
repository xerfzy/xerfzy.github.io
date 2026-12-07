# xerf

## Where things are

```
index.html                      homepage: one row of cards per directory (a deck on wide screens), then recently updated
about/index.html                About
projects/index.html             all projects
projects/<category>/index.html  one page per category (systems, graphics, mobile, games, ai, robotics, web)
projects/<slug>/index.html      project detail pages
experiments/index.html          Experiments and Archive (with the filter)
research/index.html             Research and Publications
resumes/index.html              Resumes page; the PDFs are in resumes/pdf/
404.html                        not-found page (links are root-absolute: /about/ etc.)
sitemap.xml, robots.txt         edit by hand when you add or remove a page

assets/css/site.css             the only stylesheet (colours are at the top, in :root)
assets/js/keys.js               keyboard movement, the homepage deck, the key-hint bar and fast link opening, on every page; pages work without it
assets/js/space.js              the space background (ascii.rest's starfield and an ASCII black hole), drawn in a worker on two canvases behind every page
assets/js/filter.js             Experiments filter; the page works without it
assets/images/                  project images (WebP)
assets/documents/               patent publication PDF
assets/favicon.svg

resumes/sources/*.typ           resume sources (Typst)
scripts/check.mjs               static checks
scripts/check-external-links.mjs
scripts/build-resumes.sh        builds and checks the five resume PDFs
tests/site.spec.mjs             Playwright browser tests
docs/                           technical overview (ARCHITECTURE.md), project audit, decisions, keyword matrix, performance report
```

Every page repeats the same header (`xerf — KISP` title and nav) and footer, and loads `assets/js/keys.js`. If you change one of those, change it on every page, for example with a search-and-replace across `*.html`. Links are relative: a page one folder deep links home with `../`, two folders deep with `../../`.

## Preview

```sh
python3 -m http.server 8000            # then open http://127.0.0.1:8000/
```

Use a local server rather than opening files directly. Links point at folders (`projects/`), and over `file://` the browser shows a folder listing instead of `index.html`.

## Adding things

- **A project.** Add an `<li id="slug">` entry to its category page (`projects/<category>/index.html`) and to `projects/index.html`. On the homepage, add a card to that category's row (`<li><a class="card" href="./projects/<category>/#slug">`, or `./projects/<slug>/` if it has a detail page, with a title, up to three tags joined by `&nbsp;· ` and a `<span class="ds">` holding the first sentence of the entry's description, copied word for word) and raise the row's count by one. The description shows only on the large centred card of the deck. If it is an experiment, coursework or archive entry, also add it to `experiments/index.html` and raise the Experiments and Archive count.
- **A detail page.** Copy an existing `projects/<slug>/index.html` to a new folder, change the text, link to it, and add its URL to `sitemap.xml`. Images go in `assets/images/` as WebP, with `width`, `height`, `alt` and `loading="lazy"`.
- **An update.** Add a dated `<li>` at the top of "Recently updated" on the homepage.
- **A resume.** See `resumes/README.md`.

`node scripts/check.mjs` catches the usual slips: a homepage row whose count or cards don't match its category page, a card description that no longer matches its entry, a page missing from the sitemap, a broken link or anchor, invalid HTML.

## The homepage deck

On screens at least 64rem wide with a mouse and keyboard, `keys.js` adds `.deck` to the rows and the homepage becomes a deck. The selected card sits large in the middle of the window, every other row keeps its remembered card in the same column, and the arrows (or `hjkl`) slide the rows so the next card passes through the centre. It opens on About, the middle card of the middle row (`05 / Index`, marked `<li class="me">`). Each row starts on its middle card. A click on a card away from the centre brings it there, and a click on the centred card opens it. Phones, tablets and narrow windows keep the sideways-scrolling strips, as does the page without JavaScript.

The sizes are custom properties at the top of the deck section in `site.css`. Positions are `calc()`s of those sizes and two indices set by the script (`--i` for the row, `--m` for each row's card). The centred card's height (`--need`) is measured by the script.

## Checks

```sh
npm install                            # dev tools only: Playwright, axe-core, html-validate
npx playwright install chromium        # once

node scripts/check.mjs                 # HTML validity, links, counts, sitemap, privacy grep
npx playwright test                    # overflow 320-1920 px, axe, keyboard, filter, PDFs, screenshots
node scripts/check-external-links.mjs  # every external URL in the pages and resume PDFs
bash scripts/build-resumes.sh          # rebuild and text-check the five resume PDFs
```

`scripts/check.mjs` also reads an optional, git-ignored `.private-patterns` file (`label<TAB>regex` per line) for identifiers that must never be published but should not be written into a public script either.

Lighthouse:

```sh
CHROME_PATH=$(ls ~/.cache/ms-playwright/chromium-*/chrome-linux64/chrome | head -1) \
  npx lighthouse@12.8.2 http://127.0.0.1:8000/ --preset=desktop --view
```

## Deploying to GitHub Pages

The site is the repository root, so Pages needs no build step. `.nojekyll` is included.

1. Run the checks. Commit.
2. To serve at `https://xerfzy.github.io/`, rename this repository to `xerfzy.github.io` and enable Pages from the `main` branch root.
3. To serve elsewhere, replace `https://xerfzy.github.io/` in the canonical/`og:url` tags, `sitemap.xml` and `robots.txt`, and the root-absolute links in `404.html`. Relative links work at any path.

Pages serves the whole branch, so `docs/`, `resumes/sources/` and `scripts/` are public too. They contain nothing private (`scripts/check.mjs` verifies this). Locally, `Text File.txt` and `.private-patterns` are git-ignored.

GitHub Pages cannot set HTTP headers. The CSP is therefore a `<meta>` tag, and `frame-ancestors` and HSTS are not available. Its `script-src` has `'inline-speculation-rules'` so that `keys.js` can add speculation rules (below); that keyword allows only the JSON rules, never inline code.

## Instant navigation

`keys.js` gets the next page before it is opened. In Chromium browsers, speculation rules prerender a page of the site while the pointer rests on its link (added by `keys.js` after 200 ms, since it sets the `href` aside then so the browser shows no address in the corner; see `docs/CONTENT_DECISIONS.md`) or a finger presses it, and fetch the page whose link the keyboard has selected (on the deck, also the centred card on load). Other browsers fetch the page into the HTTP cache on hover and touch, with the shared stylesheet and scripts: GitHub Pages lets browsers keep them for 10 minutes, and after that the next page would wait for a check on the stylesheet before showing anything. PDFs are never fetched ahead. The pages keep no `unload` handlers, so Back and Forward come from the browser's back/forward cache.

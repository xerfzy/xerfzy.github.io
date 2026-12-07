# Content decisions

This records choices made while rebuilding the site and resumes, so that they can be revisited deliberately rather than by accident. The evidence for each project is in `PROJECT_AUDIT.md`.

## Identity and contact
- The site identity is **xerf**. The title is "xerf"; the brief's "A Guide to My Work" subtitle was dropped at the owner's request. The tagline is "KISP — Keep It Secure, Performant." (verbatim). The full name appears on the About page, the research record and the resumes.
- **Email conflict.** The September 2026 resume PDF used `srecibi@gmail.com`; the previous site (commit b376a4a) and the account use `srecibi9@gmail.com`. The owner confirmed **srecibi9@gmail.com**, and it is used everywhere.
- **Not on the resumes:**
  - phone and location: `resumes/sources/common.typ` has placeholders set to `none`;
  - the registration number: never published.
- **On the resumes:** email, GitHub, LinkedIn (`linkedin.com/in/sre-cibi-varsshan-k-34149a287`, supplied by the owner) and the portfolio address `xerfzy.github.io`.
- **GitHub.** Earlier account handles that still appear in some repository READMEs are not linked. Only `github.com/xerfzy` and `github.com/thenamelessone888` (the TrackMania RL repository) are used.

## Base URL and hosting
- The base URL is `https://xerfzy.github.io/`. Canonical links, `og:url`, `sitemap.xml` and `robots.txt` use it.
- That address only works once this repository is renamed to `xerfzy.github.io`. The rename is the owner's decision and has not been done.
- All internal links are relative, so the site also works at the repository's current project-site subpath or any other subpath. The 404 page uses root-absolute links, because it is served for missing paths at any depth.

## Categories
The seven requested categories are kept unchanged. Each project has exactly one canonical category.

| Category | Projects | Notes |
|---|---|---|
| C++ and Systems | censface-cpp, eos-oneplus-nord, DSA_H | eos-oneplus-nord is Bash/Linux tooling for Android devices. It is filed under systems because the work is Linux-side verification, not app development. |
| Graphics and GPU Computing | ChaCha20 GPU encryption, both ray marchers, CPU ray tracer, learning-vulkan, learning-opengl | ChaCha20 is filed here, not under security: the engineering is the GPU compute mapping. |
| Android and Mobile | XrivenixAI, Censface, AgriEdge | XrivenixAI runs an LLM, but it is an Android app first (as the brief requires). |
| Games and Interactive Software | Doofus Diary, Slot Machine, FPS controller | |
| AI and Machine Learning | TrackMania TD3, Space Shooter DQN, Legal Case Similarity (xai-v2), Breast Cancer classification, Image Guessing Game | **Image-gen moved here from "Web and experiments".** Its code runs a local Stable Diffusion pipeline and embedding-similarity scoring; the Flask front end is incidental. |
| Robotics and Embedded Systems | Multi-UAV Monitoring Prototype, ESP32-CAM ORB Features | |
| Web and Other Software | Knapsack Visualisation, Novr | |

## Tiers
- **Featured:** censface-cpp, eos-oneplus-nord, ChaCha20 GPU encryption, the fragment-shader ray marcher, XrivenixAI. Each has working code, documentation and verifiable detail.
- **Research:**
  - TrackMania TD3, which has research-style experiment manifests;
  - the Multi-UAV prototype, which is related engineering work for the published patent application.
- **Project:** CPU ray tracer (guided by a book), Censface, AgriEdge (team), Doofus Diary, Slot Machine.
- **Coursework:** Space Shooter DQN (a course review PDF is committed), Breast Cancer classification (a report is committed), Knapsack Visualisation.
- **Experiment:** compute-shader ray marcher, learning-vulkan, learning-opengl, FPS controller, xai-v2, ESP32 ORB.
- **Archive:** DSA_H (team fork), Image Guessing Game, Novr (team).
- ChaCha20 stays Featured despite the open uniform-type issue. Its page states the issue and the fix plainly instead of hiding it.

## Naming
- Display titles drop the `-vc` / `-v-` suffixes from repository names. Repository URLs are unchanged.
- **XrivenixAI.** The repository is named XrivenixAI; the app label, APK and README use "XrvinexAI". The site uses the repository name and states the app label once on the detail page.
- **Doofus Diary** is the game in `HW_2026_Test`. **AgriEdge** and **Novr** are marked "(team project)".

## Authorship and scope
- **AgriEdge.**
  - A fork of a teammate's repository for a three-person project.
  - Only this author's commits are described: Android BLE fixes and framing, live data, UI, server panel and deployment.
  - The ML models were trained by a teammate and are not claimed.
- **DSA_H** is a team fork. Only the BST and linked-list deletion contributions are claimed.
- **Novr** is a team project. Only the image-generation feature on the Enso page is claimed.
- **qmmp-staging** is a fork with no commits by this author, so it is not listed.
- **censface-cpp** is described as a port of an earlier, unpublished project by the same author.
- **The FPS controller** has only a demo video on the author's channel. It is listed as "video only". Its movement features are not claimed in resumes.
- **Hitwicket and the Slot Machine.** The Hitwicket challenge entry and the Slot Machine assignment are described as a challenge submission and an assignment. No internship or employment is implied.

## Patent and the related project
- The research page gives the formal record (application and publication numbers, dates, journal number, inventors, applicant, classification) and links the official PDF.
- The status reads **"Published patent application. Not granted."**
- The title is kept as published, including the spelling "Crowed", with a note saying so.
- The Multi-UAV page is called "related engineering work". It lists what the prototype does (simulated telemetry, geofencing, ORB keypoints on recorded video) and explicitly lists the disclosed features it does **not** implement.

## Claims and numbers
Claims are marked in the audit as verified in source, README-reported, or unverified. Rules applied:

- Numbers measured by the author and recorded in a repository (XrivenixAI tokens/s and time to first token; censface-cpp timestamp, audio and memory checks) are used with the device or conditions stated.
- ChaCha20's "200–500 MB/s" is not used anywhere as a result, because no timing code exists.
- README claims contradicted by the source are not repeated:
  - SDF subtraction and intersection;
  - "trails" on Doofus Diary platforms;
  - "tracking and mapping" in the ESP32 experiment;
  - "ANN" for FAISS `IndexFlatIP`;
  - the Wisconsin dataset description in the breast-cancer README.
- The TD3 results are described as a plateau, and curriculum learning as implemented but not evaluated.
- The breast-cancer accuracies are labelled as single-run coursework results. The xai-v2 metrics (six demo cases) are not used.

## Things found while auditing (owner to decide)
These are noted on project pages where relevant. The external repositories were not modified.

- ChaCha20: the `uint` uniforms are set with `glUniform1i`; this should be fixed with `glUniform1ui` plus an RFC 8439 test vector. The dispatch is also about 128× oversized.
- Compute ray marcher: `ComputeShader::setFloat` takes an `int`, which is the likely cause of the animation stutter.
- Several READMEs link old usernames or GitHub Pages addresses that now return 404. The working demo addresses are on `xerfzy.github.io`.
- Repository-hygiene issues that should not be published in detail were reported to the owner privately.

## Writing
The Writing section was removed at the owner's request: the index, the four notes (ChaCha20, ray marching, censface-cpp pipeline, TD3) and the link to the ClickFix threat report. They are recoverable from git history.

## Removed from the old site
The removed items are still in git history:

- the Orion pages (`about.html`, `blog.html`, `projects.html`, `resume.html`);
- `css/` (Google Fonts import, card grid, reveal animations);
- `js/` (an empty `background.js`, client-side card rendering, scroll-reveal);
- the placeholder LinkedIn link;
- `assets/resume.pdf`, superseded by the five generated resumes and recoverable from commit b9898e1.

## Site format
- The site was first produced by a generator (`scripts/build.mjs` reading `content/*.json`). At the owner's request it is now plain hand-edited HTML: the generator and `content/` were removed, and the generated pages became the source. They are recoverable from commit 28e3a04.
- Look (redesigned December 2026 from the owner's mockup): terminal dashboard. Hairline rules, boxed cards and system monospace text. No web font: the CSP has no `font-src`, and Google Fonts were removed earlier.
- Colours (December 2026, at the owner's request: black and white again, after ascii.rest's light and dark sets were tried; before them a short-lived acid green on black and a pink, green and violet palette). Black and white, whatever the system's setting: white `#fff` text and card borders on black. The selected card and the focused box invert to black on white. Secondary and dim text, separators and the deck's far cards are greys: on black, `#b3b3b3` (10:1) and `#949494` (6.9:1); on white, `#4d4d4d` (8.5:1) and `#5e5e5e` (6.5:1). Badges are outlined, not filled. Pages declare `color-scheme: dark`, which also matters on phones: browsers that darken light pages (an option in Chromium-based Android browsers) darken the text of a page that declares only light, but not its canvas, which left light-grey text on the light ascii.rest background unreadable. The site keeps its system monospace font. Printing is black on white. The resume PDFs keep their own print styling.
- No link address in the corner (December 2026, at the owner's request): browsers show a link's address in the bottom corner while the pointer rests on it or the keyboard has focused it, and the homepage deck keeps a card focused, so an address sat over the key bar. A link with no `href` has no address, so `keys.js` sets the `href` aside (`data-href`, with `role="link"` and `tabindex="0"`) just before the browser would look: on `pointerover`, and before keyboard focus moves (the arrow keys, and the stop Tab is about to reach). The timing comes from the engines' source. Firefox shows the address as `mouseover` or `focus` arrives, before page handlers, and clears it on blur only from a link that still has its `href`. Chromium looks after the page's handlers. A link focused any other way keeps its `href` until it loses focus, so it shows its address as usual and the browser can clear it. The `href` comes back in the click and middle-click handlers (both engines read it after them), for the right-click menu, for Enter and when the link is left, so new tabs, Ctrl/⌘ and Shift clicks and "copy link" stay the browser's own. Because the browser's own hover prerender needs an `href`, `keys.js` adds that prerender itself after the same 200 ms. Every link is treated this way, including GitHub, LinkedIn and email. Touch is left alone (it has no corner address), and without JavaScript links are plain. The browser tests check that no link has its `href` when `focus` or `mouseover` reaches it; only Chromium was available to run them.
- Space background (December 2026, the owner asked for "minimal space" with ASCII black holes, then for ascii.rest's starfield back after it was taken out for lag): ascii.rest's starfield (ported, MIT licensed, notice kept in `assets/js/space.js`) flying out of one ASCII black hole (shadow, photon ring, the lensed far side of the disk over the top, and the near side crossing in front). Stars rush out from the black hole and streak past the edges of the window. The black hole sits right of the text column on wide screens, and lower and fainter on phones. Changes from the original starfield: slower, 30% of its density and half-length streaks, because they cross text here; and it leaves the black hole's cells. Glyphs are greys up to `--art` (`#6c6c6c`; white text on it is 5:1), and cards are 60% black glass over them. Cost: everything is drawn in a worker (the same file run as one, on canvases handed to it with OffscreenCanvas), so the page's own thread never waits for it and keys, clicks, scrolling and the deck stay quick; browsers without OffscreenCanvas draw it on the page. Each frame draws only the cells that changed: the stars at 20 frames a second and the black hole's disk at 10, for as long as the page is shown. (8.0 timed its frames and slowed down, then stopped, when they looked slow. LibreWolf rounds clocks to 16.7 ms against fingerprinting, so there every frame looked slow and the stars stopped within seconds. The beat is now fixed.) Measured on About at 1920×1080 (Chromium), the page's thread spent about 140 ms a second on the background when the starfield was drawn there (6.0) and about 1 ms now. Two other designs were measured and dropped: the starfield as text (a line of glyphs per row, or an element per star) cost more than the canvas, in Chromium, Firefox and on a phone, because browsers restyle and lay out text on the page's thread. The picture follows the clock, so it is the same on every page. It is still with reduced motion, hidden in print and with forced colours, and hidden from screen readers. It is decoration, so the homepage's "no pictures" rule allows these canvases. The browser tests hide them while axe checks contrast, because axe cannot see through a canvas, and read them from screenshots, because the worker owns them.
- Homepage: one row per directory with its count. The order is `01 / Systems`, `02 / Graphics & GPU`, `03 / Mobile`, `04 / Games`, `05 / Index`, `06 / AI & ML`, `07 / Robotics`, `08 / Web`, `09 / Research`. "Recently updated" is kept below the rows, although the mockup did not show it.
- Homepage deck (December 2026, from the owner's sketch of a grid of panels around a large centre panel): on screens at least 64rem wide with a mouse and keyboard, the selected card sits large in the middle of the window and the arrows slide the rows so the next card moves through the centre. Row labels stay at the left edge.
  - The Index row moved to the middle and About to the middle of that row, so the page opens with About in the centre and two cards on either side.
  - The large card shows more than the small ones. For projects this is the first sentence of the entry's description, copied word for word (`scripts/check.mjs` checks this). For About it is the name, education, interests and the "re-inventing the wheel" line from the About page. This reverses the earlier "no introduction on the homepage" choice at the owner's request; it is text inside the About card, not a paragraph.
  - The full name now also appears on the homepage, in the About card.
  - Speed (December 2026, the owner asked for everything to feel instant): the slide takes 0.3s and starts fast. On wide screens the rows stay hidden until the script has made them a deck, so a slow first load never shows the strips and then jumps; without the script they appear as strips after 3s. Pages are fetched or prerendered ahead (see the README's "Instant navigation"), which added `'inline-speculation-rules'` to every page's CSP.
  - Phones, tablets and narrow windows keep the strips: a strip of cards per row that scrolls sideways when a row has more cards than fit, with part of the next card at the edge. Two cards are in view on tablets and laptops, three on desktops without a mouse, one on phones. The arrows are the deck's main control and phones have none.
- Lists on other pages (categories, projects, experiments, research, resumes) use the same boxes in a wrapping grid. Text pages keep an 80-character measure.
- Keyboard, modelled on the niri window manager (`assets/js/keys.js`): on the homepage ↑↓/jk move between rows and ←→/hl between cards, each row remembers its focused card, Enter opens (the selected card on load is About), `/` searches and Esc clears the search. On list pages the arrows move between boxes by position. On text pages j/k scroll and g/G jump to the top or end. Esc goes up one breadcrumb level. Nothing is focused on load, the Tab order is unchanged, and keys typed into a form field or pressed with Ctrl, Alt or Meta are never captured.
- The key-hint bar at the bottom is added by the script, so it never shows without JavaScript. It is hidden on touch screens unless a keyboard opens search.

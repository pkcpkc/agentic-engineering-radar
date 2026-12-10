# Agentic Engineering Radar

A static, JSON-driven radar of the tools, workflows, and checks that let coding
agents build, test, and ship software. Use the data-source dropdown to switch
between the `ios-android-kmp` tool and testing recommendations (the default),
`human` (a lifecycle map of the
[Human AI dev rig](https://github.com/gethuman-sh/human)), and the
[Claude AI-native SDLC playbook](https://claude.com/resources/articles/the-ai-native-sdlc-playbook).

## Run locally

From this directory, serve the `radar/` folder:

```sh
python3 -m http.server 8000 -d radar
```

Open <http://localhost:8000>. Serving over HTTP is needed because the page
loads the JSON with `fetch`.

## Tests

Install the development dependency and run the test suite:

```sh
npm install
npm test
```

## Check data and refresh GitHub metadata

```sh
npm run check                                       # validate all data files, no network
npm run github-meta                                 # validate, then refresh stars and license
node scripts/github-meta.mjs radar/data/human.json  # refresh one file
```

The refresh reads each item's GitHub `url`, fetches the repository from the
GitHub API, and writes the `github` object in place. It warns when a
repository has moved or is archived, and keeps the previous values when a
request fails. Set `GITHUB_TOKEN` to raise the API rate limit; otherwise the
script uses `gh auth token` when the GitHub CLI is signed in, and falls back to
unauthenticated requests (60 per hour).

## Project structure

```
radar/              static site, deployed as-is to GitHub Pages
  index.html
  favicon.svg
  css/styles.css
  js/               ES modules, entry point app.js
  audio/ping.mp3
  data/             radar JSON files and radar.schema.json
scripts/            development helpers, not deployed
tests/              Vitest suite
```

- `js/app.js` synchronizes the selected radar source with the URL and loads its data.
- `js/radar-view.js` validates data and assembles the chart and item popover.
- `js/radar-svg.js` builds the SVG radar; `js/zoom-controls.js` handles pan and zoom.
- `js/radar-sound.js` plays the sweep ping; `js/radar-constants.js` holds layout
  and color constants.
- `js/radar.js` contains source configuration and radar validation; `js/dom.js`
  provides shared HTML and SVG element helpers.

## Radar data

- Each source has a JSON file in `radar/data/` and uses the same radar schema.
- `radar/data/radar.schema.json` defines the JSON Schema; the tests validate every
  shipped dataset against it, and the app validates loaded data before rendering.
- Share or bookmark a source with `#ios-android-kmp`, `#human`, or
  `#claude-playbook`; the dropdown and browser back/forward navigation stay in
  sync with the URL.
- `stages` defines the lifecycle quadrants; each has a display name.
- An optional `filters` list adds a platform filter to the radar core, for
  example `KMP`, `Android`, and `iOS` on `#ios-android-kmp`. Tag an item with
  `platforms` (filter ids) when it applies to specific platforms only. Items
  without `platforms` are platform-neutral and show under every filter. The
  selected filter is part of the URL, for example `#ios-android-kmp/ios`, and
  is replaced in place, so filter changes do not add history entries.
- Each `items` entry belongs to a stage and uses one radar status:
  `adopt`, `trial`, `assess`, or `hold`.
- Add an optional `url` to an item to show a link to its software in the hover
  card. The selected source's reference URL appears below the data-source
  selector, if it has one. Links open in a new tab.
- Items with a GitHub repository `url` can carry a `github` object with the
  repository's `stars`, `license` (SPDX id, `"Other"`, or `null`), and the
  `checked` date. The hover card shows it below the link, for example
  `★ 16.6k · Apache-2.0`. Do not edit it by hand; refresh it with the helper
  script below.
- Item names remain visible beside their radar points, following each point's
  radial direction outward. Labels flip on the lower half of the radar to stay
  readable. Hover a point or
  keyboard-focus it to open its detail card.
- Give each stage and item a unique `id`.

The radar has one quadrant per lifecycle stage and four status rings ordered
from the center outward: **Adopt**, **Trial**, **Assess**, and **Hold**. Their
labels appear on the upper vertical segment divider, centered within their
respective rings. Within each stage, items sharing a status are evenly spaced
along that status ring; when a ring holds more than three items, they alternate
between two radial lanes. With filters, the core shows an **All** disk and one
ring segment per filter. Click a segment, or use the arrow keys, to show only
matching and platform-neutral items; the sweep then runs again to reveal them.
Item numbers stay the same under every filter. Without filters, clicking the
core runs the sweep. Hover anywhere within a ring band to highlight that
status across all lifecycle stages and gray out the other rings. Focusing an
item or hovering a status label highlights its ring as well. Item labels are
centered on their markers' radial axes and wrap more tightly when they would
overlap a stage heading. Use the mouse wheel or a pinch gesture to zoom, and
drag to pan; reverse the wheel or pinch to zoom back out. Each lifecycle stage
label follows a larger, concentric curve outside the radar and is centered on
its segment.

The example statuses are illustrative, not an assessment of your team's
current tooling. The model proxy and router are combined as a single
**Model gateway** capability to avoid listing overlapping roles.

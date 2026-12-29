# Fishin' Control

Go / no-go fishing windows for a small boat between Baffle Creek and Walkers Point,
Queensland. Static site: no build step, no runtime dependencies, no third-party requests
besides the forecast itself and the Flight log's history files (on this repository).

## Deploy (GitHub Pages)

Add file → Upload files → select **every file** in this folder (Ctrl+A in the file
picker) → Commit. The site files are deliberately all at the top level, because GitHub's
web uploader cannot upload folders. The `tests/` and `tools/` folders are for development
only; the site works without them.

Settings → Pages → Deploy from a branch → `main` → `/ (root)`.

The hidden `.github` folder (the daily data feed check, the daily history update and the
test run) cannot go
through the web uploader. Changes to it come through a pull request: open it on GitHub
and press **Merge pull request**. Uploading the site files never touches it.

The site uses ES modules, so it must be served over http(s). Opening `index.html` by
double-clicking will not work — use the single-file preview for that (see below). If the
loading screen sticks on "Mission software · Loading" and a "files are missing" note
appears, a `.js` file did not upload; a page with no styling at all means `styles.css`
did not.

## How it works

```
getData()          data.js    fetch from Open-Meteo, validate, report each source's status
   ↓ raw
build(raw, ctx)    model.js   per-point series → per-ramp worst case → scored days
   ↓ { days, past }
render()           ui.js      state → HTML; clicks → ACTIONS → state → render()
```

| File          | Job                                                                              |
| ------------- | -------------------------------------------------------------------------------- |
| `config.js`   | Limits, tuning weights, **every upstream model ID**, ramps, sample points, links |
| `data.js`     | Network requests (all sea grid cells, all in parallel), parsing, sample data     |
| `model.js`    | The go / no-go rule (`passes`), scoring, windows, tides, probability. Pure       |
| `advice.js`   | Sessions, techniques, catch-log patterns. Pure                                   |
| `history.js`  | The Flight log's stored days: how a day is stored, read back and summed. Pure    |
| `astro.js`    | Sun and moon. Pure                                                               |
| `ui.js`       | Rendering and click handlers (the "Flight Deck" screens)                         |
| `store.js`    | The single `state` object and localStorage                                       |
| `app.js`      | Entry point: startup, refresh, install, service worker                           |
| `closures.js` | Queensland closed seasons for this coast, from DPI's published dates             |
| `alerts.js`   | Go-day detection and the state shared with the background worker                 |
| `map.js`      | The chart: coastline, your 20 km range, ramps, rings                             |
| `art.js`      | Species pictures: maps each species to its `species-*.webp`                      |
| `sw.js`       | Offline support; flags saved forecasts so they are never shown as live           |

Assets, all at the top level: `species-*.webp` (26 pictures), `logo-128.webp` (header), `logo-448.webp` (loading screen),
`icon-*.png` (favicon, notifications, install), `font-*.woff2` (Outfit and Space Grotesk,
self-hosted under the SIL Open Font License — see `fonts-OFL.txt`). The chart's coastline
is GSHHG full-resolution data (LGPL — see `coastline-LICENSE.txt`), embedded in `map.js`.

### Rules worth knowing before changing anything

- **The limits are compared in exactly one place:** `passes()` in `model.js`. Charts,
  scores, windows and the ensemble probability all call it. Swell meets the limit as
  `swellCheck()`: weighted for period, never less than the forecast height. The height is every
  swell in the forecast added together (`combinedSwell()`), not only the biggest one; where the feed names only
  the biggest, as the archive does before mid-2025, it is the whole sea less the wind chop.
- **A GO needs a launch window.** A ramp with no 2-hour window scores `capNoWindow` (74)
  at most and ranks below any ramp with one. Windows also end at an hour with no wind or
  gust figure (`gap`) and at a forecast thunderstorm (`windowRules()` in `model.js`).
- **A day with no swell forecast is never a GO.** An hour missing inside a swell forecast
  reads as 0 m (Ashley's choice), but a day the forecast doesn't reach at all, because the
  service is down or the phone's saved copy has run out, is marked `noWaves` and capped at
  `capNoWaves` (55).
- **The daily score is the best ramp's launch score,** held down only by the caps
  (`day.caps`). Bite is shown beside it and never moves the call. When a Go doesn't cover
  every ramp, the top card names the ones it does and the no go ones (`rampLine()`).
- **No go ramps are spread by how far over they are.** A ramp with no hour inside the
  limits scores 25 at most, falling to 0 as its five closest hours reach two and a half
  times a limit (`overLimit()`, `overLimitFull`). It never decides a call.
- **A window that has closed is over.** `mainWindow()` in `model.js` picks the window a
  ramp's figures describe (the longest; today, one still to come), and the top card, the
  panel, the site tags and the alerts all use it. `dayCall()` in `ui.js` turns today's
  call to "Window closed" after the last one.
- **Sampling is offshore.** Each ramp is sampled at 2, 10, 15 and 20 km along its run-out
  bearing; go / no-go uses the worst of the outer three. See `POINTS` in `config.js`.
- **Mind the request budget.** Open-Meteo's free tier counts every location as a call
  and limits calls per minute. Only the two primary requests need all 20 points; anything
  that reads one point should request one point. A refresh currently costs ~50 calls.
- **Every Open-Meteo request sets `cell_selection=sea`.** The default is `land`, which
  under-reads offshore wind.
- **Model IDs live only in `MODELS` in `config.js`.** When Open-Meteo renames a model,
  fix it there. Variables are read with `pickVar()`, which tolerates model-suffixed keys.
- **Everything interpolated into HTML goes through `esc()`.** A Content-Security-Policy
  in `index.html` blocks inline script as a second line of defence.
- **Add a control** by writing a handler in `ACTIONS` (`ui.js`) and a `data-act`
  attribute in the markup. No inline `onclick`.
- **Closures carry dates, not rules of thumb.** `closures.js` lists the department's
  published dates and records when they were checked; the app warns when they run out.
- **The service worker is a module** (`register('sw.js', { type: 'module' })`) so it can
  import `data.js` and `model.js` for background go-day checks. Anything it imports must
  not touch the DOM or localStorage.
- **Weak signal opens the phone's copy.** `sw.js` waits 3 seconds for the app's files and
  10 for a forecast, then uses what is saved. The forecast wait must stay under
  `fetchTimeoutMs`, or the page gives up first and shows sample data.
- **Soft adjustments never move the line.** Northerlies, wind against the tidal current
  and storm risk (`softPenalties()` in `model.js`) lower the ranking score by a few points;
  only `passes()` decides GO / NO GO. A forecast thunderstorm ends a launch window, but
  storms still show as a HOLD on the caution and advisory panel at most.
- **Fishing hours** run from an hour before sunrise to an hour after sunset
  (`fishBeforeSunrise` / `fishAfterSunset` in `TUNING`).
- **Rivers are scored separately** (`riverScore()`): tide, moon and rain first, then the
  strongest gust 2 km out, which takes off 10 points from 21 kn and 20 from 30 kn. The base
  is low because two tide turns and an overhead moon are worth 15 points on nearly every
  day. The Forecast tab switches between Ocean and Rivers.
- **Changing a score means scoring the Flight log again.** Raise `SCORE_RULE` in
  `history.js`; the next History update (about ten minutes, on GitHub) redoes all three
  years, newest month first.
- **Never put real fishing marks in the code**: the site is public. (The My marks tab was
  retired for the Flight log; the app deletes any marks list a phone still holds.)
- **The Flight log is built on GitHub, not on the phone.** `tools/history.js`, run each
  morning by `.github/workflows/history.yml`, fetches yesterday from Open-Meteo's archive,
  scores it with the app's own `build()` at the standard limits, and saves
  `summary.json` (one row per day, about 115 KB for three years) and
  `hours/YYYY-MM.json` (each ramp's hours, for the Day view) to the `history-data`
  branch. Nothing older than three years is kept. The app reads them from
  `raw.githubusercontent.com` only when the Flight log tab opens, and the service worker
  keeps a copy for offline. The first run fills all three years (about ten minutes);
  run it by hand from Actions → History update → Run workflow. A day with holes in its
  wind, gusts or swell is left out, not guessed. The run saves only when it ends with
  about as many days as it started with, and shows red when the newest day is more than
  three days old.
- **`rebuild()`** recomputes the model and repaints; **`render()`** only repaints, and
  keeps open panels, keyboard focus and a half-typed field where they were.
- **Back button:** the Forecast is the bottom of the pile (`move()`, `goHome()` and
  `onBack()` in `ui.js`). A new tab or a screen that opens on top of another goes through
  `move()`, so Back never leaves the app by surprise.
- **The catch log exists only on the phone.** Change it through `storeLog()`, which leaves
  it alone if the phone refuses the save. The form's draft is stored as it is filled in.
- **Releasing:** bump `APP_VERSION` in `config.js`, `VERSION` in `sw.js` and `version` in
  `package.json` together (the tests check they match). The version bump is what makes
  phones replace cached images and fonts, which are served cache-first.
- **Look and feel ("Flight Deck", 6.0):** square panels on a chart grid, spaced capital
  headings (`sect()` in `ui.js`), corner brackets (`--brackets` in `styles.css`). Green,
  amber and red mean GO, HOLD and NO GO and nothing else; light blue is the
  interface. Each reading turns green and amber at the same lines as its own words
  (`LINES` in `util.js`): ocean scores at the verdict's 75 / 42, river scores at 70 / 40,
  Bite at its lamp's 60 / 45, and the Models % takes its Models lamp's colour. Nothing
  uses outlined text. The page reads from the top: the daily score, then the 7-day
  forecast, then the caution and advisory panel and the detail below it. Under the Ocean
  daily score sits the bite (and the launch score, on a day something holds it down), and beside it the best
  ramp's figures (`.readout`). On both pages the panel is an annunciator (`.annun`): a
  navy bezel with corner screws holding a glowing glass key per station, the call small
  above the station name. Phones get a bottom sections bar; from 900 px wide the layout
  spreads into columns (`.deck`, `.col-a/b/c`, `.tmsec`, `.advsec`, `.grid`). The Ocean
  page is a grid (`.deck.ocean`) so nothing leaves a hole: the countdown runs as a strip
  under the score and chart, then the panel, with the launch sites after it, or beside it
  in a third column from 1180 px. The day's closed-season cards sit in a row of
  their own (`.notes`) under the sites (Ocean) or the panel (Rivers), so a long day never
  stretches the sites column and spreads the score, countdown and panel apart. The cards
  below sit in rows whose neighbours end near enough level (`.deck > .grid`, by
  `grid-template-areas`). Text is 12 px or more, and anything tapped on a phone is 48 px
  tall (44 for the species chips and links). Chart limits are drawn as dotted lines with
  their figures in the margins (`limitLines()`).
- **Saved data is cleaned on load** (`cleanMark`, `cleanLogEntry` in `store.js`), so a
  damaged entry can't break a render.

## Develop

Needs Node 18+ for the tests and tools only; the site itself needs nothing.

```
npm test             # 298 tests, no dependencies, clock pinned to Queensland time
npm run bundle       # dist/fishin-control.html — whole app in one file, for local preview
npm run lint         # Prettier formatting check (npm run format to fix)
```

### Daily data feed check

`.github/workflows/feed-check.yml` runs `tools/check-feeds.js` every morning just after
6 am Queensland time (and on any pull request that touches the data code). It makes the same
Open-Meteo requests the app makes, reads the DPI closed seasons page and tries every
link in `SOURCES`, and reports:

- **Changed:** a model renamed or retired, a request refused, a field dropped or in new
  units, a forecast that stops short of the week, the DPI page updated since
  `CLOSURES_CHECKED`, closure dates running out, or a linked page gone (404). The
  workflow opens an issue labelled `feed-check` (GitHub emails the owner), comments only
  if the problem changes, and closes it when the check passes again.
- **Not reachable:** a service busy (429), down (5xx) or slow. Retried, then reported on
  the run page only, because these fix themselves and the app says so at the time.

DPI's website turns away GitHub's machines (HTTP 403), so the check notes that and moves
on; a monthly Claude routine in the project reads the page and compares its "Last
updated" date with `CLOSURES_CHECKED` instead.

`.github/workflows/tests.yml` runs `node tests/run.js` and the Prettier check on every
pull request and every change to `main`.

Run the feed check by hand from Actions → Data feed check → Run workflow, or locally with
`node tools/check-feeds.js`. The app itself does the field check on every load too
(`fieldGaps()` in `data.js`): anything missing shows as "Forecast data incomplete" on the
forecast and in Data sources.

### Species illustrations

The 26 `species-*.webp` files are made from the supplied PNG artwork by
`python3 tools/prepare-species.py ORIGINALS_FOLDER [REDRAWN_FOLDER ...]` (needs Pillow,
numpy and scipy). It removes the background haze and stray bits of neighbouring animals,
centres each one on the same 600 × 320 canvas and writes WebP. Later folders override
earlier ones. To replace one picture, run it again, then bump the version so phones fetch
the new image.

What's biting comes from `SEASON` (Ocean page) and `RIVER_SEASON` (Rivers page) in
`config.js`. Species still waiting on a painting are listed in `ART_PENDING` in `art.js` and show a
faint fish silhouette until then. To add one: name the PNG after the species (for example
`estuary_cod.png`), run the tool, add the file to `SPECIES_IMAGES` in `art.js` and to the
offline list in `sw.js`, and take the species off `ART_PENDING`. The tests check each step.

The tests pin `TZ=Australia/Brisbane`. The app shows Queensland local time against the
device clock, so a test machine on UTC sees "midnight" ten hours late.

## Data

Coastline: GSHHG (Wessel and Smith), LGPL. Open-Meteo (CC BY 4.0): best-match forecast and wave models, with ECMWF IFS 9 km, NOAA GFS
and DWD ICON as wind cross-checks; ECMWF WAM, NOAA GFS-Wave and Météo-France as swell
cross-checks; ECMWF and NOAA ensembles for the probability. Marks and catch log stay on the device.

Scores are a filter, not a forecast. Check BOM before launching.

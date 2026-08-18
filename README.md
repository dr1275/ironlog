# IronLog

A private, offline-first workout log for a home gym. No account, no cloud,
no social features, no AI — just your categories, your exercises, and your
numbers, stored on your phone.

Built as a plain HTML/CSS/JS Progressive Web App: no build step, no
framework, no runtime dependencies. Open `index.html` and it works.

## Features

- **Categories** — up to 15 muscle groups or activities you define (e.g.
  Chest, Back, Triceps, Badminton, Stretching). Each is either
  weight-and-reps based or a standalone activity (duration + notes).
- **Exercises** — up to 10 per category, each with an optional "track
  weight" toggle for bodyweight moves like pull-ups.
- **Schedule** — a month calendar; tap a day to plan a category and (optionally)
  which exercises, ahead of time.
- **Session logging** — a running timer (with manual override), a set-by-set
  logger (weight in kg, reps, unlimited sets), and a **Complete Workout**
  button.
- **Dashboard** — today's plan, the last 5 days, quick trend snippets for
  today's exercises, and tomorrow's plan.
- **Analytics** — per-exercise history, a weight/volume trend chart, and
  cumulative volume for this workout / last 7 days / last 30 days.
- **Personal records** — any set that beats your all-time best for that
  exercise is flagged automatically, with a small trophy badge.
- **Notes** — on categories, exercises, and individual logged sessions.
- **Dark / light / auto** theme.
- **Installable on iPhone** — Add to Home Screen, works offline afterward.
- **Local-only storage** (IndexedDB) — nothing leaves your device. A
  "Clear all data" reset lives in Settings if you ever want a clean slate.

## Running it locally

No install needed for daily use — but browsers block IndexedDB and service
workers on `file://` pages, so serve it over plain HTTP:

```bash
cd ironlog
python3 -m http.server 8080
# then open http://localhost:8080 on your Mac, or
# http://<your-mac's-LAN-IP>:8080 on your iPhone (same Wi-Fi)
```

Any static server works — `npx serve`, VS Code's Live Server, etc.

## Installing on your iPhone

1. Deploy it somewhere reachable over HTTPS (see GitHub Pages below — free
   and easiest).
2. Open the URL in **Safari** on your iPhone (must be Safari, not Chrome, for
   the install prompt to appear).
3. Tap the Share icon → **Add to Home Screen**.
4. Launch it from the home screen icon from then on — it opens full-screen
   and works offline once loaded at least once.

## Deploying with GitHub Pages (free, ~2 minutes)

This folder is already a git repository with its history intact. To put it
on GitHub:

```bash
cd ironlog
git remote add origin https://github.com/<your-username>/ironlog.git
git branch -M main
git push -u origin main
```

Then on GitHub: **Settings → Pages → Source: Deploy from a branch → Branch:
main, folder: / (root) → Save**. GitHub gives you a URL like
`https://<your-username>.github.io/ironlog/` within a minute or two — open
that in Safari on your phone and follow the install steps above.

No further configuration needed — the app uses relative paths throughout so
it works whether it's served from a domain root or a subpath.

### Updating after changes

If you edit the app later, bump `CACHE_VERSION` at the top of `sw.js` (e.g.
`ironlog-v2`) before pushing — this tells the service worker to fetch fresh
files instead of serving the old cached ones to a phone that already
installed it.

## Data & privacy

Everything is stored in IndexedDB, scoped to the browser/device you're using.
There is no backend, no analytics, no network calls except loading the app
shell itself and (only on the Analytics tab) Chart.js from a public CDN for
the trend charts. If you ever install the app in a second browser or on a
second device, its data starts empty — this version does not sync between
devices. Settings → Data → **Clear all data** wipes everything on that
device, with a confirmation step first.

## Project structure

```
index.html            App shell — bottom tab bar, topbar, view container
manifest.json          PWA metadata (name, icons, colors)
sw.js                   Service worker — offline caching
css/styles.css          All styling (design tokens for light/dark at the top)
js/
  db.js                 Thin IndexedDB wrapper
  store.js               Domain logic: categories, exercises, entries, PRs
  router.js               Tiny hash-based router
  theme.js                 Light/dark/auto theme handling
  icons.js                  Inline SVG icon set
  main.js                    App bootstrap — wires routes together
  components/
    modal.js                Bottom-sheet modal helper
    toast.js                  Small toast notifications
    timer.js                   Workout timer component
    chart.js                    Lazy-loaded Chart.js wrapper
  views/
    dashboard.js               Dashboard tab
    schedule.js                  Calendar + day planner
    session.js                    Active workout logging screen
    analytics.js                   Exercise trends & history
    settings.js                     Category/exercise management
    shared.js                        Helpers shared across views
scripts/generate_icons.py     Regenerates the app icon (optional, Python)
test/
  store.test.mjs               Unit tests for the data layer & PR logic
  ui-smoke.test.mjs              Headless end-to-end UI test (jsdom)
```

## Running the tests

```bash
npm install   # dev-only deps: fake-indexeddb, jsdom
npm test
```

This runs the data-layer unit tests (PR detection, volume math, cascading
deletes) and a headless UI smoke test that simulates a real session: create
a category → add an exercise → schedule today → log sets → complete the
workout → confirm it shows up correctly in Analytics with a PR flagged.

## Design notes

- Weight is always in kilograms.
- Dates are stored as local `YYYY-MM-DD` strings (not timestamps), so
  today/tomorrow logic is never thrown off by timezones.
- A category with no exercises defined (e.g. Badminton) logs duration +
  notes directly; a category with exercises logs sets of weight/reps per
  exercise.
- "First time" performing an exercise is never flagged as a PR — there's
  nothing to beat yet. The second time you do heavier or more reps than
  every session before it, that's when the trophy shows up.

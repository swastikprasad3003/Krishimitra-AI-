# Signal Truth

Network provenance and global transit radar — resolve your egress IP, walk the BGP transit
graph to Tier-1 providers, measure real round-trip latency from the edge, and layer a live
global botnet feed on top.

The repository runs the React + TypeScript dashboard in `src/App.tsx` end to end, with a local
scan API (no keys required), a cinematic scroll intro, and a built-in browser source editor.

## Quick start

```bash
npm install
npm run dev
```

- Web app: http://localhost:5173
- Scan API: http://localhost:8787 (`/api/scan`, `/api/pulse`, `/api/health`)

`npm run dev` starts the API and Vite together. `npm run build` produces a production bundle in
`dist/`, and `npm run typecheck` runs TypeScript in strict mode.

## Cinematic scroll intro

The first visit to the dashboard plays a pinned scroll sequence before the dashboard content.
Once skipped or completed it is remembered in `sessionStorage` (wrapped in `try/catch`, no
`localStorage` dependency) and will not replay on navigation within the session.

**Structure**

1. **Intro (pinned, 400vh)** — a sticky full-viewport stage with a textured Three.js Earth,
   starfield, atmosphere and 2D mesh backdrop. Native scroll position drives progress `p` 0→1
   (damped, reversible, scrolling speed untouched).
2. **Topics** — normal-flow content, revealed per block as it enters the viewport, over a dimmed
   fixed globe backdrop.
3. **Dashboard** — the existing app, reached by scrolling or the “Open dashboard” button.

**Progress mapping**

| `p` | What happens |
| --- | --- |
| 0.00–0.10 | Earth emerges from darkness (`scale` + black overlay lift), title and scroll hint |
| 0.10–0.85 | Exactly one 360° revolution; illustrative arcs grow from 10 → 400 (150 on low-power) with travelling pulses and a parallax 2D mesh |
| 0.85–1.00 | Rotation settles facing the scanned location; that route lights up, other arcs dim |
| 1.00 | Pin releases, Topics scroll in, chrome reveals, choice persisted |

A fixed **Skip intro** button (first focusable element, `autoFocus`, `Esc`-free by design) jumps
straight to the dashboard at any point.

**Parameters**
- Desktop: 4K day/night maps, 400 arcs, 110 pulses, DPR capped at 2.
- Mobile / ≤4 cores: 2K maps, 150 arcs, 42 pulses.
- Support layers (ocean mask, relief, clouds) stay at 2K on every device to bound GPU memory.
- Rendering pauses on `visibilitychange`, geometries/materials/textures are disposed on unmount,
  and `prefers-reduced-motion` renders a static poster with your estimated location marked.

**Honesty in the intro**
- Arcs are sample data from bundled hub coordinates and are labelled “Illustrative network lines”.
- Only the highlighted route comes from the live scan and is labelled “Your route (estimated)”.
- No claim is made that the arcs are observed packets; the dashboard copy says the same.

## Textures & credits

Earth textures live in `public/textures/earth/` (`4k/`, `2k/`, plus `poster.jpg`).

| Layer | File | Source |
| --- | --- | --- |
| Day map | `day.jpg` | NASA Visible Earth / Blue Marble |
| Night lights | `night.jpg` | NASA Black Marble night-lights composite |
| Cloud layer | `clouds.jpg` | NASA cloud composite (alpha channel extracted to grayscale) |
| Ocean mask | `water.jpg` | Blue Marble water mask |
| Relief | `bump.jpg` | Blue Marble topology/relief map |

These files were extracted from the [`three-globe`](https://github.com/vasturiano/three-globe)
v2.45.7 example asset bundle (MIT licensed), which redistributes the NASA Visible Earth imagery.
NASA imagery is generally public domain; keep this attribution block visible when you redeploy.
Nothing is fetched from a third-party CDN at runtime — textures are served from this app.

`poster.jpg` is rendered locally from those maps (orthographic projection, terminator, night
lights, clouds, atmosphere) by `scripts/make_poster.py`, so the page has a finished image before
any WebGL texture finishes downloading. Regenerate with:

```bash
python3 -m venv .venv && .venv/bin/pip install pillow numpy
.venv/bin/python scripts/make_poster.py
```

The 2K set was downscaled from the 4K sources with ImageMagick (`convert -resize ... -quality 86`).

Hub coordinates in `src/intro/data/networkNodes.json` are city-level approximations compiled from
public PeeringDB IXP records and TeleGeography submarine-cable landing maps — good enough for an
illustrative globe, not suitable for navigation or facility-level claims.

## Editing from the browser

In dev mode an **Edit code** button sits in the bottom-right corner. It opens a drawer that lists
every file under `src/`, lets you edit it, and saves straight to disk with `Ctrl/Cmd + S`.
Vite hot-reloads the preview. The drawer is dev-only: it and its file-write API are excluded from
production builds. The write endpoint only accepts `.ts`, `.tsx`, `.css` and `.json` files inside
`src/`, and rejects path traversal.

## Deploy

The repository builds to a single Node process that serves both the SPA and the scan API:

```bash
npm run build     # tsc -b && vite build → dist/
npm start         # node server/index.mjs → app + api on :5173
```

`npm run deploy` does both in one step. `server/index.mjs` auto-detects `dist/index.html`
and switches to app + API mode; set `SERVE_STATIC=0` to run the API alone (as the Vite dev
proxy expects), and `PORT` to change the listening port.

### Docker / managed hosts

```bash
docker build -t signal-truth .
docker run -p 5173:5173 signal-truth
```

The image is self-contained, so it drops straight onto Render, Railway, Fly.io, Cloud Run or any
container host — expose port `5173` (or set `PORT`) and point health checks at `/api/health`.
Hashed assets are served with immutable caching, the HTML shell with `no-cache`, and unknown paths
fall back to the SPA. Texture files (~6 MB) ship inside the image, so the intro works offline.

### Build layer (`vite.config.ts`)

The build owns the intro's delivery, not its behaviour:

- `cinematicIntroAssetsPlugin` warns during build/dev if any Earth texture set is missing, caches
  `/textures/*` for an hour in dev, and injects a tiny inline script that preloads the poster
  **only when the intro will actually play** (`sessionStorage` check, `try/catch`).
- `manualChunks` splits long-lived vendor code: `three` (480 kB), `react-vendor` (142 kB) and the
  intro's own `intro` chunk (55 kB), so a UI deploy does not invalidate Three.js in browser caches.

### Static-only hosting caveats

The dashboard calls `/api/scan` and `/api/pulse` at runtime, so a static host (GitHub Pages,
S3, Netlify without functions) will serve the UI but every scan will fail. Either run the Node
server, or reimplement `server/index.mjs` as serverless functions.

## What is real vs. simulated

| Area | Behaviour |
| --- | --- |
| Public IP detection | Real — the browser calls `api.ipify.org` and scans the returned address |
| GeoIP / ASN / ISP | Reference tables in `server/index.mjs` for demo targets, deterministic synthesis otherwise |
| Upstream providers / IXPs | Public ASN and PeeringDB-style hops, selected deterministically per target |
| Probe latency | Simulated from great-circle distance and a seeded RNG; labelled as measured from our edge |
| Botnet feed | Static Abuse.ch/Feodo-style entries, rotated per target; explicitly global, not your traffic |
| Intro arcs | Sample hub-to-hub routes; only the highlighted route derives from your scan |
| Accounts, settings, saved scans | localStorage, with the same API surface as a Firebase Auth + Firestore layer |

Every panel says what it is actually measuring. Latency is never claimed to come from the user's
device, and feed entries are never presented as evidence about the scanned network.

## Project layout

```
src/App.tsx                    dashboard shell, routing, scan + auth wiring, intro mounting
src/intro/ScrollIntro.tsx      pinned intro, overlays, topics, skip button
src/intro/EarthIntroScene.tsx  Three.js globe: day/night/clouds/atmosphere/arcs/pulses
src/intro/MeshBackdrop.tsx     faint parallax 2D mesh layer
src/intro/useIntroProgress.ts  scroll → damped progress, reduced motion, in-view helpers
src/intro/geo.ts               projections, facing math, route segments
src/intro/data/networkNodes.json  city / IXP / cable-landing coordinates
src/components/                dashboard radar, map, telemetry, tables, guides, editor
src/lib/firebase.ts            local account/settings/saved-scan store
src/types/network.ts           scan payload contracts
server/index.mjs               scan + pulse API with rate limiting, static hosting
scripts/make_poster.py         bakes the static Earth poster
public/textures/earth/         Earth texture sets (4k, 2k) + poster
vite.config.ts                 dev proxy, host settings, source-editor plugin
```

## Known limitations of the intro

- Without WebGL the intro falls back to the baked poster and keeps all text, skip and topics
  working; the “High-resolution globe unavailable” chip says so.
- The route highlight needs a completed scan. If the public-IP lookup is blocked, the revolution
  settles on a default view and the label reads “awaiting scan”.
- 400vh of pinned scroll is deliberately long; trim `h-[400vh]` in `ScrollIntro.tsx` if you want a
  faster sequence.
- Clouds drift on their own timer inside the spin group; the sun is fixed, so lighting does not
  change with scroll.

## Swapping in production data

Replace the helpers in `server/index.mjs`:

- `resolveTarget()` → a real GeoIP database or lookup service
- `selectUpstreams()` / `selectIxps()` → RIPEstat `announced-prefixes` and `as-path` data
- `buildThreatFeed()` → the live Feodo Tracker feed
- `buildProbeLatencies()` → real TCP connect measurements from your own edge

Then swap `src/lib/firebase.ts` for real Firebase (or any backend) — the component contracts stay
the same.

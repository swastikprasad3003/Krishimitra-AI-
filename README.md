# Signal Truth

Network provenance and global transit radar — resolve your egress IP, walk the BGP transit
graph to Tier-1 providers, measure real round-trip latency from the edge, and layer a live
global botnet feed on top.

This repository runs the React + TypeScript dashboard in `src/App.tsx` end to end, with a local
scan API (no keys required) and a built-in browser source editor.

## Quick start

```bash
npm install
npm run dev
```

- Web app: http://localhost:5173
- Scan API: http://localhost:8787 (`/api/scan`, `/api/pulse`, `/api/health`)

`npm run dev` starts the API and Vite together. `npm run build` produces a production bundle in
`dist/`, and `npm run typecheck` runs TypeScript in strict mode.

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
fall back to the SPA.

### Static-only hosting caveats

The dashboard calls `/api/scan` and `/api/pulse` at runtime, so a static host (GitHub Pages,
S3, Netlify without functions) will serve the UI but every scan will fail. Either run the Node
server, or reimplement `server/index.mjs` as serverless functions.

## Editing from the browser

In dev mode a **Edit code** button sits in the bottom-right corner. It opens a drawer that lists
every file under `src/`, lets you edit it, and saves straight to disk with `Ctrl/Cmd + S`.
Vite hot-reloads the preview, so you can change `src/App.tsx` or any component and see the result
immediately. The drawer is dev-only: it and its file-write API are excluded from production builds.

The write endpoint only accepts `.ts`, `.tsx`, `.css` and `.json` files inside `src/`, and rejects
path traversal.

## What is real vs. simulated

| Area | Behaviour |
| --- | --- |
| Public IP detection | Real — the browser calls `api.ipify.org` and scans the returned address |
| GeoIP / ASN / ISP | Reference tables in `server/index.mjs` for demo targets, deterministic synthesis otherwise |
| Upstream providers / IXPs | Public ASN and PeeringDB-style hops, selected deterministically per target |
| Probe latency | Simulated from great-circle distance and a seeded RNG; labelled as measured from our edge |
| Botnet feed | Static Abuse.ch/Feodo-style entries, rotated per target; explicitly global, not your traffic |
| Accounts, settings, saved scans | localStorage, with the same API surface as a Firebase Auth + Firestore layer |

Every panel says what it is actually measuring. Latency is never claimed to come from the user's
device, and feed entries are never presented as evidence about the scanned network.

## Project layout

```
src/App.tsx                    dashboard shell, routing, scan + auth wiring
src/components/                radar globe, tactical map, telemetry, tables, guides, editor
src/lib/firebase.ts            local account/settings/saved-scan store
src/types/network.ts           scan payload contracts
server/index.mjs               scan + pulse API with rate limiting
vite.config.ts                 dev proxy, host settings, source-editor plugin
```

## Swapping in production data

Replace the helpers in `server/index.mjs`:

- `resolveTarget()` → a real GeoIP database or lookup service
- `selectUpstreams()` / `selectIxps()` → RIPEstat `announced-prefixes` and `as-path` data
- `buildThreatFeed()` → the live Feodo Tracker feed
- `buildProbeLatencies()` → real TCP connect measurements from your own edge

Then swap `src/lib/firebase.ts` for real Firebase (or any backend) — the component contracts stay
the same.

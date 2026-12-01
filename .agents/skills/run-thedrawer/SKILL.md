---
name: run-thedrawer
description: Build, run, and drive The Drawer. Use when asked to start or stop the app, run its tests or build, screenshot the image board, or interact with the running server and API.
---

The Drawer is a React + Vite image board backed by a native Node HTTP server (`server/index.mjs`) that proxies image generation to CliProxyAPI on 8317. Agents drive it with `.agents/skills/run-thedrawer/driver.mjs`. `smoke`/`serve` launch the real server against a throwaway `DATA_DIR` plus a mock image provider — a full end-to-end stack that never touches the private `data/` library or spends generation credits. `real` boots the production stack (real `.env` + `./data`, port 8787) exactly like `npm start`, managed read-only. The skill lives canonically in `.agents/skills/run-thedrawer/` (project convention, next to the workbench skill); a relative symlink at `.claude/skills/run-thedrawer` makes Claude Code discover `/run-thedrawer` — either path invokes the same driver.

All paths below are relative to the repo root.

## Prerequisites

Node ≥ 22.12; developed and verified on macOS. The app binds 127.0.0.1 only. No system packages needed — `sharp` ships prebuilt binaries via npm.

## Setup

```bash
npm install
```

`.env` (with `CLIPROXY_API_KEY`) is **optional** — browsing, original-image imports and the mock driver work without it; only real generation/editing needs a key. Never read or copy credentials into frontend code or reports.

## Build

```bash
npm run build
```

Runs `tsc --noEmit && vite build`. Required before `npm start`; the server returns `请先运行 npm run build` (503) if `dist/` is missing.

## Run (agent path)

```bash
node .agents/skills/run-thedrawer/driver.mjs smoke
```

End-to-end checks against a temp data dir + mock provider: health, built index served, seeded welcome work, generation (image bytes match the mock fixture), edit mode via `/images/edits`, job idempotency (resubmit → 200, provider still called exactly twice), trash/restore, invalid-ratio 400. Exits nonzero on failure and prints the server log plus the kept temp dir. Import behavior is covered separately by `npm test`.

```bash
node .agents/skills/run-thedrawer/driver.mjs serve [--port 8799]
```

Same stack, stays up for UI poking and screenshots. The studio at `/` uses a mock chat model that asks for a composition on the first message and draws on the next. The gallery lives at `/board`. Prints the URL, fires one warm generation so the board isn't empty, and deletes the temp data on Ctrl-C/SIGTERM. Without `--port` it picks a free port (fixed ports on this machine are often taken — see Gotchas).

Screenshot the board with ego-browser (screenshots land wherever you point `path`):

```bash
ego-browser nodejs <<'EOF'
const task = await taskSpace("thedrawer run-skill screenshot");
const page = task.page("p1");
await page.goto("http://127.0.0.1:8799/board");
await page.waitForSelector("img", { state: "visible", timeout: 10000 });
await page.screenshot({ path: "/tmp/thedrawer-run-shots/board.png" });
await task.finish({ keep: [] });
EOF
```

```bash
node .agents/skills/run-thedrawer/driver.mjs real
```

Boots the production stack — real `.env`, real `./data`, no env overrides — and echoes its log live. Read-only by design: the driver never submits jobs, never reorganizes the board, never deletes anything; generation and organization belong to the workbench skill against this running server. If the port already has an instance, it reports status and exits 0 **without touching that process** — it only manages a server it spawned. Ctrl-C/SIGTERM stops it cleanly.

| command | what it does |
|---|---|
| `driver.mjs smoke` | full end-to-end pass, temp data + mock provider, exits 0/1 |
| `driver.mjs serve [--port N]` | keeps the throwaway stack up for UI work; SIGTERM cleans up |
| `driver.mjs real` | boots/manages the default production stack read-only; reports foreign instances |
| `curl -s http://127.0.0.1:PORT/api/health` | `{configured, model, activeJobId, activeJobCount, concurrency}` liveness probe |

Real-stack work (actual drawing against the user's library) is the workbench skill's territory: `node .agents/skills/thedrawer/scripts/drawer.mjs board` talks to the real server on 8787 (boot it with `driver.mjs real` if it isn't up) — read `.agents/skills/thedrawer/SKILL.md` first.

## Run (human path)

```bash
npm run dev    # vite on 127.0.0.1:5174 + backend, proxies /api
npm start      # serves dist/ + API on 127.0.0.1:8787; Ctrl-C to stop
```

## Test

```bash
npm test
```

Runs `tests/*.test.mjs` with Node's test runner. Coverage includes generation/editing, persistence, idempotency, serial batches, original-image imports, library membership, preferences, origin checks and pure frontend layout/navigation. Tests use temporary directories and mock providers; they never touch real `data/` or spend generation credits. Do not rely on a fixed test count or duration.

## Direct invocation (no server)

Unit-level server work imports `createApp` from `server/app.mjs` and injects `fetchImpl` — exactly how `tests/app.test.mjs` exercises generation without any provider. Frontend logic (`src/collection-layout.ts`, `spatial-navigation.ts`, …) is covered by pure unit tests in the same run.

## Gotchas

- **`data/` is the user's private library.** Never point experiments at it, never edit files under it. The driver's `DATA_DIR` override is the isolation mechanism; `server/index.mjs` calls `process.loadEnvFile('.env')` but Node does **not** overwrite already-set env vars, so `DATA_DIR=... PORT=... node server/index.mjs` wins (verified). `driver.mjs real` is the only mode that points at `./data` — it just boots the server; all mutations still happen through the API.
- **`real` mode manages only its own child.** An 8787 instance it didn't spawn is reported and left alone — killing the user's own running server is never the driver's call.
- **Fixed high ports on this machine get taken.** 8790 was occupied by an unrelated Python process → the server dies with `EADDRINUSE`. Prefer dynamic ports (driver default) or `--port` on a port you've checked.
- **Host/Origin allowlist**: the server rejects requests whose `Host` isn't `127.0.0.1`/`localhost` (403 `仅支持本机访问`) and cross-origin browser calls unless the origin port is the server's own or 5174. `curl` sends no `Origin` header, so it always passes.
- **Limited concurrency**: `IMAGE_CONCURRENCY` (default 3) caps simultaneous jobs; a `/api/jobs` POST beyond that limit returns 409. `/api/health` reports `activeJobCount` and `concurrency`. The workbench batches fill those slots.
- **Seed image imports once**: an empty works dir gets the bundled welcome image on first boot; trashing it doesn't reimport.
- **`npm start` serves `dist/`** — rebuild after frontend changes or you're looking at stale UI. `npm run dev` (5174) is the live-reload path.
- **Backend code does not hot-reload**, including with `npm run dev`; restart the backend you manage after API changes. `real` reports existing instances without restarting them. Its default health probe targets 8787; use explicit `PORT=... node server/index.mjs` when you need a custom production port.

## Troubleshooting

- **`Cannot start thedrawer: EADDRINUSE`**: port taken (8787/8790 are hot on this machine). `lsof -nP -iTCP:PORT -sTCP:LISTEN`, then use another port.
- **`尚未配置绘图服务` (503) on `/api/jobs`**: no API key — expected without `.env`; everything except real generation still works.
- **`请先运行 npm run build` (503) on `/`**: `dist/` missing — run the build, or use `npm run dev`.
- **Board screenshot shows collection cards**: unorganized generated works live in 未分类; imported originals live in 图库. Collections default to expanded browsing. 图库、喜欢 and 归档 are ordinary-sized covers within the masonry, including when empty.

# Repository Guidelines

## Product & Architecture

The Drawer combines AI drawing and a personal image library: human ↔ Agent ↔ shared backend ↔ CliProxyAPI (`8317`, drawing only). Creative input starts in Agent chat; the board adds exactly two creation entry points: copying instructions and an on-demand JSON composer. Browser batches reuse the Agent runner. Preserve the lightweight `BoardHeader` and centered masonry of images, albums and iteration covers. Avoid persistent forms and mandatory briefs/reviews.

## Project Structure

- `src/`: React/TypeScript components, API types, layout/navigation utilities and CSS.
- `server/`: native Node HTTP API, persistence and sharp image processing.
- `.agents/skills/`: maintained workbench and run driver.
- `tests/`: `*.test.mjs`; `public/`: assets.

## Development Commands

Use Node ≥22.12; run from the repository root:

- `npm install`: install dependencies.
- `npm run dev`: Vite (`5174`) plus backend (`8787`).
- `npm run build`: type-check and build `dist/`.
- `npm start`: serve `dist/` and API at `127.0.0.1:8787`.
- `npm test`: run Node tests.

## Coding & Testing

Use two-space indentation, single quotes, semicolons and ES modules. Components use PascalCase `.tsx`; utilities use kebab-case. Preserve strict TypeScript and CSS variables. No formatter/linter is configured.

Tests use `node:test`, `node:assert/strict`, temporary storage and mocked providers; no coverage threshold exists. Cover changed behavior and run tests/build for code changes. Follow the [run skill](.agents/skills/run-thedrawer/SKILL.md) for isolated UI checks, including desktop/mobile, keyboard navigation and themes.

## Agent Workflow & Data

Read the [workbench skill](.agents/skills/thedrawer/SKILL.md) and [contracts](.agents/skills/thedrawer/references/contracts.md) before image work. Start with `node .agents/skills/thedrawer/scripts/drawer.mjs board`. Use maintained helpers and bounded-concurrency batches; never bypass the backend or write bulk submission loops. Inspect references before editing; “edit this” uses `selectedWorkId`. Supply short names, preserve originals and real `sourceId` relationships.

Keep submitted requests/manifests immutable. Use new UUIDs for new attempts; query existing IDs after uncertain delivery and resume the same manifest. No automatic paid retries. Use `batch-import` for history. Unknown usage is not zero.

For existing photos or web images, follow the [import contract](.agents/skills/thedrawer/references/imports.md) and use `import JSON`. Imports populate 图库 (`@library`), preserve originals/provenance and create no generation jobs or prompts. Acquire only user-designated sources; local files, direct URLs and browser downloads are supported paths. Later AI edits create separate children.

Use `present-group`, `present-batch` or `present-iterations`; read current organization before replacing it with `present`. Preserve other collections, `unclassified`, favorites and tucked membership. Organize through API/helper, never code changes or direct `data/presentation.json` edits.

Keep ignored `.env` credentials server-only. Private, ignored `data/` contains `prompts/`, `batches/`, `jobs/` and `works/`; back up together. Mutate backend records through API/helper.

## Commit & Pull Request Guidelines

Follow imperative Git subjects, e.g. `Merge same-titled batches into one album`. Keep commits focused. PRs should describe behavior, link relevant issues, report checks and include screenshots for UI changes.

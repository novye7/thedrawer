# Repository Guidelines

## Product & Architecture

The Drawer has one browser workspace with a collapsible drawing conversation beside the canvas or gallery. `/board` opens the gallery in that workspace. Keep the current draft, reference and gallery position when switching surfaces. External Agents use the same backend through the workbench. Studio conversations use server-side tool calling for clarification, reference searches and single-image creation/editing. Share the backend job, archive and work contracts between entry points. Preserve the lightweight board, on-demand JSON composer, and centered masonry. Keep the studio in the established grayscale visual style with concise labels.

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

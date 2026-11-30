# Sherlock: The Game of Logic

A web recreation of the classic 1990s visual logic puzzle game *Sherlock: The Game of Logic* (inspired by Everett Kaser Software), built with **Vite**, **TypeScript**, **HTML5 Canvas 2D**, **Web Audio API** chiptune SFX, and **WebMCP** tools for in-browser AI agents.

## Features

- **Procedural Pure-Logic Puzzle Generator (`4×4`, `5×5`, `6×6`):** Every seeded puzzle (`#1`–`#999999`) is verified by a deterministic constraint-propagation solver to have a unique solution solvable by pure deduction (no guessing), with redundant clues pruned.
- **HTML5 Canvas 2D Modernized 90s Retro UI:** High-DPI procedural icons across 6 classic categories (**Faces, Houses, Numbers, Fruits, Street Signs, Letters**), beveled parchment tiles, mini-icon candidate subgrids, and a clue **Holding Bin**.
- **Retro 90s SoundBlaster / Chiptune Audio:** Procedural Web Audio API sound effects for eliminations, confirmations, clue hiding/restoring, undo, hints, mistake buzz, and victory fanfare—zero external audio files.
- **Helpful Deduction Tools:** Unlimited undo/redo, non-spoilery mistake checking, explainable pure-logic hints, local best-time tracking, and automatic `localStorage` persistence.
- **WebMCP Support:** Registers 8 structured client-side tools on `document.modelContext` so in-browser AI agents can inspect the board/clues, apply batched deductions, check mistakes, request hints, and manage puzzles.

## Quick Start

```bash
npm install
npm run dev
```

Open **http://127.0.0.1:5173/** in your browser.

### Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the Vite development server on `127.0.0.1:5173` |
| `npm test` | Run all Vitest unit tests (solver, generator, game state, WebMCP tools) |
| `npm run build` | Type-check (`tsc`) and build the production bundle into `dist/` |
| `npm run preview` | Preview the production build locally on `127.0.0.1:4173` |

## How to Play

Every row represents a category of icons, and each icon appears **exactly once** per row.

- **Left-click** a mini-icon to **confirm** it in that cell (auto-eliminating row conflicts), or toggle **Mode: Cross** in the toolbar to eliminate on left-click.
- **Right-click** a mini-icon to **eliminate** it as impossible.
- **Click any clue** to move it to/from the **Holding Bin** once you're done with it.
- **Keyboard shortcuts:** `Ctrl/Cmd+Z` Undo, `Ctrl/Cmd+Shift+Z` Redo, `H` Hint, `C` Check mistakes, `M` Mute SFX, `?` Help.

### Clue Types

| Symbol | Meaning |
| :--- | :--- |
| `A ↔ B` | **Next To:** A and B are in immediately adjacent columns (either order). |
| `A ✕↔ B` | **Not Next To:** A and B are not in immediately adjacent columns. |
| `A → B` | **Immediately Left Of:** A is directly to the left of B. |
| `A …→ B` | **Somewhere Left Of:** A is in any column to the left of B. |
| `A ↔ M ↔ B` | **Immediately Between:** M sits directly between A and B (either order). |
| `A ═ B` | **Same Column:** A and B are in the same vertical column. |
| `A ✕ B` | **Not Same Column:** A and B are not in the same vertical column. |

## WebMCP Tools

When running in a WebMCP-enabled browser (`document.modelContext`), the app registers 8 tools (defined in [src/webmcp/tools.ts](src/webmcp/tools.ts), with schemas and evals in [webmcp/schema.json](webmcp/schema.json) and [webmcp/evals.json](webmcp/evals.json)):

- `get_game_state` (`readOnlyHint: true`) — Current puzzle status, progress, best times, categories, and optional row/board candidates.
- `list_clues` (`readOnlyHint: true`) — Paginated, filterable list of active/hidden clues with plain-English text.
- `apply_board_moves` — Confirm or eliminate one or more candidates in a batch.
- `set_clues_visibility` — Move clues into or out of the Holding Bin.
- `step_history` — Undo or redo 1–20 steps.
- `check_mistakes` — Highlight any mistaken eliminations on the board.
- `request_hint` — Highlight one explainable logical next move (increments hint count).
- `start_puzzle` — Start a new puzzle, change size, load a seed, or restart (guards in-progress boards).

You can run local schema evaluations with:

```bash
npx webmcp-evals local -t webmcp/schema.json -e webmcp/evals.json
```

## Deployment

Every push to `main` runs the tests, builds, and syncs `dist/` to Cloud Storage ([.github/workflows/deploy.yml](.github/workflows/deploy.yml)). Configure a `production` GitHub Actions environment (restricted to `main`) with the following secrets:

- `GCP_WORKLOAD_IDENTITY_PROVIDER`
- `GCS_BUCKET`
- `GCS_PREFIX`

## License

Copyright 2026 Andre Cipriani Bandarra. Licensed under the [Apache License, Version 2.0](LICENSE).

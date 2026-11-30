// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

/// <reference types="webmcp-types" />

import { CATEGORY_NAMES, describeClue, ITEM_NAMES, itemName } from '../engine/clues.ts';
import type { GameState } from '../engine/gameState.ts';
import { fullMask, singleBitValue } from '../engine/solver.ts';
import type { BestTimes, Clue, GridSize, ItemRef } from '../engine/types.ts';

declare global {
  namespace WebMCP {
    interface ModelContextTool {
      outputSchema?: object;
    }
    interface RegisteredTool {
      outputSchema?: object | null;
    }
  }
}

export interface SherlockWebMcpHost {
  getState(): GameState;
  getBestTimes(): BestTimes;
  startNewPuzzle(size: GridSize, seed: number): void;
  randomSeed(): number;
  syncUi(soundEffect?: 'confirm' | 'eliminate' | 'clueHide' | 'clueRestore' | 'undo' | 'hint' | 'error' | 'uiClick' | 'victory'): void;
}

type ResolveItemResult =
  | { readonly ok: true; readonly ref: ItemRef; readonly name: string }
  | { readonly ok: false; readonly error: string; readonly code: string };

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function resolveItemName(rawInput: string, size: GridSize): ResolveItemResult {
  const query = normalizeText(rawInput);
  if (!query) {
    return {
      ok: false,
      code: 'INVALID_ITEM',
      error: 'Item name cannot be empty. Provide an icon name such as "Apple" or "Detective".',
    };
  }

  const allItems: { ref: ItemRef; name: string; norm: string; aliases: string[] }[] = [];
  for (let r = 0; r < size; r++) {
    for (let item = 0; item < size; item++) {
      const name = ITEM_NAMES[r]?.[item] ?? `R${r + 1}#${item + 1}`;
      const norm = normalizeText(name);
      const aliases: string[] = [norm];
      if (r === 2) aliases.push(String(item + 1), `#${item + 1}`);
      if (r === 5) aliases.push(String.fromCharCode(97 + item)); // a..f
      if (r === 4) {
        const shortSign = norm.replace(/\bsign\b/g, '').trim();
        if (shortSign) aliases.push(shortSign);
      }
      allItems.push({ ref: { row: r, item }, name, norm, aliases });
    }
  }

  // 1. Exact match on full name or canonical alias
  const exact = allItems.filter((entry) => entry.aliases.includes(query));
  if (exact.length === 1) {
    const match = exact[0]!;
    return { ok: true, ref: match.ref, name: match.name };
  }

  // 2. Partial substring match
  const partial = allItems.filter(
    (entry) => entry.norm.includes(query) || entry.aliases.some((a) => a.includes(query)),
  );
  if (partial.length === 1) {
    const match = partial[0]!;
    return { ok: true, ref: match.ref, name: match.name };
  }

  if (partial.length > 1) {
    const names = partial.slice(0, 6).map((m) => m.name).join(', ');
    return {
      ok: false,
      code: 'AMBIGUOUS_ITEM',
      error: `Ambiguous item "${rawInput}": matches ${names}. Ask the user to specify the exact icon name.`,
    };
  }

  return {
    ok: false,
    code: 'ITEM_NOT_FOUND',
    error: `Unknown item "${rawInput}" on this ${size}x${size} board. Call get_game_state to see valid item names.`,
  };
}

function resolveCategoryIndex(rawCategory: string, size: GridSize): number {
  const q = normalizeText(rawCategory);
  for (let r = 0; r < size; r++) {
    const name = CATEGORY_NAMES[r] ?? '';
    const norm = normalizeText(name);
    if (norm === q || norm.startsWith(q)) {
      return r;
    }
  }
  return -1;
}

function formatRowColumns(state: GameState, row: number): string[] {
  const allBits = fullMask(state.size);
  const cols: string[] = [];
  for (let c = 0; c < state.size; c++) {
    const mask = state.board[row]![c]!;
    const single = singleBitValue(mask);
    if (single >= 0) {
      cols.push(`Confirmed: ${itemName({ row, item: single })}`);
    } else if (mask === allBits) {
      cols.push('All');
    } else {
      const remaining: string[] = [];
      for (let item = 0; item < state.size; item++) {
        if ((mask & (1 << item)) !== 0) {
          remaining.push(itemName({ row, item }));
        }
      }
      cols.push(remaining.join(', '));
    }
  }
  return cols;
}

function clueMentionsItem(clue: Clue, ref: ItemRef): boolean {
  if (clue.a.row === ref.row && clue.a.item === ref.item) return true;
  if (clue.b.row === ref.row && clue.b.item === ref.item) return true;
  if (clue.type === 'between' && clue.middle.row === ref.row && clue.middle.item === ref.item) {
    return true;
  }
  return false;
}

/**
 * Registers all Sherlock WebMCP tools on `document.modelContext` using an
 * AbortController for clean teardown. Returns a cleanup function.
 */
export function registerSherlockWebMcpTools(host: SherlockWebMcpHost): () => void {
  if (
    typeof document === 'undefined' ||
    !('modelContext' in document) ||
    !document.modelContext ||
    typeof document.modelContext.registerTool !== 'function'
  ) {
    return () => {};
  }

  const controller = new AbortController();
  const regOpts: WebMCP.ModelContextRegisterToolOptions = {
    signal: controller.signal,
  };

  const tools: WebMCP.ModelContextTool[] = [
    // 1. get_game_state
    {
      name: 'get_game_state',
      description:
        'Reads the current Sherlock puzzle status, progress, best times, and optional board candidates. Use when answering questions about the current game, checking available categories and items, or inspecting a row before making moves.',
      inputSchema: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            description: "Optional category name (e.g. 'Faces', 'Fruits') to inspect its row candidates in detail",
          },
          include_board: {
            type: 'boolean',
            description: 'Set true to include a compact summary of all rows on the board',
          },
        },
      },
      outputSchema: {
        oneOf: [
          {
            type: 'object',
            properties: {
              size: { type: 'integer', enum: [4, 5, 6] },
              seed: { type: 'integer' },
              elapsed_seconds: { type: 'integer' },
              solved_cells: { type: 'integer' },
              total_cells: { type: 'integer' },
              hints_used: { type: 'integer' },
              won: { type: 'boolean' },
              can_undo: { type: 'boolean' },
              can_redo: { type: 'boolean' },
              active_clues: { type: 'integer' },
              hidden_clues: { type: 'integer' },
              categories: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    items: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['name', 'items'],
                },
              },
              rows: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    category: { type: 'string' },
                    columns: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['category', 'columns'],
                },
              },
              best_times: { type: 'object' },
            },
            required: [
              'size',
              'seed',
              'elapsed_seconds',
              'solved_cells',
              'total_cells',
              'hints_used',
              'won',
              'can_undo',
              'can_redo',
              'active_clues',
              'hidden_clues',
              'categories',
            ],
          },
          {
            type: 'object',
            properties: {
              error: { type: 'string' },
              code: { type: 'string' },
              retryable: { type: 'boolean' },
            },
            required: ['error'],
          },
        ],
      },
      annotations: {
        readOnlyHint: true,
      },
      async execute(input) {
        const state = host.getState();
        const categoryArg = typeof input.category === 'string' ? input.category.trim() : '';
        const includeBoard = Boolean(input.include_board);

        const categories = Array.from({ length: state.size }, (_, r) => ({
          name: CATEGORY_NAMES[r] ?? `Row ${r + 1}`,
          items: Array.from({ length: state.size }, (_, i) => itemName({ row: r, item: i })),
        }));

        let rows: { category: string; columns: string[] }[] | undefined;
        if (categoryArg) {
          const rowIdx = resolveCategoryIndex(categoryArg, state.size);
          if (rowIdx < 0) {
            return {
              error: `Unknown category "${categoryArg}". Valid categories: ${categories.map((c) => c.name).join(', ')}.`,
              code: 'INVALID_CATEGORY',
              retryable: true,
            };
          }
          rows = [{ category: CATEGORY_NAMES[rowIdx]!, columns: formatRowColumns(state, rowIdx) }];
        } else if (includeBoard) {
          rows = Array.from({ length: state.size }, (_, r) => ({
            category: CATEGORY_NAMES[r]!,
            columns: formatRowColumns(state, r),
          }));
        }

        const totalClues = state.puzzle.clues.length;
        const hiddenClues = state.hiddenClueIds.size;

        const payload: Record<string, unknown> = {
          size: state.size,
          seed: state.puzzle.seed,
          elapsed_seconds: state.elapsedSeconds,
          solved_cells: state.solvedCellCount,
          total_cells: state.size * state.size,
          hints_used: state.hintsUsed,
          won: state.won,
          can_undo: state.canUndo,
          can_redo: state.canRedo,
          active_clues: totalClues - hiddenClues,
          hidden_clues: hiddenClues,
          categories,
          best_times: host.getBestTimes(),
        };

        if (rows) {
          payload.rows = rows;
          // Enforce <= 1,500-char output budget if full board with partial masks grows large
          if (JSON.stringify(payload).length > 1450 && !categoryArg) {
            payload.rows = rows.slice(0, 3);
            payload.truncated = true;
            payload.note = 'Board summary truncated to fit budget. Pass category to inspect a specific row.';
          }
        }

        return payload;
      },
    },

    // 2. list_clues
    {
      name: 'list_clues',
      description:
        "Lists the current puzzle's visual clues with plain-English descriptions, optionally filtered by item, orientation, or holding-bin status. Use when reviewing clues or finding clues that mention a specific icon.",
      inputSchema: {
        type: 'object',
        properties: {
          status: {
            type: 'string',
            enum: ['active', 'hidden', 'all'],
            description: 'Filter by active board clues, holding bin clues, or all clues (default: active)',
          },
          orientation: {
            type: 'string',
            enum: ['horizontal', 'vertical', 'all'],
            description: 'Filter by horizontal row clues or vertical column clues (default: all)',
          },
          item: {
            type: 'string',
            description: "Optional item name to filter clues mentioning that icon (e.g. 'Apple', 'Detective')",
          },
          page: {
            type: 'integer',
            minimum: 1,
            description: '1-based page number (default: 1)',
          },
          page_size: {
            type: 'integer',
            minimum: 1,
            maximum: 12,
            description: 'Clues per page, up to 12 (default: 10)',
          },
        },
      },
      outputSchema: {
        oneOf: [
          {
            type: 'object',
            properties: {
              page: { type: 'integer' },
              page_size: { type: 'integer' },
              total_count: { type: 'integer' },
              total_pages: { type: 'integer' },
              clues: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    clue_id: {
                      type: 'integer',
                      description: 'Clue identifier passed to set_clues_visibility',
                    },
                    type: { type: 'string' },
                    orientation: { type: 'string', enum: ['horizontal', 'vertical'] },
                    hidden: { type: 'boolean' },
                    text: { type: 'string' },
                  },
                  required: ['clue_id', 'type', 'orientation', 'hidden', 'text'],
                },
              },
            },
            required: ['page', 'page_size', 'total_count', 'total_pages', 'clues'],
          },
          {
            type: 'object',
            properties: {
              error: { type: 'string' },
              code: { type: 'string' },
              retryable: { type: 'boolean' },
            },
            required: ['error'],
          },
        ],
      },
      annotations: {
        readOnlyHint: true,
      },
      async execute(input) {
        const state = host.getState();
        const status =
          input.status === 'hidden' || input.status === 'all' ? input.status : 'active';
        const orientation =
          input.orientation === 'horizontal' || input.orientation === 'vertical'
            ? input.orientation
            : 'all';
        const page =
          typeof input.page === 'number' && Number.isInteger(input.page) && input.page >= 1
            ? input.page
            : 1;
        const pageSize =
          typeof input.page_size === 'number' && Number.isInteger(input.page_size)
            ? Math.max(1, Math.min(12, input.page_size))
            : 10;

        let filtered = state.puzzle.clues.slice();

        if (status === 'active') {
          filtered = filtered.filter((c) => !state.hiddenClueIds.has(c.id));
        } else if (status === 'hidden') {
          filtered = filtered.filter((c) => state.hiddenClueIds.has(c.id));
        }

        if (orientation !== 'all') {
          filtered = filtered.filter((c) => c.orientation === orientation);
        }

        if (typeof input.item === 'string' && input.item.trim().length > 0) {
          const resolved = resolveItemName(input.item, state.size);
          if (!resolved.ok) {
            return { error: resolved.error, code: resolved.code, retryable: true };
          }
          filtered = filtered.filter((c) => clueMentionsItem(c, resolved.ref));
        }

        const totalCount = filtered.length;
        const totalPages = totalCount === 0 ? 0 : Math.ceil(totalCount / pageSize);
        const start = (page - 1) * pageSize;
        const slice = filtered.slice(start, start + pageSize);

        return {
          page,
          page_size: pageSize,
          total_count: totalCount,
          total_pages: totalPages,
          clues: slice.map((c) => ({
            clue_id: c.id,
            type: c.type,
            orientation: c.orientation,
            hidden: state.hiddenClueIds.has(c.id),
            text: describeClue(c),
          })),
        };
      },
    },

    // 3. apply_board_moves
    {
      name: 'apply_board_moves',
      description:
        'Confirms or eliminates one or more item candidates in specific columns on the active puzzle board. Use when the user states deductions to apply to the board.',
      inputSchema: {
        type: 'object',
        properties: {
          moves: {
            type: 'array',
            minItems: 1,
            maxItems: 18,
            description: 'Batch of confirm or eliminate moves to apply in order',
            items: {
              type: 'object',
              properties: {
                action: {
                  type: 'string',
                  enum: ['confirm', 'eliminate'],
                  description: 'Whether to confirm the icon in the column or cross it out',
                },
                item: {
                  type: 'string',
                  description: "Icon name as the user said it (e.g. 'Apple', 'Red House', '3', 'Letter B')",
                },
                column: {
                  type: 'integer',
                  minimum: 1,
                  maximum: 6,
                  description: '1-based column number on the board',
                },
              },
              required: ['action', 'item', 'column'],
            },
          },
        },
        required: ['moves'],
      },
      async execute(input) {
        const state = host.getState();
        if (state.won) {
          return {
            error: 'Puzzle is already solved. Start a new puzzle or restart to keep playing.',
            code: 'PUZZLE_ALREADY_SOLVED',
            retryable: false,
          };
        }

        const moves = Array.isArray(input.moves) ? input.moves : [];
        if (moves.length === 0) {
          return {
            error: 'Provide at least one move with action, item, and column.',
            code: 'EMPTY_MOVES',
            retryable: true,
          };
        }

        // Validate all moves upfront so ambiguous or out-of-range inputs fail cleanly
        const parsed: { action: 'confirm' | 'eliminate'; ref: ItemRef; name: string; col: number }[] = [];
        for (const raw of moves) {
          if (!raw || typeof raw !== 'object') {
            return { error: 'Each move must be an object with action, item, and column.', code: 'INVALID_MOVE', retryable: true };
          }
          const m = raw as Record<string, unknown>;
          const action = m.action === 'confirm' || m.action === 'eliminate' ? m.action : null;
          if (!action) {
            return { error: 'Move action must be "confirm" or "eliminate".', code: 'INVALID_ACTION', retryable: true };
          }
          const col = typeof m.column === 'number' && Number.isInteger(m.column) ? m.column : -1;
          if (col < 1 || col > state.size) {
            return {
              error: `Column ${col} is out of range for a ${state.size}x${state.size} board (valid: 1-${state.size}).`,
              code: 'INVALID_COLUMN',
              retryable: true,
            };
          }
          const itemStr = typeof m.item === 'string' ? m.item : '';
          const resolved = resolveItemName(itemStr, state.size);
          if (!resolved.ok) {
            return { error: resolved.error, code: resolved.code, retryable: true };
          }
          parsed.push({ action, ref: resolved.ref, name: resolved.name, col: col - 1 });
        }

        const wasWon = state.won;
        let appliedCount = 0;
        let lastAction: 'confirm' | 'eliminate' = 'eliminate';
        const skipped: string[] = [];

        for (const move of parsed) {
          const changed =
            move.action === 'confirm'
              ? state.confirmItem(move.ref.row, move.col, move.ref.item)
              : state.eliminateItem(move.ref.row, move.col, move.ref.item);
          if (changed) {
            appliedCount++;
            lastAction = move.action;
          } else {
            skipped.push(`${move.action} ${move.name} in Col ${move.col + 1} (no change)`);
          }
        }

        if (appliedCount === 0) {
          return {
            error: `No moves changed the board (${skipped.join('; ')}). Check current candidates with get_game_state.`,
            code: 'NO_BOARD_CHANGE',
            retryable: false,
          };
        }

        const sfx = !wasWon && state.won ? 'victory' : lastAction;
        host.syncUi(sfx);

        return {
          applied_count: appliedCount,
          skipped_count: skipped.length,
          solved_cells: state.solvedCellCount,
          total_cells: state.size * state.size,
          won: state.won,
        };
      },
    },

    // 4. set_clues_visibility
    {
      name: 'set_clues_visibility',
      description:
        'Moves one or more clues into or out of the Holding Bin. Use when the user wants to hide finished clues or restore hidden clues.',
      inputSchema: {
        type: 'object',
        properties: {
          clue_ids: {
            type: 'array',
            minItems: 1,
            items: { type: 'integer', minimum: 1 },
            description: 'Clue IDs from list_clues to update',
          },
          hidden: {
            type: 'boolean',
            description: 'True to move clues to the Holding Bin; false to restore them',
          },
        },
        required: ['clue_ids', 'hidden'],
      },
      async execute(input) {
        const state = host.getState();
        const ids = Array.isArray(input.clue_ids)
          ? input.clue_ids.filter((x): x is number => typeof x === 'number' && Number.isInteger(x))
          : [];
        const hidden = Boolean(input.hidden);

        if (ids.length === 0) {
          return {
            error: 'Provide at least one numeric clue_id from list_clues.',
            code: 'INVALID_CLUE_IDS',
            retryable: true,
          };
        }

        const validIds = new Set(state.puzzle.clues.map((c) => c.id));
        const unknown = ids.filter((id) => !validIds.has(id));
        if (unknown.length > 0) {
          return {
            error: `Clue ID(s) not found: ${unknown.join(', ')}. Call list_clues to see valid clue IDs.`,
            code: 'CLUE_NOT_FOUND',
            retryable: true,
          };
        }

        let updated = 0;
        for (const id of ids) {
          const isCurrentlyHidden = state.hiddenClueIds.has(id);
          if (isCurrentlyHidden !== hidden) {
            state.toggleClueHidden(id);
            updated++;
          }
        }

        if (updated > 0) {
          host.syncUi(hidden ? 'clueHide' : 'clueRestore');
        }

        return {
          updated_count: updated,
          hidden,
          active_clues: state.puzzle.clues.length - state.hiddenClueIds.size,
          hidden_clues: state.hiddenClueIds.size,
        };
      },
    },

    // 5. step_history
    {
      name: 'step_history',
      description:
        'Undoes or redoes recent board moves and clue visibility changes. Use when the user wants to revert a mistake or reapply undone actions.',
      inputSchema: {
        type: 'object',
        properties: {
          direction: {
            type: 'string',
            enum: ['undo', 'redo'],
            description: 'Whether to step backward (undo) or forward (redo)',
          },
          steps: {
            type: 'integer',
            minimum: 1,
            maximum: 20,
            description: 'Number of history steps to apply (default: 1)',
          },
        },
        required: ['direction'],
      },
      async execute(input) {
        const state = host.getState();
        const direction = input.direction === 'redo' ? 'redo' : input.direction === 'undo' ? 'undo' : null;
        if (!direction) {
          return {
            error: 'Direction must be "undo" or "redo".',
            code: 'INVALID_DIRECTION',
            retryable: true,
          };
        }

        const requested =
          typeof input.steps === 'number' && Number.isInteger(input.steps)
            ? Math.max(1, Math.min(20, input.steps))
            : 1;

        let applied = 0;
        for (let i = 0; i < requested; i++) {
          const ok = direction === 'undo' ? state.undo() : state.redo();
          if (!ok) break;
          applied++;
        }

        if (applied === 0) {
          return {
            error: direction === 'undo' ? 'Nothing to undo.' : 'Nothing to redo.',
            code: 'HISTORY_EMPTY',
            retryable: false,
          };
        }

        host.syncUi(direction === 'undo' ? 'undo' : 'uiClick');

        return {
          direction,
          steps_applied: applied,
          can_undo: state.canUndo,
          can_redo: state.canRedo,
          solved_cells: state.solvedCellCount,
        };
      },
    },

    // 6. check_mistakes
    {
      name: 'check_mistakes',
      description:
        'Checks the active board for incorrect eliminations and highlights any mistaken cells without revealing the solution. Use when the user asks if they made a mistake.',
      inputSchema: {
        type: 'object',
        properties: {},
      },
      async execute() {
        const state = host.getState();
        const mistakes = state.checkMistakes();
        host.syncUi(mistakes.length > 0 ? 'error' : 'confirm');

        return {
          mistake_count: mistakes.length,
          mistakes: mistakes.map((m) => ({
            category: CATEGORY_NAMES[m.row] ?? `Row ${m.row + 1}`,
            column: m.col + 1,
          })),
          message: state.statusMessage ?? 'Board checked.',
        };
      },
    },

    // 7. request_hint
    {
      name: 'request_hint',
      description:
        'Finds and highlights one explainable pure-logic next step on the board. Use only when the user explicitly asks for a hint, as it increments the hint counter.',
      inputSchema: {
        type: 'object',
        properties: {},
      },
      async execute() {
        const state = host.getState();
        if (state.won) {
          return {
            error: 'Puzzle is already solved; no hint needed.',
            code: 'PUZZLE_ALREADY_SOLVED',
            retryable: false,
          };
        }

        const mistakes = state.findMistakes();
        if (mistakes.length > 0) {
          state.checkMistakes();
          host.syncUi('error');
          return {
            error: `Board has ${mistakes.length} incorrect elimination(s). Undo the mistake before requesting a hint.`,
            code: 'MISTAKES_PRESENT',
            mistakes: mistakes.map((m) => ({
              category: CATEGORY_NAMES[m.row] ?? `Row ${m.row + 1}`,
              column: m.col + 1,
            })),
            retryable: true,
          };
        }

        const hint = state.requestHint();
        if (!hint) {
          host.syncUi('error');
          return {
            error: 'No logical hint could be derived from the current board state.',
            code: 'NO_HINT_AVAILABLE',
            retryable: false,
          };
        }

        host.syncUi('hint');
        return {
          action: hint.kind,
          item: itemName({ row: hint.targetRow, item: hint.targetItem }),
          column: hint.targetCol + 1,
          clue_id: hint.clueId,
          explanation: hint.explanation,
          hints_used: state.hintsUsed,
        };
      },
    },

    // 8. start_puzzle
    {
      name: 'start_puzzle',
      description:
        'Starts a new random puzzle, switches grid size, loads a specific puzzle seed, or restarts the current puzzle. Use when the user wants to begin or reset a game.',
      inputSchema: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['new', 'load_seed', 'restart'],
            description: 'Whether to start a random puzzle, load a seed number, or restart the current board',
          },
          size: {
            type: 'integer',
            enum: [4, 5, 6],
            description: 'Optional grid size (4, 5, or 6); defaults to current size',
          },
          seed: {
            type: 'integer',
            minimum: 1,
            maximum: 999999,
            description: 'Puzzle seed number (required when action is load_seed)',
          },
          discard_progress: {
            type: 'boolean',
            description: 'Set true only after the user confirms discarding an in-progress board',
          },
        },
        required: ['action'],
      },
      async execute(input) {
        const current = host.getState();
        const action =
          input.action === 'new' || input.action === 'load_seed' || input.action === 'restart'
            ? input.action
            : null;
        if (!action) {
          return {
            error: 'Action must be "new", "load_seed", or "restart".',
            code: 'INVALID_ACTION',
            retryable: true,
          };
        }

        const size: GridSize =
          input.size === 4 || input.size === 5 || input.size === 6 ? input.size : current.size;

        let seed = current.puzzle.seed;
        if (action === 'load_seed') {
          if (
            typeof input.seed !== 'number' ||
            !Number.isInteger(input.seed) ||
            input.seed < 1 ||
            input.seed > 999999
          ) {
            return {
              error: 'Provide an integer seed between 1 and 999999 when action is "load_seed".',
              code: 'INVALID_SEED',
              retryable: true,
            };
          }
          seed = input.seed;
        } else if (action === 'new') {
          seed = host.randomSeed();
        }

        // Protect in-progress board work unless explicitly confirmed
        const hasProgress = !current.won && (current.canUndo || current.solvedCellCount > 0);
        if (hasProgress && input.discard_progress !== true) {
          return {
            error: 'Current puzzle has in-progress deductions.',
            code: 'UNSAVED_PROGRESS',
            suggestion:
              'Ask the user whether to discard their current board progress, then call start_puzzle again with discard_progress: true.',
            retryable: true,
          };
        }

        host.startNewPuzzle(size, seed);
        host.syncUi('uiClick');

        const next = host.getState();
        return {
          action,
          size: next.size,
          seed: next.puzzle.seed,
          total_clues: next.puzzle.clues.length,
        };
      },
    },
  ];

  for (const tool of tools) {
    void document.modelContext.registerTool(tool, regOpts);
  }

  return () => controller.abort();
}

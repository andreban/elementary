// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import {
  createInitialBoard,
  evaluateClueStep,
  findNextHint,
  solveByLogic,
} from './solver.ts';
import type { Clue } from './types.ts';

describe('solver', () => {
  it('eliminates outer columns for middle item in a between clue', () => {
    const board = createInitialBoard(4);
    const clue: Clue = {
      id: 1,
      type: 'between',
      orientation: 'horizontal',
      a: { row: 0, item: 0 },
      middle: { row: 1, item: 1 },
      b: { row: 2, item: 2 },
    };

    const step = evaluateClueStep(board, 4, clue);
    expect(step).not.toBeNull();
    // Middle item (row 1, item 1) cannot be in col 0 or col 3
    expect(step!.eliminations).toContainEqual({ row: 1, col: 0, item: 1 });
    expect(step!.eliminations).toContainEqual({ row: 1, col: 3, item: 1 });
  });

  it('enforces immediately-left bounds on both items', () => {
    const board = createInitialBoard(4);
    const clue: Clue = {
      id: 2,
      type: 'immediately-left',
      orientation: 'horizontal',
      a: { row: 0, item: 0 },
      b: { row: 1, item: 2 },
    };

    const step = evaluateClueStep(board, 4, clue);
    expect(step).not.toBeNull();
    // a cannot be in col 3; b cannot be in col 0
    expect(step!.eliminations).toContainEqual({ row: 0, col: 3, item: 0 });
    expect(step!.eliminations).toContainEqual({ row: 1, col: 0, item: 2 });
  });

  it('propagates same-col intersection', () => {
    const board = createInitialBoard(4);
    // Restrict (0, 0) to col 1 only
    board[0]![0]! &= ~(1 << 0);
    board[0]![2]! &= ~(1 << 0);
    board[0]![3]! &= ~(1 << 0);

    const clue: Clue = {
      id: 3,
      type: 'same-col',
      orientation: 'vertical',
      a: { row: 0, item: 0 },
      b: { row: 2, item: 3 },
    };

    const res = solveByLogic(4, [clue], board);
    expect(res.contradiction).toBe(false);
    // Row 2, col 1 must now only have item 3
    expect(res.board[2]![1]).toBe(1 << 3);
  });

  it('produces an explainable hint for a deduction', () => {
    const board = createInitialBoard(4);
    const clues: Clue[] = [
      {
        id: 7,
        type: 'left-of',
        orientation: 'horizontal',
        a: { row: 0, item: 0 },
        b: { row: 1, item: 0 },
      },
    ];

    const hint = findNextHint(board, 4, clues, new Set());
    expect(hint).not.toBeNull();
    expect(hint!.clueId).toBe(7);
    expect(hint!.explanation.length).toBeGreaterThan(10);
  });
});

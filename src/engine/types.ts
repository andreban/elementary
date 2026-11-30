// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

export type GridSize = 4 | 5 | 6;

export interface ItemRef {
  readonly row: number; // 0 .. size - 1 (category index)
  readonly item: number; // 0 .. size - 1 (item index within category)
}

export type ClueOrientation = 'horizontal' | 'vertical';

export type Clue =
  | {
      readonly id: number;
      readonly type: 'same-col';
      readonly orientation: 'vertical';
      readonly a: ItemRef;
      readonly b: ItemRef;
    }
  | {
      readonly id: number;
      readonly type: 'not-same-col';
      readonly orientation: 'vertical';
      readonly a: ItemRef;
      readonly b: ItemRef;
    }
  | {
      readonly id: number;
      readonly type: 'next-to';
      readonly orientation: 'horizontal';
      readonly a: ItemRef;
      readonly b: ItemRef;
    }
  | {
      readonly id: number;
      readonly type: 'not-next-to';
      readonly orientation: 'horizontal';
      readonly a: ItemRef;
      readonly b: ItemRef;
    }
  | {
      readonly id: number;
      readonly type: 'left-of';
      readonly orientation: 'horizontal';
      readonly a: ItemRef;
      readonly b: ItemRef;
    }
  | {
      readonly id: number;
      readonly type: 'immediately-left';
      readonly orientation: 'horizontal';
      readonly a: ItemRef;
      readonly b: ItemRef;
    }
  | {
      readonly id: number;
      readonly type: 'between';
      readonly orientation: 'horizontal';
      readonly a: ItemRef;
      readonly middle: ItemRef;
      readonly b: ItemRef;
    };

/**
 * board[row][col] is a bitmask of remaining candidate items in that cell.
 * Bit `item` (1 << item) is 1 if `item` is still possible at (row, col).
 */
export type BoardMasks = number[][];

export interface EliminationAction {
  readonly row: number;
  readonly col: number;
  readonly item: number;
}

export interface DeductionStep {
  readonly clueId: number | null; // null if deduced from basic row/cell uniqueness
  readonly eliminations: readonly EliminationAction[];
  readonly explanation: string;
}

export interface Puzzle {
  readonly size: GridSize;
  readonly seed: number;
  /** solution[row][col] = item index (0 .. size - 1) */
  readonly solution: readonly (readonly number[])[];
  readonly clues: readonly Clue[];
}

export type ClickMode = 'confirm' | 'eliminate';

export interface HintResult {
  readonly clueId: number | null;
  readonly targetRow: number;
  readonly targetCol: number;
  readonly targetItem: number;
  readonly kind: 'eliminate' | 'confirm';
  readonly explanation: string;
}

export type BestTimes = Partial<Record<GridSize, number>>;

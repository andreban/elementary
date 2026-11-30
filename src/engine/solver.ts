// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

import { describeClue, itemName } from './clues.ts';
import type {
  BoardMasks,
  Clue,
  DeductionStep,
  EliminationAction,
  GridSize,
  HintResult,
  ItemRef,
} from './types.ts';

export function fullMask(size: GridSize): number {
  return (1 << size) - 1;
}

export function createInitialBoard(size: GridSize): BoardMasks {
  const mask = fullMask(size);
  return Array.from({ length: size }, () => Array<number>(size).fill(mask));
}

export function cloneBoard(board: BoardMasks): BoardMasks {
  return board.map((row) => row.slice());
}

export function countBits(mask: number): number {
  let n = mask;
  let count = 0;
  while (n !== 0) {
    n &= n - 1;
    count++;
  }
  return count;
}

export function singleBitValue(mask: number): number {
  if (mask === 0 || (mask & (mask - 1)) !== 0) return -1;
  return 31 - Math.clz32(mask);
}

export function isBoardSolved(board: BoardMasks, size: GridSize): boolean {
  for (let r = 0; r < size; r++) {
    let seen = 0;
    for (let c = 0; c < size; c++) {
      const m = board[r]![c]!;
      if (m === 0 || (m & (m - 1)) !== 0) return false;
      seen |= m;
    }
    if (seen !== fullMask(size)) return false;
  }
  return true;
}

export function hasContradiction(board: BoardMasks, size: GridSize): boolean {
  for (let r = 0; r < size; r++) {
    let rowUnion = 0;
    for (let c = 0; c < size; c++) {
      const m = board[r]![c]!;
      if (m === 0) return true;
      rowUnion |= m;
    }
    if (rowUnion !== fullMask(size)) return true;
  }
  return false;
}

/** Bitmask of columns (bit c = 1 << c) where item ref is still allowed. */
export function possibleColsMask(
  board: BoardMasks,
  size: GridSize,
  ref: ItemRef,
): number {
  const row = board[ref.row]!;
  const itemBit = 1 << ref.item;
  let cols = 0;
  for (let c = 0; c < size; c++) {
    if ((row[c]! & itemBit) !== 0) {
      cols |= 1 << c;
    }
  }
  return cols;
}

function applyEliminations(
  board: BoardMasks,
  eliminations: readonly EliminationAction[],
): boolean {
  let changed = false;
  for (const el of eliminations) {
    const bit = 1 << el.item;
    const prev = board[el.row]![el.col]!;
    if ((prev & bit) !== 0) {
      board[el.row]![el.col] = prev & ~bit;
      changed = true;
    }
  }
  return changed;
}

/**
 * Finds one basic row/cell deduction step (naked single or hidden single).
 */
function findBasicStep(board: BoardMasks, size: GridSize): DeductionStep | null {
  // 1. Naked single in a cell -> eliminate that item from other columns in the same row
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const val = singleBitValue(board[r]![c]!);
      if (val >= 0) {
        const eliminations: EliminationAction[] = [];
        for (let otherC = 0; otherC < size; otherC++) {
          if (otherC !== c && (board[r]![otherC]! & (1 << val)) !== 0) {
            eliminations.push({ row: r, col: otherC, item: val });
          }
        }
        if (eliminations.length > 0) {
          return {
            clueId: null,
            eliminations,
            explanation: `${itemName({ row: r, item: val })} is fixed in Column ${c + 1}, so eliminate it from other columns.`,
          };
        }
      }
    }
  }

  // 2. Hidden single in a row -> item can only go in one column, so eliminate other items from that cell
  for (let r = 0; r < size; r++) {
    for (let item = 0; item < size; item++) {
      const cols = possibleColsMask(board, size, { row: r, item });
      const onlyCol = singleBitValue(cols);
      if (onlyCol >= 0) {
        const cellMask = board[r]![onlyCol]!;
        if (cellMask !== 1 << item) {
          const eliminations: EliminationAction[] = [];
          for (let otherItem = 0; otherItem < size; otherItem++) {
            if (otherItem !== item && (cellMask & (1 << otherItem)) !== 0) {
              eliminations.push({ row: r, col: onlyCol, item: otherItem });
            }
          }
          if (eliminations.length > 0) {
            return {
              clueId: null,
              eliminations,
              explanation: `${itemName({ row: r, item })} can only go in Column ${onlyCol + 1}, so confirm it there.`,
            };
          }
        }
      }
    }
  }

  return null;
}

/**
 * Computes generalized arc-consistency eliminations for a single clue.
 */
export function evaluateClueStep(
  board: BoardMasks,
  size: GridSize,
  clue: Clue,
): DeductionStep | null {
  const colsA = possibleColsMask(board, size, clue.a);
  const colsB = possibleColsMask(board, size, clue.b);

  let supportedA = 0;
  let supportedB = 0;
  let supportedM = 0;

  if (clue.type === 'between') {
    const colsM = possibleColsMask(board, size, clue.middle);
    for (let cM = 1; cM < size - 1; cM++) {
      if ((colsM & (1 << cM)) === 0) continue;
      const leftBit = 1 << (cM - 1);
      const rightBit = 1 << (cM + 1);

      if ((colsA & leftBit) !== 0 && (colsB & rightBit) !== 0) {
        supportedA |= leftBit;
        supportedM |= 1 << cM;
        supportedB |= rightBit;
      }
      if ((colsB & leftBit) !== 0 && (colsA & rightBit) !== 0) {
        supportedB |= leftBit;
        supportedM |= 1 << cM;
        supportedA |= rightBit;
      }
    }

    const eliminations: EliminationAction[] = [];
    collectRemovedCols(colsA & ~supportedA, clue.a, size, eliminations);
    collectRemovedCols(colsM & ~supportedM, clue.middle, size, eliminations);
    collectRemovedCols(colsB & ~supportedB, clue.b, size, eliminations);

    if (eliminations.length === 0) return null;
    const first = eliminations[0]!;
    return {
      clueId: clue.id,
      eliminations,
      explanation: `Clue: ${describeClue(clue)} → ${itemName({ row: first.row, item: first.item })} cannot be in Column ${first.col + 1}.`,
    };
  }

  for (let cA = 0; cA < size; cA++) {
    if ((colsA & (1 << cA)) === 0) continue;
    for (let cB = 0; cB < size; cB++) {
      if ((colsB & (1 << cB)) === 0) continue;
      let valid = false;
      switch (clue.type) {
        case 'same-col':
          valid = cA === cB;
          break;
        case 'not-same-col':
          valid = cA !== cB;
          break;
        case 'next-to':
          valid = Math.abs(cA - cB) === 1;
          break;
        case 'not-next-to':
          valid = Math.abs(cA - cB) !== 1;
          break;
        case 'left-of':
          valid = cA < cB;
          break;
        case 'immediately-left':
          valid = cA + 1 === cB;
          break;
      }
      if (valid) {
        supportedA |= 1 << cA;
        supportedB |= 1 << cB;
      }
    }
  }

  const eliminations: EliminationAction[] = [];
  collectRemovedCols(colsA & ~supportedA, clue.a, size, eliminations);
  collectRemovedCols(colsB & ~supportedB, clue.b, size, eliminations);

  if (eliminations.length === 0) return null;
  const first = eliminations[0]!;
  return {
    clueId: clue.id,
    eliminations,
    explanation: `Clue: ${describeClue(clue)} → ${itemName({ row: first.row, item: first.item })} cannot be in Column ${first.col + 1}.`,
  };
}

function collectRemovedCols(
  removedColsMask: number,
  ref: ItemRef,
  size: GridSize,
  out: EliminationAction[],
): void {
  if (removedColsMask === 0) return;
  for (let c = 0; c < size; c++) {
    if ((removedColsMask & (1 << c)) !== 0) {
      out.push({ row: ref.row, col: c, item: ref.item });
    }
  }
}

export interface SolveResult {
  readonly solved: boolean;
  readonly contradiction: boolean;
  readonly board: BoardMasks;
  readonly steps: number;
}

/**
 * Runs deterministic pure-logic constraint propagation to fixpoint.
 * No guessing / backtracking is ever performed.
 */
export function solveByLogic(
  size: GridSize,
  clues: readonly Clue[],
  startingBoard?: BoardMasks,
): SolveResult {
  const board = startingBoard ? cloneBoard(startingBoard) : createInitialBoard(size);
  let steps = 0;

  while (true) {
    let progress = false;

    const basic = findBasicStep(board, size);
    if (basic) {
      applyEliminations(board, basic.eliminations);
      steps++;
      progress = true;
      if (hasContradiction(board, size)) {
        return { solved: false, contradiction: true, board, steps };
      }
      continue;
    }

    for (const clue of clues) {
      const step = evaluateClueStep(board, size, clue);
      if (step) {
        applyEliminations(board, step.eliminations);
        steps++;
        progress = true;
        if (hasContradiction(board, size)) {
          return { solved: false, contradiction: true, board, steps };
        }
        break;
      }
    }

    if (!progress) break;
  }

  return {
    solved: isBoardSolved(board, size),
    contradiction: hasContradiction(board, size),
    board,
    steps,
  };
}

/**
 * Finds a single actionable, human-explainable next logical move from the
 * current player board state.
 */
export function findNextHint(
  board: BoardMasks,
  size: GridSize,
  clues: readonly Clue[],
  hiddenClueIds: ReadonlySet<number>,
): HintResult | null {
  // Prefer basic hidden/naked singles first
  const basic = findBasicStep(board, size);
  if (basic && basic.eliminations.length > 0) {
    // Check if it's a hidden single (confirming a cell)
    const first = basic.eliminations[0]!;
    const cellMask = board[first.row]![first.col]!;
    // If all eliminations are in the same cell, leaving 1 bit -> confirm hint!
    const allSameCell = basic.eliminations.every(
      (e) => e.row === first.row && e.col === first.col,
    );
    if (allSameCell) {
      let remaining = cellMask;
      for (const e of basic.eliminations) remaining &= ~(1 << e.item);
      const confirmItem = singleBitValue(remaining);
      if (confirmItem >= 0) {
        return {
          clueId: null,
          targetRow: first.row,
          targetCol: first.col,
          targetItem: confirmItem,
          kind: 'confirm',
          explanation: basic.explanation,
        };
      }
    }
    return {
      clueId: null,
      targetRow: first.row,
      targetCol: first.col,
      targetItem: first.item,
      kind: 'eliminate',
      explanation: basic.explanation,
    };
  }

  // Next, prefer visible clues, then hidden clues
  const orderedClues = [
    ...clues.filter((c) => !hiddenClueIds.has(c.id)),
    ...clues.filter((c) => hiddenClueIds.has(c.id)),
  ];

  for (const clue of orderedClues) {
    const step = evaluateClueStep(board, size, clue);
    if (step && step.eliminations.length > 0) {
      const first = step.eliminations[0]!;
      return {
        clueId: clue.id,
        targetRow: first.row,
        targetCol: first.col,
        targetItem: first.item,
        kind: 'eliminate',
        explanation: step.explanation,
      };
    }
  }

  return null;
}

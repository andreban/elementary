// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

import { clueHoldsForSolution } from './clues.ts';
import { SeededRng } from './prng.ts';
import {
  createInitialBoard,
  evaluateClueStep,
  isBoardSolved,
  solveByLogic,
} from './solver.ts';
import type { Clue, GridSize, ItemRef, Puzzle } from './types.ts';

function generateSolution(size: GridSize, rng: SeededRng): number[][] {
  const solution: number[][] = [];
  for (let r = 0; r < size; r++) {
    const row = Array.from({ length: size }, (_, i) => i);
    rng.shuffle(row);
    solution.push(row);
  }
  return solution;
}

function buildAllTrueClues(
  size: GridSize,
  solution: readonly (readonly number[])[],
): Clue[] {
  const clues: Clue[] = [];
  let nextId = 1;

  // Map every (row, item) -> col
  const allItems: { ref: ItemRef; col: number }[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      allItems.push({ ref: { row: r, item: solution[r]![c]! }, col: c });
    }
  }

  // Pairwise clues
  for (let i = 0; i < allItems.length; i++) {
    const a = allItems[i]!;
    for (let j = i + 1; j < allItems.length; j++) {
      const b = allItems[j]!;
      const diff = Math.abs(a.col - b.col);

      // Vertical clues only make sense between different rows
      if (a.ref.row !== b.ref.row) {
        if (a.col === b.col) {
          clues.push({
            id: nextId++,
            type: 'same-col',
            orientation: 'vertical',
            a: a.ref,
            b: b.ref,
          });
        } else {
          clues.push({
            id: nextId++,
            type: 'not-same-col',
            orientation: 'vertical',
            a: a.ref,
            b: b.ref,
          });
        }
      }

      // Horizontal clues
      if (diff === 1) {
        clues.push({
          id: nextId++,
          type: 'next-to',
          orientation: 'horizontal',
          a: a.ref,
          b: b.ref,
        });
        const left = a.col < b.col ? a.ref : b.ref;
        const right = a.col < b.col ? b.ref : a.ref;
        clues.push({
          id: nextId++,
          type: 'immediately-left',
          orientation: 'horizontal',
          a: left,
          b: right,
        });
      } else if (diff > 1) {
        clues.push({
          id: nextId++,
          type: 'not-next-to',
          orientation: 'horizontal',
          a: a.ref,
          b: b.ref,
        });
        const left = a.col < b.col ? a.ref : b.ref;
        const right = a.col < b.col ? b.ref : a.ref;
        clues.push({
          id: nextId++,
          type: 'left-of',
          orientation: 'horizontal',
          a: left,
          b: right,
        });
      }
    }
  }

  // Triple 'between' clues (A - middle - B with distinct rows or items)
  // Sampled cleanly: middle at col 1..size-2, left at col-1, right at col+1
  for (let cM = 1; cM < size - 1; cM++) {
    for (let rM = 0; rM < size; rM++) {
      const midRef: ItemRef = { row: rM, item: solution[rM]![cM]! };
      for (let rL = 0; rL < size; rL++) {
        const leftRef: ItemRef = { row: rL, item: solution[rL]![cM - 1]! };
        for (let rR = 0; rR < size; rR++) {
          const rightRef: ItemRef = { row: rR, item: solution[rR]![cM + 1]! };
          // Keep visually distinct items (prefer different categories where possible)
          if (rL === rR && rL === rM) continue;
          clues.push({
            id: nextId++,
            type: 'between',
            orientation: 'horizontal',
            a: leftRef,
            middle: midRef,
            b: rightRef,
          });
        }
      }
    }
  }

  return clues;
}

/**
 * Builds a balanced, shuffled clue ordering where every clue type
 * (vertical and horizontal) gets fair representation instead of being
 * drowned out by O(N^4) triple 'between' clues.
 */
function buildBalancedClueQueue(allClues: Clue[], rng: SeededRng): Clue[] {
  const byType = new Map<Clue['type'], Clue[]>();
  for (const clue of allClues) {
    const list = byType.get(clue.type);
    if (list) list.push(clue);
    else byType.set(clue.type, [clue]);
  }
  for (const list of byType.values()) {
    rng.shuffle(list);
  }

  // Round-robin weighted draw across clue types for a classic logic-grid mix
  const weights: { type: Clue['type']; quota: number }[] = [
    { type: 'same-col', quota: 3 },
    { type: 'next-to', quota: 3 },
    { type: 'immediately-left', quota: 2 },
    { type: 'between', quota: 2 },
    { type: 'left-of', quota: 2 },
    { type: 'not-same-col', quota: 2 },
    { type: 'not-next-to', quota: 1 },
  ];

  const queue: Clue[] = [];
  let added = true;
  while (added) {
    added = false;
    const round: Clue[] = [];
    for (const { type, quota } of weights) {
      const list = byType.get(type);
      if (!list || list.length === 0) continue;
      for (let k = 0; k < quota && list.length > 0; k++) {
        round.push(list.pop()!);
        added = true;
      }
    }
    rng.shuffle(round);
    queue.push(...round);
  }
  return queue;
}

export function normalizeSeed(seed: number): number {
  const n = Math.floor(Math.abs(seed));
  if (!Number.isFinite(n) || n < 1) return 1;
  return ((n - 1) % 999999) + 1;
}

/**
 * Generates a deterministic, guaranteed pure-logic solvable Elementary puzzle
 * for the given grid size and seed, with redundant clues pruned.
 */
export function generatePuzzle(size: GridSize, rawSeed: number): Puzzle {
  const seed = normalizeSeed(rawSeed);
  const rng = new SeededRng((seed * 0x9e3779b1) ^ (size * 0x85ebca6b));

  const solution = generateSolution(size, rng);
  const allClues = buildAllTrueClues(size, solution);
  const orderedCandidates = buildBalancedClueQueue(allClues, rng);

  const selected: Clue[] = [];
  let currentBoard = createInitialBoard(size);

  // Greedily pick clues that make immediate logical progress on the current board
  for (const clue of orderedCandidates) {
    if (isBoardSolved(currentBoard, size)) break;
    const step = evaluateClueStep(currentBoard, size, clue);
    if (!step) continue;

    selected.push(clue);
    const res = solveByLogic(size, selected, currentBoard);
    currentBoard = res.board;
  }

  // Fallback pass (in rare cases where two clues only interact together)
  if (!isBoardSolved(currentBoard, size)) {
    for (const clue of orderedCandidates) {
      if (isBoardSolved(currentBoard, size)) break;
      if (selected.includes(clue)) continue;
      selected.push(clue);
      const res = solveByLogic(size, selected);
      currentBoard = res.board;
    }
  }

  // Prune redundant clues in random order while maintaining pure-logic solvability
  const pruneOrder = rng.shuffle(selected.slice());
  let minimal = selected.slice();

  for (const candidate of pruneOrder) {
    const without = minimal.filter((c) => c.id !== candidate.id);
    if (without.length === 0) continue;
    const check = solveByLogic(size, without);
    if (check.solved && !check.contradiction) {
      minimal = without;
    }
  }

  // Re-index clue IDs cleanly (1..K) and sort horizontal first, then vertical
  const ordered = [
    ...minimal.filter((c) => c.orientation === 'horizontal'),
    ...minimal.filter((c) => c.orientation === 'vertical'),
  ].map((clue, index): Clue => ({ ...clue, id: index + 1 }));

  // Sanity verification: every clue must hold for the generated solution
  for (const clue of ordered) {
    if (!clueHoldsForSolution(clue, solution)) {
      throw new Error(`Generator invariant failed for clue #${clue.id}`);
    }
  }

  return {
    size,
    seed,
    solution,
    clues: ordered,
  };
}

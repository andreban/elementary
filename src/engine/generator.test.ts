// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { clueHoldsForSolution } from './clues.ts';
import { generatePuzzle } from './generator.ts';
import { singleBitValue, solveByLogic } from './solver.ts';
import type { GridSize } from './types.ts';

describe('generator', () => {
  const sizes: GridSize[] = [4, 5, 6];

  for (const size of sizes) {
    it(`generates deterministic, pure-logic solvable ${size}x${size} puzzles`, () => {
      for (const seed of [1, 42, 1337, 9999]) {
        const puzzle = generatePuzzle(size, seed);
        const puzzleRepeat = generatePuzzle(size, seed);

        // Deterministic for identical seed
        expect(puzzle.solution).toEqual(puzzleRepeat.solution);
        expect(puzzle.clues).toEqual(puzzleRepeat.clues);
        expect(puzzle.clues.length).toBeGreaterThan(0);

        // Every clue holds for the solution
        for (const clue of puzzle.clues) {
          expect(clueHoldsForSolution(clue, puzzle.solution)).toBe(true);
        }

        // Pure-logic solver solves to the exact unique solution
        const result = solveByLogic(size, puzzle.clues);
        expect(result.contradiction).toBe(false);
        expect(result.solved).toBe(true);

        for (let r = 0; r < size; r++) {
          for (let c = 0; c < size; c++) {
            expect(singleBitValue(result.board[r]![c]!)).toBe(puzzle.solution[r]![c]!);
          }
        }
      }
    });
  }
});

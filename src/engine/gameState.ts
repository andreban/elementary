// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

import { generatePuzzle } from './generator.ts';
import {
  cloneBoard,
  countBits,
  createInitialBoard,
  findNextHint,
  isBoardSolved,
  singleBitValue,
} from './solver.ts';
import type {
  BoardMasks,
  GridSize,
  HintResult,
  Puzzle,
} from './types.ts';

export interface HistoryEntry {
  readonly board: BoardMasks;
  readonly hiddenClueIds: number[];
}

export interface SerializedGameState {
  readonly version: 1;
  readonly size: GridSize;
  readonly seed: number;
  readonly board: BoardMasks;
  readonly hiddenClueIds: number[];
  readonly undoStack?: readonly HistoryEntry[];
  readonly elapsedSeconds: number;
  readonly hintsUsed: number;
  readonly won: boolean;
}

export interface MistakeCell {
  readonly row: number;
  readonly col: number;
}

export class GameState {
  public readonly puzzle: Puzzle;
  public board: BoardMasks;
  public hiddenClueIds: Set<number>;
  public elapsedSeconds: number;
  public hintsUsed: number;
  public won: boolean;
  public activeHint: HintResult | null = null;
  public mistakeCells: MistakeCell[] = [];
  public statusMessage: string | null = null;

  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];

  constructor(puzzle: Puzzle, initialBoard?: BoardMasks) {
    this.puzzle = puzzle;
    this.board = initialBoard ? cloneBoard(initialBoard) : createInitialBoard(puzzle.size);
    this.hiddenClueIds = new Set<number>();
    this.elapsedSeconds = 0;
    this.hintsUsed = 0;
    this.won = this.checkWin();
  }

  static fromSeed(size: GridSize, seed: number): GameState {
    const puzzle = generatePuzzle(size, seed);
    return new GameState(puzzle);
  }

  get size(): GridSize {
    return this.puzzle.size;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  get solvedCellCount(): number {
    let count = 0;
    for (let r = 0; r < this.size; r++) {
      for (let c = 0; c < this.size; c++) {
        if (singleBitValue(this.board[r]![c]!) >= 0) {
          count++;
        }
      }
    }
    return count;
  }

  private pushHistory(): void {
    this.undoStack.push({
      board: cloneBoard(this.board),
      hiddenClueIds: Array.from(this.hiddenClueIds),
    });
    if (this.undoStack.length > 200) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  /**
   * Propagates naked singles within a row: whenever a cell has exactly 1
   * candidate left, remove that candidate from all other cells in the same row.
   */
  private propagateRowNakedSingles(row: number): void {
    let changed = true;
    while (changed) {
      changed = false;
      for (let c = 0; c < this.size; c++) {
        const val = singleBitValue(this.board[row]![c]!);
        if (val < 0) continue;
        const bit = 1 << val;
        for (let otherC = 0; otherC < this.size; otherC++) {
          if (otherC === c) continue;
          const prev = this.board[row]![otherC]!;
          if ((prev & bit) !== 0 && countBits(prev) > 1) {
            this.board[row]![otherC] = prev & ~bit;
            changed = true;
          }
        }
      }
    }
  }

  /**
   * Confirms `item` at `(row, col)`. Returns true if state changed.
   */
  confirmItem(row: number, col: number, item: number): boolean {
    if (this.won) return false;
    const mask = this.board[row]?.[col];
    if (mask === undefined) return false;
    const bit = 1 << item;
    if ((mask & bit) === 0 || mask === bit) return false;

    this.pushHistory();
    this.board[row]![col] = bit;
    this.propagateRowNakedSingles(row);
    this.clearFeedback();
    this.won = this.checkWin();
    return true;
  }

  /**
   * Eliminates `item` from `(row, col)`. Returns true if state changed.
   */
  eliminateItem(row: number, col: number, item: number): boolean {
    if (this.won) return false;
    const mask = this.board[row]?.[col];
    if (mask === undefined) return false;
    const bit = 1 << item;
    if ((mask & bit) === 0) return false;
    // Do not allow eliminating the final remaining candidate in a cell
    if (countBits(mask) <= 1) return false;

    this.pushHistory();
    this.board[row]![col] = mask & ~bit;
    this.propagateRowNakedSingles(row);
    this.clearFeedback();
    this.won = this.checkWin();
    return true;
  }

  /**
   * Restores a previously eliminated candidate `item` into `(row, col)`.
   * Returns true if state changed.
   */
  restoreItem(row: number, col: number, item: number): boolean {
    if (this.won) return false;
    const mask = this.board[row]?.[col];
    if (mask === undefined) return false;
    const bit = 1 << item;
    if ((mask & bit) !== 0) return false;

    this.pushHistory();
    this.board[row]![col] = mask | bit;
    this.clearFeedback();
    this.won = this.checkWin();
    return true;
  }

  /**
   * Un-confirms a confirmed cell `(row, col)` by restoring all candidates in
   * that cell, and restoring the previously confirmed item into other
   * non-confirmed cells in the same row.
   */
  unconfirmCell(row: number, col: number): boolean {
    if (this.won) return false;
    const mask = this.board[row]?.[col];
    if (mask === undefined) return false;
    const confirmedItem = singleBitValue(mask);
    if (confirmedItem < 0) return false;

    const allBits = (1 << this.size) - 1;
    this.pushHistory();
    this.board[row]![col] = allBits;
    const bit = 1 << confirmedItem;
    for (let c = 0; c < this.size; c++) {
      if (c === col) continue;
      if (singleBitValue(this.board[row]![c]!) < 0) {
        this.board[row]![c] = this.board[row]![c]! | bit;
      }
    }
    this.clearFeedback();
    this.won = this.checkWin();
    return true;
  }

  toggleClueHidden(clueId: number): boolean {
    const exists = this.puzzle.clues.some((c) => c.id === clueId);
    if (!exists) return false;

    this.pushHistory();
    if (this.hiddenClueIds.has(clueId)) {
      this.hiddenClueIds.delete(clueId);
    } else {
      this.hiddenClueIds.add(clueId);
    }
    return true;
  }

  undo(): boolean {
    const entry = this.undoStack.pop();
    if (!entry) return false;
    this.redoStack.push({
      board: cloneBoard(this.board),
      hiddenClueIds: Array.from(this.hiddenClueIds),
    });
    this.board = cloneBoard(entry.board);
    this.hiddenClueIds = new Set(entry.hiddenClueIds);
    this.won = this.checkWin();
    this.clearFeedback();
    return true;
  }

  redo(): boolean {
    const entry = this.redoStack.pop();
    if (!entry) return false;
    this.undoStack.push({
      board: cloneBoard(this.board),
      hiddenClueIds: Array.from(this.hiddenClueIds),
    });
    this.board = cloneBoard(entry.board);
    this.hiddenClueIds = new Set(entry.hiddenClueIds);
    this.won = this.checkWin();
    this.clearFeedback();
    return true;
  }

  restart(): void {
    this.pushHistory();
    this.board = createInitialBoard(this.size);
    this.hiddenClueIds.clear();
    this.won = false;
    this.clearFeedback();
  }

  findMistakes(): MistakeCell[] {
    const mistakes: MistakeCell[] = [];
    for (let r = 0; r < this.size; r++) {
      for (let c = 0; c < this.size; c++) {
        const expectedItem = this.puzzle.solution[r]![c]!;
        const mask = this.board[r]![c]!;
        if ((mask & (1 << expectedItem)) === 0) {
          mistakes.push({ row: r, col: c });
        }
      }
    }
    return mistakes;
  }

  checkMistakes(): MistakeCell[] {
    const mistakes = this.findMistakes();
    this.mistakeCells = mistakes;
    this.activeHint = null;
    if (mistakes.length === 0) {
      this.statusMessage = 'No mistakes found — all deductions are consistent!';
    } else {
      this.statusMessage =
        mistakes.length === 1
          ? '1 cell has an incorrect elimination (highlighted in red). Try Undo!'
          : `${mistakes.length} cells have incorrect eliminations (highlighted in red). Try Undo!`;
    }
    return mistakes;
  }

  requestHint(): HintResult | null {
    if (this.won) return null;
    const mistakes = this.findMistakes();
    if (mistakes.length > 0) {
      this.mistakeCells = mistakes;
      this.activeHint = null;
      this.statusMessage =
        'Fix the highlighted mistake(s) with Undo before requesting a hint.';
      return null;
    }

    const hint = findNextHint(
      this.board,
      this.size,
      this.puzzle.clues,
      this.hiddenClueIds,
    );
    if (hint) {
      this.hintsUsed++;
      this.activeHint = hint;
      this.mistakeCells = [];
      this.statusMessage = hint.explanation;
      // If the hint refers to a hidden clue, surface it from the holding bin
      if (hint.clueId !== null && this.hiddenClueIds.has(hint.clueId)) {
        this.hiddenClueIds.delete(hint.clueId);
      }
    } else {
      this.statusMessage = 'No further hints available.';
    }
    return hint;
  }

  clearFeedback(): void {
    this.activeHint = null;
    this.mistakeCells = [];
    this.statusMessage = null;
  }

  private checkWin(): boolean {
    if (!isBoardSolved(this.board, this.size)) return false;
    for (let r = 0; r < this.size; r++) {
      for (let c = 0; c < this.size; c++) {
        if (singleBitValue(this.board[r]![c]!) !== this.puzzle.solution[r]![c]!) {
          return false;
        }
      }
    }
    return true;
  }

  serialize(): SerializedGameState {
    return {
      version: 1,
      size: this.size,
      seed: this.puzzle.seed,
      board: cloneBoard(this.board),
      hiddenClueIds: Array.from(this.hiddenClueIds),
      undoStack: this.undoStack.slice(-60).map((entry) => ({
        board: cloneBoard(entry.board),
        hiddenClueIds: entry.hiddenClueIds.slice(),
      })),
      elapsedSeconds: this.elapsedSeconds,
      hintsUsed: this.hintsUsed,
      won: this.won,
    };
  }

  static deserialize(data: SerializedGameState): GameState {
    const puzzle = generatePuzzle(data.size, data.seed);
    const state = new GameState(puzzle, data.board);
    const validClueId = (id: number) => puzzle.clues.some((c) => c.id === id);
    state.hiddenClueIds = new Set(data.hiddenClueIds.filter(validClueId));
    if (Array.isArray(data.undoStack)) {
      state.undoStack = data.undoStack.slice(-60).map((entry) => ({
        board: cloneBoard(entry.board),
        hiddenClueIds: entry.hiddenClueIds.filter(validClueId),
      }));
    }
    state.elapsedSeconds = Math.max(0, Math.floor(data.elapsedSeconds));
    state.hintsUsed = Math.max(0, Math.floor(data.hintsUsed));
    state.won = state.checkWin();
    return state;
  }
}

// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { GameState } from './gameState.ts';
import { singleBitValue } from './solver.ts';

describe('GameState', () => {
  it('confirms items, propagates row conflicts, and supports undo/redo', () => {
    const state = GameState.fromSeed(4, 101);
    const targetItem = state.puzzle.solution[0]![0]!;

    expect(state.confirmItem(0, 0, targetItem)).toBe(true);
    expect(singleBitValue(state.board[0]![0]!)).toBe(targetItem);
    // Other columns in row 0 must no longer allow targetItem
    for (let c = 1; c < 4; c++) {
      expect(state.board[0]![c]! & (1 << targetItem)).toBe(0);
    }

    expect(state.canUndo).toBe(true);
    expect(state.undo()).toBe(true);
    expect(state.board[0]![0]).toBe(0b1111);

    expect(state.canRedo).toBe(true);
    expect(state.redo()).toBe(true);
    expect(singleBitValue(state.board[0]![0]!)).toBe(targetItem);
  });

  it('detects mistakes when the true solution item is eliminated', () => {
    const state = GameState.fromSeed(4, 202);
    const trueItem = state.puzzle.solution[1]![2]!;

    expect(state.eliminateItem(1, 2, trueItem)).toBe(true);
    const mistakes = state.checkMistakes();
    expect(mistakes).toContainEqual({ row: 1, col: 2 });
  });

  it('detects win when all cells match the solution', () => {
    const state = GameState.fromSeed(4, 303);
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        state.confirmItem(r, c, state.puzzle.solution[r]![c]!);
      }
    }
    expect(state.won).toBe(true);
  });

  it('round-trips through serialize/deserialize', () => {
    const state = GameState.fromSeed(5, 777);
    const firstClueId = state.puzzle.clues[0]!.id;
    state.toggleClueHidden(firstClueId);
    state.confirmItem(0, 0, state.puzzle.solution[0]![0]!);
    state.elapsedSeconds = 45;

    const restored = GameState.deserialize(state.serialize());
    expect(restored.puzzle.seed).toBe(777);
    expect(restored.size).toBe(5);
    expect(restored.hiddenClueIds.has(firstClueId)).toBe(true);
    expect(restored.elapsedSeconds).toBe(45);
    expect(restored.board).toEqual(state.board);
    expect(restored.canUndo).toBe(true);
  });

  it('restores eliminated items and un-confirms cells cleanly', () => {
    const state = GameState.fromSeed(4, 555);
    const wrongItem = (state.puzzle.solution[0]![0]! + 1) % 4;

    // Eliminate and restore a single item
    expect(state.eliminateItem(0, 0, wrongItem)).toBe(true);
    expect(state.board[0]![0]! & (1 << wrongItem)).toBe(0);
    expect(state.restoreItem(0, 0, wrongItem)).toBe(true);
    expect(state.board[0]![0]! & (1 << wrongItem)).not.toBe(0);

    // Confirm and un-confirm a cell
    expect(state.confirmItem(0, 0, wrongItem)).toBe(true);
    expect(singleBitValue(state.board[0]![0]!)).toBe(wrongItem);
    expect(state.unconfirmCell(0, 0)).toBe(true);
    expect(state.board[0]![0]).toBe(0b1111);
    for (let c = 1; c < 4; c++) {
      expect(state.board[0]![c]! & (1 << wrongItem)).not.toBe(0);
    }

    // Even when an entire row is confirmed (with swapped/wrong items),
    // unconfirmCell must still reopen a confirmed cell
    for (let c = 0; c < 4; c++) {
      state.confirmItem(1, c, (c + 1) % 4);
    }
    expect(state.unconfirmCell(1, 0)).toBe(true);
    expect(state.board[1]![0]).toBe(0b1111);
  });
});

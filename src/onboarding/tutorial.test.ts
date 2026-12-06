// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { GameState } from '../engine/gameState.ts';
import { countBits, solveByLogic } from '../engine/solver.ts';
import {
  buildTutorialScenario,
  captureReplaySnapshot,
  createTutorialGameState,
  OnboardingController,
  TUTORIAL_PUZZLE_SEED,
  type ReplaySnapshot,
} from './tutorial.ts';

describe('tutorial scenario & onboarding controller', () => {
  it('builds a valid deterministic 4x4 tutorial scenario', () => {
    const scenario = buildTutorialScenario();
    expect(scenario.seed).toBe(TUTORIAL_PUZZLE_SEED);
    expect(scenario.puzzle.size).toBe(4);
    expect(scenario.elimClue.orientation).toBe('horizontal');
    expect(scenario.confirmClue.type).toBe('same-col');
    expect(scenario.confirmClue.orientation).toBe('vertical');

    const state = createTutorialGameState(scenario);
    expect(state.solvedCellCount).toBe(1);
    expect(state.won).toBe(false);
    expect(state.checkMistakes()).toHaveLength(0);

    const elimMask = state.board[scenario.elimTarget.row]![scenario.elimTarget.col]!;
    expect(countBits(elimMask)).toBeGreaterThanOrEqual(3);

    const confirmMask = state.board[scenario.confirmTarget.row]![scenario.confirmTarget.col]!;
    expect(countBits(confirmMask)).toBeGreaterThanOrEqual(2);
    expect((confirmMask & (1 << scenario.confirmTarget.item)) !== 0).toBe(true);

    expect(solveByLogic(4, scenario.puzzle.clues).solved).toBe(true);
  });

  it('guides through all 5 steps via mini-icon and enforces guardrails', () => {
    const controller = new OnboardingController();
    const scenario = controller.getScenario();
    const state = controller.start('first-run');

    expect(controller.isActive()).toBe(true);
    expect(controller.getStep()).toBe('read-clues');

    // Step 1: utility controls allowed; board/hint blocked
    expect(controller.isCanvasActionAllowed({ kind: 'button', id: 'mute' }, 0, state)).toBe(true);
    expect(controller.isCanvasActionAllowed({ kind: 'button', id: 'help' }, 0, state)).toBe(true);
    expect(controller.isCanvasActionAllowed({ kind: 'button', id: 'hint' }, 0, state)).toBe(false);
    expect(controller.isCanvasActionAllowed({ kind: 'button', id: 'size-6' }, 0, state)).toBe(false);
    expect(
      controller.isCanvasActionAllowed(
        { kind: 'mini-icon', row: scenario.elimTarget.row, col: scenario.elimTarget.col, item: scenario.elimTarget.item },
        2,
        state,
      ),
    ).toBe(false);

    expect(controller.advanceFromReadClues()).toBe(true);
    expect(controller.getStep()).toBe('eliminate');
    expect(state.hintsUsed).toBe(0);

    // Step 2: left-click or right-click on the target is allowed in any click mode
    const elimSlot = {
      kind: 'mini-icon' as const,
      row: scenario.elimTarget.row,
      col: scenario.elimTarget.col,
      item: scenario.elimTarget.item,
    };
    expect(controller.isCanvasActionAllowed(elimSlot, 0, state)).toBe(true);
    expect(controller.isCanvasActionAllowed(elimSlot, 2, state)).toBe(true);
    expect(controller.getGuidedSlotAction(elimSlot, 0)).toBe('eliminate');
    expect(controller.getGuidedSlotAction(elimSlot, 2)).toBe('eliminate');
    const nonTargetSlot = {
      kind: 'mini-icon' as const,
      row: scenario.confirmTarget.row,
      col: scenario.confirmTarget.col,
      item: scenario.confirmTarget.item,
    };
    expect(controller.isCanvasActionAllowed(nonTargetSlot, 2, state)).toBe(false);
    expect(controller.getGuidedSlotAction(nonTargetSlot, 2)).toBeNull();
    expect(controller.getGuidedSlotAction(nonTargetSlot, 0)).toBeNull();

    expect(state.eliminateItem(elimSlot.row, elimSlot.col, elimSlot.item)).toBe(true);
    expect(controller.syncProgress(state, false)).toBe(true);
    expect(controller.getStep()).toBe('confirm');

    // Step 3: confirm target via left-click in any click mode
    const confirmSlot = {
      kind: 'mini-icon' as const,
      row: scenario.confirmTarget.row,
      col: scenario.confirmTarget.col,
      item: scenario.confirmTarget.item,
    };
    expect(controller.isCanvasActionAllowed(confirmSlot, 2, state)).toBe(false);
    expect(controller.getGuidedSlotAction(confirmSlot, 2)).toBeNull();
    expect(controller.isCanvasActionAllowed(confirmSlot, 0, state)).toBe(true);
    expect(controller.getGuidedSlotAction(confirmSlot, 0)).toBe('confirm');
    expect(controller.getGuidedSlotAction(elimSlot, 0)).toBeNull();

    expect(state.confirmItem(confirmSlot.row, confirmSlot.col, confirmSlot.item)).toBe(true);
    expect(controller.syncProgress(state, false)).toBe(true);
    expect(controller.getStep()).toBe('hide-clue');

    // Step 4: hide confirmClue only
    expect(controller.isCanvasActionAllowed({ kind: 'clue', clueId: scenario.elimClue.id }, 0, state)).toBe(false);
    expect(controller.isCanvasActionAllowed({ kind: 'clue', clueId: scenario.confirmClue.id }, 0, state)).toBe(true);
    expect(state.toggleClueHidden(scenario.confirmClue.id)).toBe(true);
    expect(controller.syncProgress(state, false)).toBe(true);
    expect(controller.getStep()).toBe('hint-and-modes');

    // Step 5: hint button allowed -> real requestHint() advances to complete
    expect(controller.isCanvasActionAllowed({ kind: 'button', id: 'hint' }, 0, state)).toBe(true);
    const hint = state.requestHint();
    expect(hint).not.toBeNull();
    expect(state.won).toBe(false);
    expect(state.checkMistakes()).toHaveLength(0);
    expect(controller.syncProgress(state, true)).toBe(true);
    expect(controller.getStep()).toBe('complete');

    const completeView = controller.getStepView('desktop', false, null, 'confirm');
    expect(completeView.primaryLabel).toBe('Start Playing');
    expect(completeView.secondaryLabel).toBeNull();
    expect(completeView.nudgeMessage).toBeNull();

    controller.recordOffTargetClick();
    expect(controller.getStepView('desktop', false, null, 'confirm').nudgeMessage).toBe(
      'Click Start Playing to continue on this board.',
    );

    const finished = controller.finish('play-tutorial');
    expect(finished).toEqual({ restoreSnapshot: null, nextStatus: 'completed' });
    expect(controller.isActive()).toBe(false);
    expect(controller.exit()).toEqual({ restoreSnapshot: null, nextStatus: null });
  });

  it('supports cell-zoom workflow and responsive step copy', () => {
    const controller = new OnboardingController();
    const scenario = controller.getScenario();
    const state = controller.start('first-run');
    controller.advanceFromReadClues();

    const preZoomView = controller.getStepView('mobile', true, null, 'confirm');
    expect(preZoomView.body).toContain('zoom in');

    // Off-target cell-zoom blocked; target cell-zoom allowed
    const otherRow = (scenario.elimTarget.row + 1) % 4;
    expect(
      controller.isCanvasActionAllowed({ kind: 'cell-zoom', row: otherRow, col: scenario.elimTarget.col }, 0, state),
    ).toBe(false);
    expect(
      controller.isCanvasActionAllowed(
        { kind: 'cell-zoom', row: scenario.elimTarget.row, col: scenario.elimTarget.col },
        0,
        state,
      ),
    ).toBe(true);

    // Zoomed slot restore (eliminated: true) blocked; candidate zoom-slot allowed in Cross mode
    expect(
      controller.isCanvasActionAllowed(
        { kind: 'zoom-slot', row: scenario.elimTarget.row, col: scenario.elimTarget.col, item: scenario.elimTarget.item, eliminated: true },
        0,
        state,
      ),
    ).toBe(false);
    expect(
      controller.isCanvasActionAllowed(
        { kind: 'zoom-slot', row: scenario.elimTarget.row, col: scenario.elimTarget.col, item: scenario.elimTarget.item, eliminated: false },
        0,
        state,
      ),
    ).toBe(true);

    const elimZoomSlot = {
      kind: 'zoom-slot' as const,
      row: scenario.elimTarget.row,
      col: scenario.elimTarget.col,
      item: scenario.elimTarget.item,
      eliminated: false,
    };
    expect(controller.getGuidedSlotAction(elimZoomSlot, 0)).toBe('eliminate');

    const zoomedView = controller.getStepView('mobile', true, { row: scenario.elimTarget.row, col: scenario.elimTarget.col }, 'eliminate');
    expect(zoomedView.body).toContain('Cross mode is active');

    controller.recordOffTargetClick();
    expect(controller.getStepView('mobile', true, null, 'confirm').nudgeMessage).toBe(
      `Tap the highlighted cell in Column ${scenario.elimTarget.col + 1} first, or tap Exit to play freely.`,
    );

    // Step 3 zoom-slot confirm
    state.eliminateItem(scenario.elimTarget.row, scenario.elimTarget.col, scenario.elimTarget.item);
    controller.syncProgress(state, false);
    expect(
      controller.getGuidedSlotAction(
        { kind: 'zoom-slot', row: scenario.confirmTarget.row, col: scenario.confirmTarget.col, item: scenario.confirmTarget.item, eliminated: false },
        0,
      ),
    ).toBe('confirm');

    expect(controller.exit()).toEqual({ restoreSnapshot: null, nextStatus: 'skipped' });
  });

  it('preserves or drops ReplaySnapshot across exit, finish, and external dismissal', () => {
    const controller = new OnboardingController();
    const prior = createTutorialGameState(controller.getScenario());
    prior.elapsedSeconds = 42;
    const snapshot: ReplaySnapshot = {
      serializedState: prior.serialize(),
      lastSize: 6,
      activeTab: 'vertical',
    };

    controller.start('replay', snapshot);
    expect(controller.hasReplaySnapshot()).toBe(true);
    expect(controller.getReplaySnapshot()).toEqual(snapshot);
    expect(controller.exit()).toEqual({ restoreSnapshot: snapshot, nextStatus: null });
    expect(controller.getReplaySnapshot()).toBeNull();
    expect(controller.isActive()).toBe(false);

    controller.start('replay', snapshot);
    expect(controller.finish('restore-previous')).toEqual({
      restoreSnapshot: snapshot,
      nextStatus: 'completed',
    });

    controller.start('replay', snapshot);
    expect(controller.finish('play-tutorial')).toEqual({
      restoreSnapshot: null,
      nextStatus: 'completed',
    });

    controller.start('replay', snapshot);
    expect(controller.dismissForExternalAction()).toEqual({ nextStatus: null });
    expect(controller.hasReplaySnapshot()).toBe(false);
    expect(controller.isActive()).toBe(false);

    controller.start('first-run');
    expect(controller.dismissForExternalAction()).toEqual({ nextStatus: 'skipped' });
  });

  it('captures in-progress ReplaySnapshot faithfully, skips won boards, and renders replay complete choices', () => {
    const controller = new OnboardingController();
    const scenario = controller.getScenario();

    const inProgress = GameState.fromSeed(6, 77);
    const firstClueId = inProgress.puzzle.clues[0]!.id;
    inProgress.eliminateItem(0, 0, inProgress.puzzle.solution[0]![0]! === 0 ? 1 : 0);
    inProgress.toggleClueHidden(firstClueId);
    inProgress.elapsedSeconds = 85;
    inProgress.hintsUsed = 2;

    const snapshot = captureReplaySnapshot(inProgress, 6, 'bin');
    expect(snapshot).not.toBeNull();
    expect(snapshot!.lastSize).toBe(6);
    expect(snapshot!.activeTab).toBe('bin');

    const restored = GameState.deserialize(snapshot!.serializedState);
    expect(restored.size).toBe(6);
    expect(restored.puzzle.seed).toBe(77);
    expect(restored.board).toEqual(inProgress.board);
    expect(restored.hiddenClueIds).toEqual(inProgress.hiddenClueIds);
    expect(restored.canUndo).toBe(true);
    expect(restored.elapsedSeconds).toBe(85);
    expect(restored.hintsUsed).toBe(2);

    // Advance replay with snapshot to Step 5 completion
    const replayState = controller.start('replay', snapshot);
    controller.advanceFromReadClues();
    replayState.eliminateItem(scenario.elimTarget.row, scenario.elimTarget.col, scenario.elimTarget.item);
    controller.syncProgress(replayState, false);
    replayState.confirmItem(scenario.confirmTarget.row, scenario.confirmTarget.col, scenario.confirmTarget.item);
    controller.syncProgress(replayState, false);
    replayState.toggleClueHidden(scenario.confirmClue.id);
    controller.syncProgress(replayState, false);
    replayState.requestHint();
    controller.syncProgress(replayState, true);

    expect(controller.getStep()).toBe('complete');
    const replayComplete = controller.getStepView('desktop', false, null, 'confirm');
    expect(replayComplete.primaryLabel).toBe('Return to Previous Game');
    expect(replayComplete.secondaryLabel).toBe('Play This 4x4 Board');
    expect(replayComplete.showExit).toBe(false);

    controller.recordOffTargetClick();
    expect(controller.getStepView('desktop', false, null, 'confirm').nudgeMessage).toBe(
      'Click Return to Previous Game or Play This 4x4 Board to continue.',
    );

    // Won board yields null snapshot and single Start Playing button on completion
    const solved = GameState.fromSeed(4, 12);
    for (let r = 0; r < solved.size; r++) {
      for (let c = 0; c < solved.size; c++) {
        solved.confirmItem(r, c, solved.puzzle.solution[r]![c]!);
      }
    }
    expect(solved.won).toBe(true);
    expect(captureReplaySnapshot(solved, 4, 'horizontal')).toBeNull();

    const wonReplayState = controller.start('replay', null);
    controller.advanceFromReadClues();
    wonReplayState.eliminateItem(scenario.elimTarget.row, scenario.elimTarget.col, scenario.elimTarget.item);
    controller.syncProgress(wonReplayState, false);
    wonReplayState.confirmItem(scenario.confirmTarget.row, scenario.confirmTarget.col, scenario.confirmTarget.item);
    controller.syncProgress(wonReplayState, false);
    wonReplayState.toggleClueHidden(scenario.confirmClue.id);
    controller.syncProgress(wonReplayState, false);
    wonReplayState.requestHint();
    controller.syncProgress(wonReplayState, true);

    const noSnapshotComplete = controller.getStepView('mobile', false, null, 'confirm');
    expect(noSnapshotComplete.primaryLabel).toBe('Start Playing');
    expect(noSnapshotComplete.secondaryLabel).toBeNull();
    expect(noSnapshotComplete.showExit).toBe(false);
  });

  it('left-click-only walkthrough works in first-run and replay', () => {
    const prior = createTutorialGameState(buildTutorialScenario());
    const snapshot: ReplaySnapshot = { serializedState: prior.serialize(), lastSize: 6, activeTab: 'vertical' };

    for (const mode of ['first-run', 'replay'] as const) {
      const controller = new OnboardingController();
      const scenario = controller.getScenario();
      const state = controller.start(mode, mode === 'replay' ? snapshot : null);
      controller.advanceFromReadClues();

      const elimSlot = { kind: 'mini-icon' as const, row: scenario.elimTarget.row, col: scenario.elimTarget.col, item: scenario.elimTarget.item };
      expect(controller.isCanvasActionAllowed(elimSlot, 0, state)).toBe(true);
      expect(controller.getGuidedSlotAction(elimSlot, 0)).toBe('eliminate');
      state.eliminateItem(elimSlot.row, elimSlot.col, elimSlot.item);
      expect(controller.syncProgress(state, false)).toBe(true);
      expect(controller.getStep()).toBe('confirm');

      const confirmSlot = { kind: 'mini-icon' as const, row: scenario.confirmTarget.row, col: scenario.confirmTarget.col, item: scenario.confirmTarget.item };
      expect(controller.isCanvasActionAllowed(confirmSlot, 0, state)).toBe(true);
      expect(controller.getGuidedSlotAction(confirmSlot, 0)).toBe('confirm');
      state.confirmItem(confirmSlot.row, confirmSlot.col, confirmSlot.item);
      controller.syncProgress(state, false);

      expect(controller.isCanvasActionAllowed({ kind: 'clue', clueId: scenario.confirmClue.id }, 0, state)).toBe(true);
      state.toggleClueHidden(scenario.confirmClue.id);
      controller.syncProgress(state, false);
      state.requestHint();
      controller.syncProgress(state, true);
      expect(controller.getStep()).toBe('complete');

      expect(controller.finish(mode === 'replay' ? 'restore-previous' : 'play-tutorial')).toEqual({
        restoreSnapshot: mode === 'replay' ? snapshot : null,
        nextStatus: 'completed',
      });
    }
  });

  it('returns null guided action when inactive and for off-step targets', () => {
    const controller = new OnboardingController();
    const scenario = controller.getScenario();
    const state = createTutorialGameState(scenario);
    const elimSlot = { kind: 'mini-icon' as const, row: scenario.elimTarget.row, col: scenario.elimTarget.col, item: scenario.elimTarget.item };
    expect(controller.isCanvasActionAllowed(elimSlot, 0, state)).toBe(true);
    expect(controller.getGuidedSlotAction(elimSlot, 0)).toBeNull();

    controller.start('first-run');
    expect(controller.getGuidedSlotAction(elimSlot, 0)).toBeNull(); // read-clues step
  });

  it('uses action-first copy and step-specific nudges for eliminate/confirm', () => {
    const controller = new OnboardingController();
    const scenario = controller.getScenario();
    const state = controller.start('first-run');
    controller.advanceFromReadClues();

    const desktop = controller.getStepView('desktop', false, null, 'confirm');
    expect(desktop.body).toContain('Click the red-highlighted');
    expect(desktop.body).toContain('In regular play');
    expect(desktop.primaryLabel).toBeNull();
    expect(controller.getStepView('mobile', false, null, 'confirm').body).toContain('Tap the red-highlighted');

    controller.recordOffTargetClick();
    const nudge = controller.getStepView('desktop', false, null, 'confirm').nudgeMessage!;
    expect(nudge).toContain('red-highlighted');
    expect(nudge).toContain(`Column ${scenario.elimTarget.col + 1}`);

    state.eliminateItem(scenario.elimTarget.row, scenario.elimTarget.col, scenario.elimTarget.item);
    controller.syncProgress(state, false);
    const confirmBody = controller.getStepView('desktop', false, null, 'eliminate').body;
    expect(confirmBody).toContain('green-highlighted');
    expect(confirmBody).toContain('In regular play, switch to Pick mode first.');

    state.confirmItem(scenario.confirmTarget.row, scenario.confirmTarget.col, scenario.confirmTarget.item);
    controller.syncProgress(state, false);
    expect(controller.getStep()).toBe('hide-clue');
    controller.recordOffTargetClick();
    expect(controller.getStepView('desktop', false, null, 'confirm').nudgeMessage).toBe(
      'Try the highlighted target, or click Exit to play freely.',
    );
  });
});

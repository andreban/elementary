// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { countBits, solveByLogic } from '../engine/solver.ts';
import {
  buildTutorialScenario,
  createTutorialGameState,
  getStepGuideHint,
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
    expect(getStepGuideHint('read-clues', scenario)?.clueId).toBe(scenario.elimClue.id);

    // Step 1: utility controls allowed; board/hint blocked
    expect(controller.isCanvasActionAllowed({ kind: 'button', id: 'mute' }, 0, 'confirm', state)).toBe(true);
    expect(controller.isCanvasActionAllowed({ kind: 'button', id: 'help' }, 0, 'confirm', state)).toBe(true);
    expect(controller.isCanvasActionAllowed({ kind: 'button', id: 'hint' }, 0, 'confirm', state)).toBe(false);
    expect(controller.isCanvasActionAllowed({ kind: 'button', id: 'size-6' }, 0, 'confirm', state)).toBe(false);
    expect(
      controller.isCanvasActionAllowed(
        { kind: 'mini-icon', row: scenario.elimTarget.row, col: scenario.elimTarget.col, item: scenario.elimTarget.item },
        2,
        'confirm',
        state,
      ),
    ).toBe(false);

    expect(controller.advanceFromReadClues()).toBe(true);
    expect(controller.getStep()).toBe('eliminate');
    expect(state.hintsUsed).toBe(0);

    // Step 2: left-click in confirm mode is blocked, right-click or Cross mode is allowed
    const elimSlot = {
      kind: 'mini-icon' as const,
      row: scenario.elimTarget.row,
      col: scenario.elimTarget.col,
      item: scenario.elimTarget.item,
    };
    expect(controller.isCanvasActionAllowed(elimSlot, 0, 'confirm', state)).toBe(false);
    expect(controller.isCanvasActionAllowed(elimSlot, 2, 'confirm', state)).toBe(true);
    expect(controller.isCanvasActionAllowed(elimSlot, 0, 'eliminate', state)).toBe(true);
    expect(
      controller.isCanvasActionAllowed(
        { kind: 'mini-icon', row: scenario.confirmTarget.row, col: scenario.confirmTarget.col, item: scenario.confirmTarget.item },
        2,
        'confirm',
        state,
      ),
    ).toBe(false);

    expect(state.eliminateItem(elimSlot.row, elimSlot.col, elimSlot.item)).toBe(true);
    expect(controller.syncProgress(state, false)).toBe(true);
    expect(controller.getStep()).toBe('confirm');

    // Step 3: confirm target only in Pick mode left-click
    const confirmSlot = {
      kind: 'mini-icon' as const,
      row: scenario.confirmTarget.row,
      col: scenario.confirmTarget.col,
      item: scenario.confirmTarget.item,
    };
    expect(controller.isCanvasActionAllowed(confirmSlot, 0, 'eliminate', state)).toBe(false);
    expect(controller.isCanvasActionAllowed(confirmSlot, 2, 'confirm', state)).toBe(false);
    expect(controller.isCanvasActionAllowed(confirmSlot, 0, 'confirm', state)).toBe(true);

    expect(state.confirmItem(confirmSlot.row, confirmSlot.col, confirmSlot.item)).toBe(true);
    expect(controller.syncProgress(state, false)).toBe(true);
    expect(controller.getStep()).toBe('hide-clue');

    // Step 4: hide confirmClue only
    expect(controller.isCanvasActionAllowed({ kind: 'clue', clueId: scenario.elimClue.id }, 0, 'confirm', state)).toBe(false);
    expect(controller.isCanvasActionAllowed({ kind: 'clue', clueId: scenario.confirmClue.id }, 0, 'confirm', state)).toBe(true);
    expect(state.toggleClueHidden(scenario.confirmClue.id)).toBe(true);
    expect(controller.syncProgress(state, false)).toBe(true);
    expect(controller.getStep()).toBe('hint-and-modes');

    // Step 5: hint button allowed -> real requestHint() advances to complete
    expect(controller.isCanvasActionAllowed({ kind: 'button', id: 'hint' }, 0, 'confirm', state)).toBe(true);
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
      controller.isCanvasActionAllowed({ kind: 'cell-zoom', row: otherRow, col: scenario.elimTarget.col }, 0, 'confirm', state),
    ).toBe(false);
    expect(
      controller.isCanvasActionAllowed(
        { kind: 'cell-zoom', row: scenario.elimTarget.row, col: scenario.elimTarget.col },
        0,
        'confirm',
        state,
      ),
    ).toBe(true);

    // Zoomed slot restore (eliminated: true) blocked; candidate zoom-slot allowed in Cross mode
    expect(
      controller.isCanvasActionAllowed(
        { kind: 'zoom-slot', row: scenario.elimTarget.row, col: scenario.elimTarget.col, item: scenario.elimTarget.item, eliminated: true },
        0,
        'eliminate',
        state,
      ),
    ).toBe(false);
    expect(
      controller.isCanvasActionAllowed(
        { kind: 'zoom-slot', row: scenario.elimTarget.row, col: scenario.elimTarget.col, item: scenario.elimTarget.item, eliminated: false },
        0,
        'eliminate',
        state,
      ),
    ).toBe(true);

    const zoomedView = controller.getStepView('mobile', true, { row: scenario.elimTarget.row, col: scenario.elimTarget.col }, 'eliminate');
    expect(zoomedView.body).toContain('Cross mode is active');

    controller.recordOffTargetClick();
    expect(controller.getStepView('mobile', true, null, 'confirm').nudgeMessage).toBe(
      'Try the highlighted target, or click Exit to play freely.',
    );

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
    expect(controller.exit()).toEqual({ restoreSnapshot: snapshot, nextStatus: null });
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
});

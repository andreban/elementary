// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

import { describeClue, findItemColumn, itemName } from '../engine/clues.ts';
import { GameState, type SerializedGameState } from '../engine/gameState.ts';
import { generatePuzzle } from '../engine/generator.ts';
import { cloneBoard, countBits, evaluateClueStep, findNextHint, singleBitValue } from '../engine/solver.ts';
import type { BoardMasks, ClickMode, Clue, GridSize, Puzzle } from '../engine/types.ts';
import type { ButtonId, ClueTab, HitTarget, LayoutMode } from '../render/layout.ts';
import type { OnboardingStatus } from '../storage/persistence.ts';

export const TUTORIAL_PUZZLE_SEED = 1;

export interface TutorialCellTarget {
  readonly row: number;
  readonly col: number;
  readonly item: number;
}

export interface TutorialScenario {
  readonly seed: number;
  readonly puzzle: Puzzle;
  readonly initialBoard: BoardMasks;
  readonly elimClue: Clue;
  readonly elimTarget: TutorialCellTarget;
  readonly confirmClue: Clue;
  readonly confirmAnchorCol: number;
  readonly confirmTarget: TutorialCellTarget;
}

export type OnboardingStepId = 'read-clues' | 'eliminate' | 'confirm' | 'hide-clue' | 'hint-and-modes' | 'complete';
export type OnboardingMode = 'first-run' | 'replay';

export interface ReplaySnapshot {
  readonly serializedState: SerializedGameState;
  readonly lastSize: GridSize;
  readonly activeTab: ClueTab;
}

export interface OnboardingStepView {
  readonly stepNumber: number;
  readonly totalSteps: number;
  readonly title: string;
  readonly body: string;
  readonly primaryLabel: string | null;
  readonly secondaryLabel: string | null;
  readonly showExit: boolean;
  readonly nudgeMessage: string | null;
}

const PREFERRED_ELIM_TYPES: readonly Clue['type'][] = [
  'immediately-left',
  'left-of',
  'between',
  'next-to',
  'not-next-to',
];

const ALWAYS_ALLOWED_BUTTONS = new Set<ButtonId>([
  'mute', 'help', 'mode', 'mode-confirm', 'mode-eliminate',
  'tab-horizontal', 'tab-vertical', 'tab-bin', 'zoom-close',
]);

export function buildTutorialScenario(): TutorialScenario {
  const puzzle = generatePuzzle(4, TUTORIAL_PUZZLE_SEED);
  const sameColClues = puzzle.clues.filter((c): c is Extract<Clue, { type: 'same-col' }> => c.type === 'same-col');
  const horizontalClues = puzzle.clues
    .filter((c) => c.orientation === 'horizontal')
    .sort((a, b) => PREFERRED_ELIM_TYPES.indexOf(a.type) - PREFERRED_ELIM_TYPES.indexOf(b.type));

  for (const confirmClue of sameColClues) {
    const anchorCol = findItemColumn(puzzle.solution, confirmClue.a);
    if (anchorCol < 0) continue;

    const probe = new GameState(puzzle);
    probe.confirmItem(confirmClue.a.row, anchorCol, confirmClue.a.item);
    const initialBoard = cloneBoard(probe.board);

    for (const elimClue of horizontalClues) {
      const step = evaluateClueStep(initialBoard, 4, elimClue);
      if (!step) continue;

      for (const el of step.eliminations) {
        if (countBits(initialBoard[el.row]![el.col]!) < 3) continue;
        if (el.row === confirmClue.b.row && el.col === anchorCol) continue;

        const sim = new GameState(puzzle, initialBoard);
        if (!sim.eliminateItem(el.row, el.col, el.item)) continue;

        const confirmMask = sim.board[confirmClue.b.row]![anchorCol]!;
        if (countBits(confirmMask) < 2 || (confirmMask & (1 << confirmClue.b.item)) === 0) continue;
        if (!sim.confirmItem(confirmClue.b.row, anchorCol, confirmClue.b.item)) continue;
        sim.toggleClueHidden(confirmClue.id);

        if (sim.won || sim.checkMistakes().length > 0) continue;
        if (findNextHint(sim.board, 4, puzzle.clues, sim.hiddenClueIds) === null) continue;

        return {
          seed: TUTORIAL_PUZZLE_SEED,
          puzzle,
          initialBoard,
          elimClue,
          elimTarget: { row: el.row, col: el.col, item: el.item },
          confirmClue,
          confirmAnchorCol: anchorCol,
          confirmTarget: { row: confirmClue.b.row, col: anchorCol, item: confirmClue.b.item },
        };
      }
    }
  }

  throw new Error(`Failed to construct tutorial scenario from seed ${TUTORIAL_PUZZLE_SEED}`);
}

export function createTutorialGameState(scenario: TutorialScenario): GameState {
  return new GameState(scenario.puzzle, scenario.initialBoard);
}

export function captureReplaySnapshot(
  state: GameState,
  lastSize: GridSize,
  activeTab: ClueTab,
): ReplaySnapshot | null {
  if (state.won) return null;
  return {
    serializedState: state.serialize(),
    lastSize,
    activeTab,
  };
}

export class OnboardingController {
  private active = false;
  private mode: OnboardingMode = 'first-run';
  private step: OnboardingStepId = 'read-clues';
  private readonly scenario: TutorialScenario;
  private nudgeMessage: string | null = null;
  private replaySnapshot: ReplaySnapshot | null = null;

  constructor(scenario: TutorialScenario = buildTutorialScenario()) {
    this.scenario = scenario;
  }

  isActive(): boolean { return this.active; }
  getMode(): OnboardingMode { return this.mode; }
  getStep(): OnboardingStepId { return this.step; }
  getScenario(): TutorialScenario { return this.scenario; }
  hasReplaySnapshot(): boolean { return this.replaySnapshot !== null; }
  getReplaySnapshot(): ReplaySnapshot | null { return this.replaySnapshot; }

  recordOffTargetClick(): void {
    this.nudgeMessage = 'Try the highlighted target, or click Exit to play freely.';
  }

  clearNudge(): void {
    this.nudgeMessage = null;
  }

  start(mode: OnboardingMode, replaySnapshot: ReplaySnapshot | null = null): GameState {
    this.active = true;
    this.mode = mode;
    this.step = 'read-clues';
    this.nudgeMessage = null;
    this.replaySnapshot = replaySnapshot;
    return createTutorialGameState(this.scenario);
  }

  advanceFromReadClues(): boolean {
    if (!this.active || this.step !== 'read-clues') return false;
    this.step = 'eliminate';
    this.nudgeMessage = null;
    return true;
  }

  /** Lets the tutorial target work with a plain click in any click mode. */
  getGuidedSlotAction(target: HitTarget, button: number): 'eliminate' | 'confirm' | null {
    if (!this.active) return null;
    if (target.kind !== 'mini-icon' && !(target.kind === 'zoom-slot' && !target.eliminated)) return null;
    const { elimTarget, confirmTarget } = this.scenario;
    const isSlot = (t: TutorialCellTarget) =>
      target.row === t.row && target.col === t.col && target.item === t.item;
    if (this.step === 'eliminate' && isSlot(elimTarget) && (button === 0 || button === 2)) return 'eliminate';
    if (this.step === 'confirm' && isSlot(confirmTarget) && button === 0) return 'confirm';
    return null;
  }

  isCanvasActionAllowed(target: HitTarget, button: number, state: GameState): boolean {
    if (!this.active) return true;
    if (target.kind === 'overlay-backdrop') return true;
    if (target.kind === 'button') {
      if (button !== 0) return false;
      return ALWAYS_ALLOWED_BUTTONS.has(target.id) || (this.step === 'hint-and-modes' && target.id === 'hint');
    }

    const { elimTarget, confirmTarget, confirmClue } = this.scenario;
    const isTargetCell = (t: TutorialCellTarget, row: number, col: number) => row === t.row && col === t.col;

    if (this.step === 'eliminate') {
      if (target.kind === 'cell-zoom') return button === 0 && isTargetCell(elimTarget, target.row, target.col);
      return this.getGuidedSlotAction(target, button) !== null;
    }

    if (this.step === 'confirm') {
      if (target.kind === 'cell-zoom') return button === 0 && isTargetCell(confirmTarget, target.row, target.col);
      return this.getGuidedSlotAction(target, button) !== null;
    }

    if (this.step === 'hide-clue') {
      return target.kind === 'clue' && target.clueId === confirmClue.id && !state.hiddenClueIds.has(confirmClue.id);
    }

    return false;
  }

  syncProgress(state: GameState, hintTriggered: boolean): boolean {
    if (!this.active) return false;
    const { elimTarget, confirmTarget, confirmClue } = this.scenario;

    let next: OnboardingStepId | null = null;
    if (this.step === 'eliminate' && (state.board[elimTarget.row]![elimTarget.col]! & (1 << elimTarget.item)) === 0) {
      next = 'confirm';
    } else if (this.step === 'confirm' && singleBitValue(state.board[confirmTarget.row]![confirmTarget.col]!) === confirmTarget.item) {
      next = 'hide-clue';
    } else if (this.step === 'hide-clue' && state.hiddenClueIds.has(confirmClue.id)) {
      next = 'hint-and-modes';
    } else if (this.step === 'hint-and-modes' && hintTriggered) {
      next = 'complete';
    }

    if (!next) return false;
    this.step = next;
    this.nudgeMessage = null;
    return true;
  }

  getStepView(
    layoutMode: LayoutMode,
    useCellZoom: boolean,
    zoomedCell: { row: number; col: number } | null,
    clickMode: ClickMode,
  ): OnboardingStepView {
    const { elimClue, elimTarget, confirmClue, confirmAnchorCol, confirmTarget } = this.scenario;
    const elimItem = itemName({ row: elimTarget.row, item: elimTarget.item });
    const elimCol = elimTarget.col + 1;
    const confirmAnchor = itemName(confirmClue.a);
    const confirmItem = itemName(confirmClue.b);
    const confirmCol = confirmAnchorCol + 1;
    const elimDesc = describeClue(elimClue);
    const confirmDesc = describeClue(confirmClue);
    const verb = layoutMode === 'desktop' ? 'Click' : 'Tap';
    const isZoomedOn = (t: TutorialCellTarget) => zoomedCell !== null && zoomedCell.row === t.row && zoomedCell.col === t.col;

    const targetNudge = (t: TutorialCellTarget, col: number, colour: string, item: string): string | null => {
      if (this.nudgeMessage === null) return null;
      if (useCellZoom && !isZoomedOn(t)) return `Tap the highlighted cell in Column ${col} first, or tap Exit to play freely.`;
      return `${verb} the ${colour}-highlighted ${item} icon in Column ${col}, or ${verb.toLowerCase()} Exit to play freely.`;
    };

    const buildView = (
      stepNumber: number,
      title: string,
      body: string,
      primaryLabel: string | null = null,
      secondaryLabel: string | null = null,
      showExit = true,
      nudgeMessage: string | null = this.nudgeMessage,
    ): OnboardingStepView => ({
      stepNumber,
      totalSteps: 5,
      title,
      body,
      primaryLabel,
      secondaryLabel,
      showExit,
      nudgeMessage,
    });

    switch (this.step) {
      case 'read-clues':
        return buildView(
          1,
          'Read the Clues',
          `Each row is a category where every icon appears once. Read the highlighted clue: "${elimDesc}".`,
          'Next',
        );
      case 'eliminate': {
        let body: string;
        if (useCellZoom && !isZoomedOn(elimTarget)) {
          body = `Since "${elimDesc}", ${elimItem} cannot be in Column ${elimCol}. Tap the highlighted cell in Column ${elimCol} to zoom in.`;
        } else if (layoutMode === 'desktop' && !useCellZoom) {
          body =
            clickMode === 'eliminate'
              ? `Since "${elimDesc}", ${elimItem} cannot be in Column ${elimCol}. Click the red-highlighted ${elimItem} icon to cross it out.`
              : `Since "${elimDesc}", ${elimItem} cannot be in Column ${elimCol}. Click the red-highlighted ${elimItem} icon to cross it out. In regular play, right-click or switch to Cross mode to eliminate.`;
        } else {
          body =
            clickMode === 'eliminate'
              ? `Cross mode is active. Tap the red-highlighted ${elimItem} icon in Column ${elimCol} to eliminate it.`
              : `Tap the red-highlighted ${elimItem} icon in Column ${elimCol} to eliminate it. In regular play, switch to Cross mode first.`;
        }
        return buildView(2, 'Eliminate a Candidate', body, null, null, true, targetNudge(elimTarget, elimCol, 'red', elimItem));
      }
      case 'confirm': {
        let body: string;
        if (useCellZoom && !isZoomedOn(confirmTarget)) {
          body = `${confirmAnchor} is confirmed in Column ${confirmCol}, and "${confirmDesc}". Tap the highlighted cell in Column ${confirmCol} to zoom in.`;
        } else if (clickMode !== 'confirm') {
          body = `${verb} the green-highlighted ${confirmItem} icon in Column ${confirmCol} to confirm it. In regular play, switch to Pick mode first.`;
        } else {
          body = `${confirmAnchor} is confirmed in Column ${confirmCol}, and "${confirmDesc}". ${verb} the green-highlighted ${confirmItem} icon in Column ${confirmCol} to confirm it.`;
        }
        return buildView(3, 'Confirm a Cell', body, null, null, true, targetNudge(confirmTarget, confirmCol, 'green', confirmItem));
      }
      case 'hide-clue':
        return buildView(
          4,
          'Hide a Finished Clue',
          `Both icons in "${confirmDesc}" are placed! ${verb} the highlighted clue to move it to the Holding Bin (click it in the Bin anytime to restore it).`,
        );
      case 'hint-and-modes':
        return buildView(
          5,
          'Try Hint & Pick/Cross Mode',
          'Use Hint (or press H) anytime for a logical next step, and toggle Pick / Cross mode next to it. Click Hint or press H now!',
        );
      case 'complete': {
        const hasSnapshot = this.mode === 'replay' && this.replaySnapshot !== null;
        const completeNudge =
          this.nudgeMessage !== null
            ? hasSnapshot
              ? 'Click Return to Previous Game or Play This 4x4 Board to continue.'
              : 'Click Start Playing to continue on this board.'
            : null;
        return buildView(
          5,
          'Tutorial Complete',
          hasSnapshot
            ? 'You finished the 5-step tour! Return to your previous game or keep playing this 4x4 board.'
            : "You're ready to solve the rest of this 4x4 case!",
          hasSnapshot ? 'Return to Previous Game' : 'Start Playing',
          hasSnapshot ? 'Play This 4x4 Board' : null,
          false,
          completeNudge,
        );
      }
    }
  }

  private resetSession(): void {
    this.active = false;
    this.replaySnapshot = null;
    this.nudgeMessage = null;
  }

  exit(): { readonly restoreSnapshot: ReplaySnapshot | null; readonly nextStatus: OnboardingStatus | null } {
    const restoreSnapshot = this.replaySnapshot;
    const nextStatus: OnboardingStatus | null = this.active && this.mode === 'first-run' ? 'skipped' : null;
    this.resetSession();
    return { restoreSnapshot, nextStatus };
  }

  finish(choice: 'play-tutorial' | 'restore-previous'): {
    readonly restoreSnapshot: ReplaySnapshot | null;
    readonly nextStatus: OnboardingStatus;
  } {
    const restoreSnapshot = choice === 'restore-previous' ? this.replaySnapshot : null;
    this.resetSession();
    return { restoreSnapshot, nextStatus: 'completed' };
  }

  dismissForExternalAction(): { readonly nextStatus: OnboardingStatus | null } {
    const nextStatus: OnboardingStatus | null = this.active && this.mode === 'first-run' ? 'skipped' : null;
    this.resetSession();
    return { nextStatus };
  }
}

// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

import type { GameState } from '../engine/gameState.ts';
import type { ClickMode } from '../engine/types.ts';
import type { ClueTab, GameLayout, Rect } from '../render/layout.ts';
import type { OnboardingStepId, TutorialCellTarget, TutorialScenario } from './tutorial.ts';

export type SpotlightTone = 'gold' | 'green' | 'red' | 'teal';

export interface SpotlightRect {
  readonly rect: Rect;
  readonly tone: SpotlightTone;
}

export interface OnboardingRenderOverlay {
  readonly cutouts: readonly Rect[];
  readonly highlights: readonly SpotlightRect[];
  readonly dimBackdrop: boolean;
}

function intersectRect(a: Rect, b: Rect): Rect | null {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  if (x2 <= x1 || y2 <= y1) return null;
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

function rectsOverlap(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

function pushNonOverlappingCutout(cutouts: Rect[], rect: Rect | null): void {
  if (!rect || rect.w <= 0 || rect.h <= 0) return;
  if (cutouts.some((existing) => rectsOverlap(existing, rect))) return;
  cutouts.push(rect);
}

function findVisibleClueRect(layout: GameLayout, clueId: number): Rect | null {
  const card = layout.clueCards.find((c) => c.clue.id === clueId);
  if (!card) return null;
  if (!layout.clueViewportRect) return card.rect;
  return intersectRect(card.rect, layout.clueViewportRect);
}

function verticalOverlap(rect: Rect, bandTop: number, bandBottom: number): number {
  const top = Math.max(rect.y, bandTop);
  const bottom = Math.min(rect.y + rect.h, bandBottom);
  return Math.max(0, bottom - top);
}

export function getRequiredClueTab(
  step: OnboardingStepId,
  scenario: TutorialScenario,
  state: GameState,
): ClueTab | null {
  if (step === 'read-clues' || step === 'eliminate') {
    return state.hiddenClueIds.has(scenario.elimClue.id)
      ? 'bin'
      : scenario.elimClue.orientation;
  }
  if (step === 'confirm' || step === 'hide-clue') {
    return state.hiddenClueIds.has(scenario.confirmClue.id)
      ? 'bin'
      : scenario.confirmClue.orientation;
  }
  return null;
}

export function computeClueScrollToReveal(
  cardRect: Rect,
  viewportRect: Rect,
  currentScrollY: number,
  maxScrollY: number,
): number {
  const clampedMax = Math.max(0, maxScrollY);
  let nextScrollY = currentScrollY;

  const cardBottom = cardRect.y + cardRect.h;
  const vpBottom = viewportRect.y + viewportRect.h;

  if (cardRect.y < viewportRect.y) {
    nextScrollY = currentScrollY - (viewportRect.y - cardRect.y);
  } else if (cardBottom > vpBottom) {
    if (cardRect.h > viewportRect.h) {
      nextScrollY = currentScrollY + (cardRect.y - viewportRect.y);
    } else {
      nextScrollY = currentScrollY + (cardBottom - vpBottom);
    }
  }

  return Math.max(0, Math.min(clampedMax, nextScrollY));
}

function resolveCellStepOverlay(
  clueId: number,
  target: TutorialCellTarget,
  requiredMode: ClickMode,
  actionTone: SpotlightTone,
  layout: GameLayout,
  state: GameState,
  clickMode: ClickMode,
): OnboardingRenderOverlay {
  const cutouts: Rect[] = [];
  const highlights: SpotlightRect[] = [];

  if (layout.useCellZoom && layout.zoomPopover !== null) {
    const zp = layout.zoomPopover;
    pushNonOverlappingCutout(cutouts, zp.rect);

    if (zp.row === target.row && zp.col === target.col) {
      const slot = zp.slots.find((s) => s.item === target.item && !s.eliminated);
      if (slot) {
        highlights.push({ rect: slot.rect, tone: actionTone });
      }
      if (clickMode !== requiredMode) {
        const modeBtnId = requiredMode === 'eliminate' ? 'mode-eliminate' : 'mode-confirm';
        const modeBtn = layout.buttons.find((b) => b.id === modeBtnId);
        if (modeBtn) {
          highlights.push({ rect: modeBtn.rect, tone: actionTone });
        }
      }
    } else {
      const closeBtn = layout.buttons.find((b) => b.id === 'zoom-close');
      if (closeBtn) {
        highlights.push({ rect: closeBtn.rect, tone: 'gold' });
      }
    }

    return { cutouts, highlights, dimBackdrop: true };
  }

  const clueRect = findVisibleClueRect(layout, clueId);
  if (clueRect) {
    pushNonOverlappingCutout(cutouts, clueRect);
    highlights.push({ rect: clueRect, tone: 'gold' });
  }

  const cell = layout.cells.find((c) => c.row === target.row && c.col === target.col);
  if (cell) {
    pushNonOverlappingCutout(cutouts, cell.rect);
    highlights.push({ rect: cell.rect, tone: 'gold' });

    if (!layout.useCellZoom) {
      const mask = state.board[target.row]?.[target.col] ?? 0;
      const miniSlot = cell.miniSlots.find((s) => s.item === target.item);
      if (miniSlot && (mask & (1 << target.item)) !== 0) {
        highlights.push({ rect: miniSlot.rect, tone: actionTone });
      }
    }
  }

  const needsModeSwitch =
    !layout.useCellZoom &&
    ((requiredMode === 'confirm' && clickMode !== 'confirm') ||
      (requiredMode === 'eliminate' && layout.mode !== 'desktop' && clickMode !== 'eliminate'));

  if (needsModeSwitch) {
    const modeBtn = layout.buttons.find((b) => b.id === 'mode');
    if (modeBtn) {
      pushNonOverlappingCutout(cutouts, modeBtn.rect);
      highlights.push({ rect: modeBtn.rect, tone: actionTone });
    }
  }

  return { cutouts, highlights, dimBackdrop: true };
}

export function resolveOnboardingOverlay(
  step: OnboardingStepId,
  scenario: TutorialScenario,
  layout: GameLayout,
  state: GameState,
  clickMode: ClickMode,
): OnboardingRenderOverlay | null {
  if (state.won || step === 'complete') return null;

  if (step === 'read-clues') {
    const cutouts: Rect[] = [];
    const highlights: SpotlightRect[] = [];
    const elimRect = findVisibleClueRect(layout, scenario.elimClue.id);
    if (elimRect) {
      pushNonOverlappingCutout(cutouts, elimRect);
      highlights.push({ rect: elimRect, tone: 'gold' });
    }
    return { cutouts, highlights, dimBackdrop: true };
  }

  if (step === 'eliminate') {
    return resolveCellStepOverlay(
      scenario.elimClue.id,
      scenario.elimTarget,
      'eliminate',
      'red',
      layout,
      state,
      clickMode,
    );
  }

  if (step === 'confirm') {
    return resolveCellStepOverlay(
      scenario.confirmClue.id,
      scenario.confirmTarget,
      'confirm',
      'green',
      layout,
      state,
      clickMode,
    );
  }

  if (step === 'hide-clue') {
    const cutouts: Rect[] = [];
    const highlights: SpotlightRect[] = [];
    const confirmRect = findVisibleClueRect(layout, scenario.confirmClue.id);
    if (confirmRect) {
      pushNonOverlappingCutout(cutouts, confirmRect);
      highlights.push({ rect: confirmRect, tone: 'gold' });
    }
    return { cutouts, highlights, dimBackdrop: true };
  }

  const cutouts: Rect[] = [];
  const highlights: SpotlightRect[] = [];
  const hintBtn = layout.buttons.find((b) => b.id === 'hint');
  if (hintBtn) {
    pushNonOverlappingCutout(cutouts, hintBtn.rect);
    highlights.push({ rect: hintBtn.rect, tone: 'gold' });
  }
  const modeBtn = layout.buttons.find((b) => b.id === 'mode');
  if (modeBtn) {
    pushNonOverlappingCutout(cutouts, modeBtn.rect);
    highlights.push({ rect: modeBtn.rect, tone: 'teal' });
  }
  return { cutouts, highlights, dimBackdrop: true };
}

export function chooseCoachmarkDock(
  layout: GameLayout,
  overlay: OnboardingRenderOverlay | null,
): 'top' | 'bottom' {
  if (!overlay || overlay.cutouts.length === 0) return 'bottom';

  const bandH = Math.min(152, Math.max(96, Math.floor(layout.height * 0.25)));
  const topBandStart = 0;
  const topBandEnd = bandH;
  const bottomBandStart = Math.max(0, layout.height - bandH);
  const bottomBandEnd = layout.height;

  let topOverlap = 0;
  let bottomOverlap = 0;
  for (const cutout of overlay.cutouts) {
    topOverlap += verticalOverlap(cutout, topBandStart, topBandEnd);
    bottomOverlap += verticalOverlap(cutout, bottomBandStart, bottomBandEnd);
  }

  return bottomOverlap <= topOverlap ? 'bottom' : 'top';
}

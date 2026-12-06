// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { computeLayout, DEFAULT_LAYOUT_UI, type Rect } from '../render/layout.ts';
import { renderGame } from '../render/renderer.ts';
import { THEME } from '../render/theme.ts';
import {
  chooseCoachmarkDock,
  computeClueScrollToReveal,
  getRequiredClueTab,
  resolveOnboardingOverlay,
} from './spotlight.ts';
import {
  buildTutorialScenario,
  createTutorialGameState,
  type OnboardingStepId,
} from './tutorial.ts';

function rectsOverlap(a: Rect, b: Rect, pad = 0): boolean {
  return (
    a.x - pad < b.x + b.w + pad &&
    a.x + a.w + pad > b.x - pad &&
    a.y - pad < b.y + b.h + pad &&
    a.y + a.h + pad > b.y - pad
  );
}

function expectNonOverlappingCutouts(cutouts: readonly Rect[]): void {
  for (let i = 0; i < cutouts.length; i++) {
    for (let j = i + 1; j < cutouts.length; j++) {
      expect(rectsOverlap(cutouts[i]!, cutouts[j]!, 3)).toBe(false);
    }
  }
}

describe('onboarding spotlight & responsive geometry', () => {
  it('resolves non-overlapping cutouts across desktop, tablet, standard mobile, and compact mobile', () => {
    const scenario = buildTutorialScenario();
    const steps: readonly OnboardingStepId[] = [
      'read-clues',
      'eliminate',
      'confirm',
      'hide-clue',
      'hint-and-modes',
    ];
    const viewports = [
      { name: 'desktop', w: 1280, h: 800, expectedZoom: false },
      { name: 'tablet', w: 900, h: 700, expectedZoom: false },
      { name: 'standard-mobile', w: 390, h: 844, expectedZoom: false },
      { name: 'compact-mobile', w: 320, h: 568, expectedZoom: true },
    ] as const;

    for (const vp of viewports) {
      const state = createTutorialGameState(scenario);
      for (const step of steps) {
        const requiredTab = getRequiredClueTab(step, scenario, state);
        const layout = computeLayout(vp.w, vp.h, state, 'confirm', false, {
          ...DEFAULT_LAYOUT_UI,
          activeTab: requiredTab ?? 'horizontal',
        });
        expect(layout.useCellZoom).toBe(vp.expectedZoom);

        const overlay = resolveOnboardingOverlay(step, scenario, layout, state, 'confirm');
        expect(overlay).not.toBeNull();
        expect(overlay!.dimBackdrop).toBe(true);
        expect(overlay!.cutouts.length).toBeGreaterThan(0);
        expect(overlay!.highlights.length).toBeGreaterThan(0);
        expectNonOverlappingCutouts(overlay!.cutouts);
      }

      expect(resolveOnboardingOverlay('complete', scenario, computeLayout(vp.w, vp.h, state, 'confirm', false), state, 'confirm')).toBeNull();
    }
  });

  it('transitions from cell spotlight to zoomPopover slot and mode button on compact mobile (320x568)', () => {
    const scenario = buildTutorialScenario();
    const state = createTutorialGameState(scenario);

    // Eliminate step before opening zoomPopover
    const preZoomElimLayout = computeLayout(320, 568, state, 'confirm', false, {
      ...DEFAULT_LAYOUT_UI,
      activeTab: 'horizontal',
    });
    expect(preZoomElimLayout.useCellZoom).toBe(true);
    const preZoomElim = resolveOnboardingOverlay('eliminate', scenario, preZoomElimLayout, state, 'confirm');
    expect(preZoomElim).not.toBeNull();
    const elimCellRect = preZoomElimLayout.cells.find(
      (c) => c.row === scenario.elimTarget.row && c.col === scenario.elimTarget.col,
    )!.rect;
    expect(preZoomElim!.cutouts).toContainEqual(elimCellRect);

    // Eliminate step with zoomPopover open on target cell and clickMode === 'confirm'
    const zoomedElimLayout = computeLayout(320, 568, state, 'confirm', false, {
      ...DEFAULT_LAYOUT_UI,
      activeTab: 'horizontal',
      zoomedCell: { row: scenario.elimTarget.row, col: scenario.elimTarget.col },
    });
    const zoomedElim = resolveOnboardingOverlay('eliminate', scenario, zoomedElimLayout, state, 'confirm');
    expect(zoomedElim).not.toBeNull();
    expect(zoomedElim!.cutouts).toEqual([zoomedElimLayout.zoomPopover!.rect]);

    const targetElimSlot = zoomedElimLayout.zoomPopover!.slots.find(
      (s) => s.item === scenario.elimTarget.item,
    )!;
    const modeElimBtn = zoomedElimLayout.buttons.find((b) => b.id === 'mode-eliminate')!;
    expect(zoomedElim!.highlights).toContainEqual({ rect: targetElimSlot.rect, tone: 'red' });
    expect(zoomedElim!.highlights).toContainEqual({ rect: modeElimBtn.rect, tone: 'red' });

    // Once clickMode === 'eliminate', mode-eliminate highlight disappears
    const zoomedElimReady = resolveOnboardingOverlay('eliminate', scenario, zoomedElimLayout, state, 'eliminate');
    expect(zoomedElimReady!.highlights).toEqual([{ rect: targetElimSlot.rect, tone: 'red' }]);

    // Confirm step with zoomPopover open and clickMode === 'eliminate'
    const zoomedConfirmLayout = computeLayout(320, 568, state, 'eliminate', false, {
      ...DEFAULT_LAYOUT_UI,
      activeTab: 'vertical',
      zoomedCell: { row: scenario.confirmTarget.row, col: scenario.confirmTarget.col },
    });
    const zoomedConfirm = resolveOnboardingOverlay('confirm', scenario, zoomedConfirmLayout, state, 'eliminate');
    expect(zoomedConfirm!.cutouts).toEqual([zoomedConfirmLayout.zoomPopover!.rect]);
    const targetConfirmSlot = zoomedConfirmLayout.zoomPopover!.slots.find(
      (s) => s.item === scenario.confirmTarget.item,
    )!;
    const modeConfirmBtn = zoomedConfirmLayout.buttons.find((b) => b.id === 'mode-confirm')!;
    expect(zoomedConfirm!.highlights).toContainEqual({ rect: targetConfirmSlot.rect, tone: 'green' });
    expect(zoomedConfirm!.highlights).toContainEqual({ rect: modeConfirmBtn.rect, tone: 'green' });
  });

  it('highlights direct mini-slots and mode button on standard mobile (390x844) when useCellZoom is false', () => {
    const scenario = buildTutorialScenario();
    const state = createTutorialGameState(scenario);
    const layout = computeLayout(390, 844, state, 'confirm', false, {
      ...DEFAULT_LAYOUT_UI,
      activeTab: 'horizontal',
    });
    expect(layout.useCellZoom).toBe(false);

    const overlay = resolveOnboardingOverlay('eliminate', scenario, layout, state, 'confirm');
    expect(overlay).not.toBeNull();
    const targetCell = layout.cells.find(
      (c) => c.row === scenario.elimTarget.row && c.col === scenario.elimTarget.col,
    )!;
    const targetMiniSlot = targetCell.miniSlots.find((s) => s.item === scenario.elimTarget.item)!;
    const modeBtn = layout.buttons.find((b) => b.id === 'mode')!;

    expect(overlay!.highlights).toContainEqual({ rect: targetMiniSlot.rect, tone: 'red' });
    expect(overlay!.highlights).toContainEqual({ rect: modeBtn.rect, tone: 'red' });
    expectNonOverlappingCutouts(overlay!.cutouts);
  });

  it('resolves required clue tabs including bin fallback and clamps clue scroll to reveal cards', () => {
    const scenario = buildTutorialScenario();
    const state = createTutorialGameState(scenario);

    expect(getRequiredClueTab('read-clues', scenario, state)).toBe('horizontal');
    expect(getRequiredClueTab('eliminate', scenario, state)).toBe('horizontal');
    expect(getRequiredClueTab('confirm', scenario, state)).toBe('vertical');
    expect(getRequiredClueTab('hide-clue', scenario, state)).toBe('vertical');
    expect(getRequiredClueTab('hint-and-modes', scenario, state)).toBeNull();
    expect(getRequiredClueTab('complete', scenario, state)).toBeNull();

    state.toggleClueHidden(scenario.confirmClue.id);
    expect(getRequiredClueTab('hide-clue', scenario, state)).toBe('bin');

    const vp: Rect = { x: 6, y: 400, w: 300, h: 100 };
    expect(computeClueScrollToReveal({ x: 6, y: 410, w: 140, h: 44 }, vp, 20, 80)).toBe(20);
    expect(computeClueScrollToReveal({ x: 6, y: 470, w: 140, h: 44 }, vp, 0, 80)).toBe(14);
    expect(computeClueScrollToReveal({ x: 6, y: 380, w: 140, h: 44 }, vp, 50, 80)).toBe(30);
    expect(computeClueScrollToReveal({ x: 6, y: 550, w: 140, h: 44 }, vp, 0, 60)).toBe(60);
    expect(computeClueScrollToReveal({ x: 6, y: 340, w: 140, h: 44 }, vp, 10, 60)).toBe(0);

    // End-to-end check with scrollable mobile layout
    const scrollState = createTutorialGameState(scenario);
    const mobileLayout = computeLayout(320, 568, scrollState, 'confirm', false, {
      ...DEFAULT_LAYOUT_UI,
      activeTab: 'horizontal',
      clueScrollY: 0,
    });
    if (mobileLayout.clueMaxScrollY > 0 && mobileLayout.clueViewportRect) {
      const lastCard = mobileLayout.clueCards[mobileLayout.clueCards.length - 1]!;
      const revealedY = computeClueScrollToReveal(
        lastCard.rect,
        mobileLayout.clueViewportRect,
        mobileLayout.clueScrollY,
        mobileLayout.clueMaxScrollY,
      );
      const revealedLayout = computeLayout(320, 568, scrollState, 'confirm', false, {
        ...DEFAULT_LAYOUT_UI,
        activeTab: 'horizontal',
        clueScrollY: revealedY,
      });
      const revealedCard = revealedLayout.clueCards.find((c) => c.clue.id === lastCard.clue.id)!;
      expect(revealedCard.rect.y).toBeGreaterThanOrEqual(revealedLayout.clueViewportRect!.y);
      expect(revealedCard.rect.y + revealedCard.rect.h).toBeLessThanOrEqual(
        revealedLayout.clueViewportRect!.y + revealedLayout.clueViewportRect!.h,
      );
    }
  });

  it('auto-docks coachmark to top or bottom to avoid spotlighted cutouts and defaults to bottom on ties', () => {
    const scenario = buildTutorialScenario();
    const state = createTutorialGameState(scenario);

    // Desktop & Tablet: hint button is in top toolbar -> dock bottom; hide-clue is in bottom vertical panel -> dock top
    for (const [w, h] of [
      [1280, 800],
      [900, 700],
    ] as const) {
      const layout = computeLayout(w, h, state, 'confirm', false);
      const hintOverlay = resolveOnboardingOverlay('hint-and-modes', scenario, layout, state, 'confirm');
      expect(chooseCoachmarkDock(layout, hintOverlay)).toBe('bottom');

      const hideOverlay = resolveOnboardingOverlay('hide-clue', scenario, layout, state, 'confirm');
      expect(chooseCoachmarkDock(layout, hideOverlay)).toBe('top');
    }

    // Mobile (390x844 and 320x568): hint button is in bottomBarRect -> dock top
    for (const [w, h] of [
      [390, 844],
      [320, 568],
    ] as const) {
      const layout = computeLayout(w, h, state, 'confirm', false);
      const hintOverlay = resolveOnboardingOverlay('hint-and-modes', scenario, layout, state, 'confirm');
      expect(chooseCoachmarkDock(layout, hintOverlay)).toBe('top');
    }

    // Null / empty cutouts default to bottom
    const desktopLayout = computeLayout(1280, 800, state, 'confirm', false);
    expect(chooseCoachmarkDock(desktopLayout, null)).toBe('bottom');
    expect(
      chooseCoachmarkDock(desktopLayout, {
        cutouts: [{ x: 400, y: 350, w: 100, h: 60 }],
        highlights: [],
        dimBackdrop: true,
      }),
    ).toBe('bottom');
  });

  it('returns null instead of dimming with empty cutouts when clue target is not visible', () => {
    const scenario = buildTutorialScenario();
    const state = createTutorialGameState(scenario);

    const wrongTabLayout = computeLayout(390, 844, state, 'confirm', false, {
      ...DEFAULT_LAYOUT_UI,
      activeTab: 'vertical',
    });
    expect(resolveOnboardingOverlay('read-clues', scenario, wrongTabLayout, state, 'confirm')).toBeNull();

    const wrongHideTabLayout = computeLayout(390, 844, state, 'confirm', false, {
      ...DEFAULT_LAYOUT_UI,
      activeTab: 'horizontal',
    });
    expect(resolveOnboardingOverlay('hide-clue', scenario, wrongHideTabLayout, state, 'confirm')).toBeNull();
  });

  it('renders evenodd scrim and 3px spotlight highlight borders via renderGame when active', () => {
    const scenario = buildTutorialScenario();
    const state = createTutorialGameState(scenario);
    const layout = computeLayout(1280, 800, state, 'confirm', false);
    const overlay = resolveOnboardingOverlay('eliminate', scenario, layout, state, 'confirm')!;
    expect(overlay).not.toBeNull();

    const makeSpyCtx = () => {
      const fillCalls: Array<{ args: unknown[]; fillStyle: unknown }> = [];
      const strokeCalls: Array<{ lineWidth: unknown; strokeStyle: unknown }> = [];
      const rectCalls: Array<[number, number, number, number]> = [];
      const backing: Record<string, unknown> = {
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        font: '',
        textAlign: 'left',
        textBaseline: 'top',
        globalAlpha: 1,
      };
      const ctx = new Proxy(backing, {
        get(obj, prop: string) {
          if (prop === 'fill') {
            return (...args: unknown[]) => {
              fillCalls.push({ args, fillStyle: obj['fillStyle'] });
            };
          }
          if (prop === 'stroke') {
            return () => {
              strokeCalls.push({ lineWidth: obj['lineWidth'], strokeStyle: obj['strokeStyle'] });
            };
          }
          if (prop === 'rect') {
            return (x: number, y: number, w: number, h: number) => {
              rectCalls.push([x, y, w, h]);
            };
          }
          if (prop in obj) return obj[prop];
          return () => undefined;
        },
      });
      return { ctx: ctx as unknown as CanvasRenderingContext2D, fillCalls, strokeCalls, rectCalls };
    };

    const withOverlay = makeSpyCtx();
    renderGame(withOverlay.ctx, layout, state, { kind: 'none' }, 'confirm', {}, overlay);
    expect(withOverlay.fillCalls).toContainEqual({
      args: ['evenodd'],
      fillStyle: 'rgba(12, 16, 24, 0.48)',
    });
    expect(withOverlay.rectCalls).toContainEqual([0, 0, layout.width, layout.height]);
    const tailStrokes = withOverlay.strokeCalls.slice(-overlay.highlights.length);
    expect(tailStrokes).toEqual([
      { lineWidth: 3, strokeStyle: THEME.cellHintGlow },
      { lineWidth: 3, strokeStyle: THEME.cellHintGlow },
      { lineWidth: 3, strokeStyle: THEME.accentRed },
    ]);

    const withoutOverlay = makeSpyCtx();
    renderGame(withoutOverlay.ctx, layout, state, { kind: 'none' }, 'confirm', {}, null);
    expect(withoutOverlay.fillCalls.filter((c) => c.args[0] === 'evenodd')).toHaveLength(0);
  });
});

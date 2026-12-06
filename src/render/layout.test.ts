// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { GameState } from '../engine/gameState.ts';
import {
  computeLayout,
  DEFAULT_LAYOUT_UI,
  detectLayoutMode,
  hitTest,
  type Rect,
} from './layout.ts';

function fitsInside(inner: Rect, outer: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w + 1 &&
    inner.y + inner.h <= outer.y + outer.h + 1
  );
}

describe('responsive layout', () => {
  it('selects desktop, tablet, and mobile modes by viewport size and orientation', () => {
    expect(detectLayoutMode(1440, 900)).toBe('desktop');
    expect(detectLayoutMode(1050, 768)).toBe('desktop');
    expect(detectLayoutMode(1024, 768)).toBe('tablet');
    expect(detectLayoutMode(800, 600)).toBe('tablet');
    expect(detectLayoutMode(768, 1024)).toBe('mobile');
    expect(detectLayoutMode(390, 844)).toBe('mobile');
    expect(detectLayoutMode(667, 375)).toBe('mobile');
  });

  it('preserves the classic desktop 2-column layout without toolbar collisions', () => {
    const state = GameState.fromSeed(5, 42);
    const layout = computeLayout(1280, 800, state, 'confirm', false);

    expect(layout.mode).toBe('desktop');
    expect(layout.useCellZoom).toBe(false);
    expect(layout.verticalPanelRect).not.toBeNull();
    expect(layout.horizontalPanelRect).not.toBeNull();
    expect(layout.binPanelRect).not.toBeNull();
    expect(layout.cluePanelRect).toBeNull();
    expect(layout.bottomBarRect).toBeNull();

    // Every toolbar button stays to the left of the timer and inside the toolbar
    for (const btn of layout.buttons) {
      expect(fitsInside(btn.rect, layout.toolbarRect)).toBe(true);
      expect(btn.rect.x + btn.rect.w).toBeLessThan(layout.timerRect.x);
    }
  });

  it('uses a 2-row toolbar on tablet viewports so buttons never overflow', () => {
    const state = GameState.fromSeed(5, 42);
    const layout = computeLayout(800, 600, state, 'confirm', false);
    const viewport: Rect = { x: 0, y: 0, w: 800, h: 600 };

    expect(layout.mode).toBe('tablet');
    expect(layout.verticalPanelRect).not.toBeNull();
    expect(layout.horizontalPanelRect).not.toBeNull();
    expect(layout.binPanelRect).not.toBeNull();

    for (const btn of layout.buttons) {
      expect(fitsInside(btn.rect, layout.toolbarRect)).toBe(true);
    }
    expect(fitsInside(layout.boardPanelRect, viewport)).toBe(true);
    expect(fitsInside(layout.horizontalPanelRect!, viewport)).toBe(true);
    expect(fitsInside(layout.binPanelRect!, viewport)).toBe(true);
  });

  it('stacks board, tabbed clues, and bottom bar cleanly on mobile phones', () => {
    for (const [w, h] of [
      [390, 844],
      [320, 568],
    ] as const) {
      const state = GameState.fromSeed(6, 42);
      const layout = computeLayout(w, h, state, 'confirm', false);
      const viewport: Rect = { x: 0, y: 0, w, h };

      expect(layout.mode).toBe('mobile');
      expect(layout.cluePanelRect).not.toBeNull();
      expect(layout.clueViewportRect).not.toBeNull();
      expect(layout.bottomBarRect).not.toBeNull();
      expect(fitsInside(layout.boardPanelRect, viewport)).toBe(true);
      expect(fitsInside(layout.cluePanelRect!, viewport)).toBe(true);
      expect(fitsInside(layout.bottomBarRect!, viewport)).toBe(true);

      for (const btn of layout.buttons) {
        expect(fitsInside(btn.rect, viewport)).toBe(true);
      }

      // Size selectors, seed, and new are directly visible in the mobile toolbar
      const ids = new Set(layout.buttons.map((b) => b.id));
      expect(ids.has('size-4')).toBe(true);
      expect(ids.has('size-5')).toBe(true);
      expect(ids.has('size-6')).toBe(true);
      expect(ids.has('seed')).toBe(true);
      expect(ids.has('new')).toBe(true);
    }
  });

  it('enables cell zoom popover for 6x6 on phones and supports hit-testing', () => {
    const state = GameState.fromSeed(6, 42);
    const baseLayout = computeLayout(390, 844, state, 'confirm', false);
    expect(baseLayout.useCellZoom).toBe(true);

    // Tapping a board cell returns cell-zoom
    const cell0 = baseLayout.cells[0]!;
    const hit = hitTest(
      baseLayout,
      state,
      cell0.rect.x + cell0.rect.w / 2,
      cell0.rect.y + cell0.rect.h / 2,
    );
    expect(hit).toEqual({ kind: 'cell-zoom', row: 0, col: 0 });

    // Opening the zoom popover exposes large candidate slots and backdrop dismissal
    const zoomLayout = computeLayout(390, 844, state, 'confirm', false, {
      ...DEFAULT_LAYOUT_UI,
      zoomedCell: { row: 0, col: 0 },
    });
    expect(zoomLayout.zoomPopover).not.toBeNull();
    expect(zoomLayout.zoomPopover!.slots).toHaveLength(6);
    for (const slot of zoomLayout.zoomPopover!.slots) {
      expect(slot.rect.w).toBeGreaterThanOrEqual(48);
      expect(slot.rect.h).toBeGreaterThanOrEqual(48);
    }

    const slot0 = zoomLayout.zoomPopover!.slots[0]!;
    expect(
      hitTest(
        zoomLayout,
        state,
        slot0.rect.x + slot0.rect.w / 2,
        slot0.rect.y + slot0.rect.h / 2,
      ),
    ).toEqual({ kind: 'zoom-slot', row: 0, col: 0, item: 0, eliminated: false });

    const confirmBtn = zoomLayout.buttons.find((b) => b.id === 'mode-confirm');
    const eliminateBtn = zoomLayout.buttons.find((b) => b.id === 'mode-eliminate');
    expect(confirmBtn).toBeDefined();
    expect(eliminateBtn).toBeDefined();
    expect(
      hitTest(
        zoomLayout,
        state,
        eliminateBtn!.rect.x + eliminateBtn!.rect.w / 2,
        eliminateBtn!.rect.y + eliminateBtn!.rect.h / 2,
      ),
    ).toEqual({ kind: 'button', id: 'mode-eliminate' });

    expect(hitTest(zoomLayout, state, 2, 2)).toEqual({ kind: 'overlay-backdrop' });
  });

  it('clamps clue scroll and blocks clicks on clues scrolled outside the viewport', () => {
    const state = GameState.fromSeed(6, 42);
    const layout = computeLayout(390, 620, state, 'confirm', false, {
      ...DEFAULT_LAYOUT_UI,
      activeTab: 'horizontal',
      clueScrollY: 99999,
    });

    expect(layout.clueScrollY).toBe(layout.clueMaxScrollY);
    if (layout.clueMaxScrollY > 0 && layout.clueViewportRect) {
      // First card should be scrolled above clueViewportRect and not hittable through the viewport guard
      const firstCard = layout.clueCards[0]!;
      expect(firstCard.rect.y).toBeLessThan(layout.clueViewportRect.y);
      const hit = hitTest(
        layout,
        state,
        firstCard.rect.x + 10,
        layout.clueViewportRect.y - 4,
      );
      expect(hit.kind).not.toBe('clue');
    }
  });

  it('reserves bottomInset across mobile, tablet, and desktop so onboarding card never covers controls', () => {
    const state = GameState.fromSeed(4, 1);
    const inset = 150;

    // Mobile (390x844, 320x568 with standard & tall wrapped card insets)
    for (const [w, h, mobileInset] of [
      [390, 844, 150],
      [320, 568, 150],
      [320, 568, 190],
    ] as const) {
      const layout = computeLayout(w, h, state, 'confirm', false, {
        ...DEFAULT_LAYOUT_UI,
        bottomInset: mobileInset,
      });
      const safeRect: Rect = { x: 0, y: 0, w, h: h - mobileInset };
      expect(fitsInside(layout.boardPanelRect, safeRect)).toBe(true);
      expect(fitsInside(layout.cluePanelRect!, safeRect)).toBe(true);
      expect(fitsInside(layout.bottomBarRect!, safeRect)).toBe(true);
      expect(layout.cluePanelRect!.y + layout.cluePanelRect!.h).toBeLessThanOrEqual(
        layout.bottomBarRect!.y,
      );
      const hintBtn = layout.buttons.find((b) => b.id === 'hint')!;
      const modeBtn = layout.buttons.find((b) => b.id === 'mode')!;
      expect(fitsInside(hintBtn.rect, safeRect)).toBe(true);
      expect(fitsInside(modeBtn.rect, safeRect)).toBe(true);
    }

    // Zoom popover stays above bottomInset on compact phones (320x568 + inset 190)
    const compactZoom = computeLayout(320, 568, state, 'confirm', false, {
      ...DEFAULT_LAYOUT_UI,
      zoomedCell: { row: 0, col: 0 },
      bottomInset: 190,
    });
    expect(compactZoom.zoomPopover).not.toBeNull();
    expect(fitsInside(compactZoom.zoomPopover!.rect, { x: 0, y: 0, w: 320, h: 568 - 190 })).toBe(
      true,
    );

    // Tablet (800x600 and short landscape 720x500)
    for (const [w, h] of [
      [800, 600],
      [720, 500],
    ] as const) {
      const tablet = computeLayout(w, h, state, 'confirm', false, {
        ...DEFAULT_LAYOUT_UI,
        bottomInset: inset,
      });
      const tabletSafe: Rect = { x: 0, y: 0, w, h: h - inset };
      expect(fitsInside(tablet.verticalPanelRect!, tabletSafe)).toBe(true);
      expect(fitsInside(tablet.binPanelRect!, tabletSafe)).toBe(true);
    }

    // Desktop (1280x800 and short landscape 1050x540)
    for (const [w, h] of [
      [1280, 800],
      [1050, 540],
    ] as const) {
      const desktop = computeLayout(w, h, state, 'confirm', false, {
        ...DEFAULT_LAYOUT_UI,
        bottomInset: inset,
      });
      const desktopSafe: Rect = { x: 0, y: 0, w, h: h - inset };
      expect(fitsInside(desktop.verticalPanelRect!, desktopSafe)).toBe(true);
      expect(fitsInside(desktop.binPanelRect!, desktopSafe)).toBe(true);
    }
  });
});

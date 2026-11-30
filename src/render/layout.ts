// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

import type { GameState } from '../engine/gameState.ts';
import type { Clue, GridSize } from '../engine/types.ts';

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export type ButtonId =
  | 'size-4'
  | 'size-5'
  | 'size-6'
  | 'seed'
  | 'new'
  | 'mode'
  | 'undo'
  | 'redo'
  | 'hint'
  | 'check'
  | 'mute'
  | 'help'
  | 'win-next'
  | 'win-restart';

export interface ButtonLayout {
  readonly id: ButtonId;
  readonly label: string;
  readonly rect: Rect;
  readonly active?: boolean;
  readonly disabled?: boolean;
  readonly accent?: 'gold' | 'teal' | 'red';
}

export interface MiniIconSlot {
  readonly row: number;
  readonly col: number;
  readonly item: number;
  readonly rect: Rect;
}

export interface CellLayout {
  readonly row: number;
  readonly col: number;
  readonly rect: Rect;
  readonly miniSlots: readonly MiniIconSlot[];
}

export interface ClueCardLayout {
  readonly clue: Clue;
  readonly rect: Rect;
  readonly hidden: boolean;
}

export interface GameLayout {
  readonly width: number;
  readonly height: number;
  readonly toolbarRect: Rect;
  readonly statusRect: Rect;
  readonly boardPanelRect: Rect;
  readonly verticalPanelRect: Rect;
  readonly horizontalPanelRect: Rect;
  readonly binPanelRect: Rect;
  readonly colHeaderRects: readonly Rect[];
  readonly cells: readonly CellLayout[];
  readonly clueCards: readonly ClueCardLayout[];
  readonly buttons: readonly ButtonLayout[];
  readonly timerRect: Rect;
  readonly winModalRect: Rect | null;
}

export type HitTarget =
  | { readonly kind: 'button'; readonly id: ButtonId }
  | { readonly kind: 'mini-icon'; readonly row: number; readonly col: number; readonly item: number }
  | { readonly kind: 'eliminated-slot'; readonly row: number; readonly col: number; readonly item: number }
  | { readonly kind: 'confirmed-cell'; readonly row: number; readonly col: number }
  | { readonly kind: 'clue'; readonly clueId: number }
  | { readonly kind: 'none' };

export function pointInRect(px: number, py: number, r: Rect): boolean {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

export function computeLayout(
  width: number,
  height: number,
  state: GameState,
  clickMode: 'confirm' | 'eliminate',
  muted: boolean,
): GameLayout {
  const pad = Math.max(6, Math.min(8, Math.floor(width * 0.008)));
  const toolbarH = 42;
  const statusH = 24;

  const toolbarRect: Rect = { x: pad, y: pad, w: width - pad * 2, h: toolbarH };
  const statusRect: Rect = {
    x: pad,
    y: toolbarRect.y + toolbarRect.h + 5,
    w: width - pad * 2,
    h: statusH,
  };

  // --- Toolbar Buttons ---
  const buttons: ButtonLayout[] = [];
  const btnH = 30;
  const btnY = toolbarRect.y + Math.floor((toolbarH - btnH) / 2);
  let curX = toolbarRect.x + 154; // Reserve left space for SHERLOCK logo

  const addBtn = (
    id: ButtonId,
    label: string,
    w: number,
    opts?: { active?: boolean; disabled?: boolean; accent?: 'gold' | 'teal' | 'red' },
  ) => {
    buttons.push({
      id,
      label,
      rect: { x: curX, y: btnY, w, h: btnH },
      ...opts,
    });
    curX += w + 6;
  };

  // Size selectors
  for (const sz of [4, 5, 6] as GridSize[]) {
    addBtn(`size-${sz}` as ButtonId, `${sz}×${sz}`, 40, {
      active: state.size === sz,
    });
  }

  curX += 6;
  addBtn('seed', `#${state.puzzle.seed}`, 74, { accent: 'gold' });
  addBtn('new', 'New', 50);

  curX += 6;
  addBtn('mode', clickMode === 'confirm' ? 'Mode: Pick' : 'Mode: Cross', 96, {
    accent: clickMode === 'confirm' ? 'teal' : 'red',
    active: true,
  });

  addBtn('undo', 'Undo', 52, { disabled: !state.canUndo });
  addBtn('redo', 'Redo', 52, { disabled: !state.canRedo });
  addBtn('hint', 'Hint', 50, { accent: 'gold', disabled: state.won });
  addBtn('check', 'Check', 58, { disabled: state.won });
  addBtn('mute', muted ? 'SFX Off' : 'SFX On', 62);
  addBtn('help', 'Help', 50);

  const timerW = 110;
  const timerRect: Rect = {
    x: toolbarRect.x + toolbarRect.w - timerW - 10,
    y: btnY,
    w: timerW,
    h: btnH,
  };

  // --- Main Content Area ---
  const contentY = statusRect.y + statusRect.h + 6;
  const contentH = Math.max(260, height - contentY - pad);
  const contentW = width - pad * 2;

  const rightW = Math.max(270, Math.min(440, Math.floor(contentW * 0.37)));
  const leftW = Math.max(300, contentW - rightW - pad);

  // Split left column into Board (top) + Vertical Clues (bottom)
  const verticalH = Math.max(98, Math.min(112, Math.floor(contentH * 0.165)));
  const boardPanelH = Math.max(200, contentH - verticalH - pad);

  const boardPanelRect: Rect = {
    x: pad,
    y: contentY,
    w: leftW,
    h: boardPanelH,
  };

  const verticalPanelRect: Rect = {
    x: pad,
    y: boardPanelRect.y + boardPanelRect.h + pad,
    w: leftW,
    h: verticalH,
  };

  // Split right column into Horizontal Clues (top) + Holding Bin (bottom)
  const binH = Math.max(96, Math.min(156, Math.floor(contentH * 0.25)));
  const horizH = Math.max(160, contentH - binH - pad);

  const horizontalPanelRect: Rect = {
    x: pad + leftW + pad,
    y: contentY,
    w: rightW,
    h: horizH,
  };

  const binPanelRect: Rect = {
    x: horizontalPanelRect.x,
    y: horizontalPanelRect.y + horizontalPanelRect.h + pad,
    w: rightW,
    h: binH,
  };

  // --- Board Grid Cells ---
  const headerH = 16;
  const boardInnerPad = 5;
  const availW = boardPanelRect.w - boardInnerPad * 2;
  const availH = boardPanelRect.h - boardInnerPad * 2 - headerH;
  const gap = 3;

  // Mini-icon subgrid: 2x2 for 4x4, 3x2 for 5x5 and 6x6
  const subCols = state.size <= 4 ? 2 : 3;
  const subRows = 2;
  // Target cell aspect ratio matches mini-icon subgrid (1:1 for 4x4, 3:2 for 5x5/6x6)
  const targetAspect = subCols / subRows;

  const maxCellW = (availW - gap * (state.size - 1)) / state.size;
  const maxCellH = (availH - gap * (state.size - 1)) / state.size;
  const cellH = Math.floor(Math.min(maxCellH, maxCellW / targetAspect));
  const cellW = Math.floor(Math.min(maxCellW, cellH * targetAspect));

  const totalGridW = cellW * state.size + gap * (state.size - 1);
  const totalGridH = cellH * state.size + gap * (state.size - 1);
  const gridStartX = boardPanelRect.x + Math.floor((boardPanelRect.w - totalGridW) / 2);
  const gridStartY =
    boardPanelRect.y + headerH + Math.floor((boardPanelRect.h - headerH - totalGridH) / 2);

  const colHeaderRects: Rect[] = [];
  for (let c = 0; c < state.size; c++) {
    colHeaderRects.push({
      x: gridStartX + c * (cellW + gap),
      y: gridStartY - headerH + 1,
      w: cellW,
      h: headerH - 2,
    });
  }

  const cells: CellLayout[] = [];
  for (let r = 0; r < state.size; r++) {
    for (let c = 0; c < state.size; c++) {
      const cx = gridStartX + c * (cellW + gap);
      const cy = gridStartY + r * (cellH + gap);
      const cellPad = 2;
      const innerW = cellW - cellPad * 2;
      const innerH = cellH - cellPad * 2;
      const slotW = innerW / subCols;
      const slotH = innerH / subRows;

      const miniSlots: MiniIconSlot[] = [];
      for (let item = 0; item < state.size; item++) {
        const sc = item % subCols;
        const sr = Math.floor(item / subCols);
        miniSlots.push({
          row: r,
          col: c,
          item,
          rect: {
            x: cx + cellPad + sc * slotW,
            y: cy + cellPad + sr * slotH,
            w: slotW,
            h: slotH,
          },
        });
      }

      cells.push({
        row: r,
        col: c,
        rect: { x: cx, y: cy, w: cellW, h: cellH },
        miniSlots,
      });
    }
  }

  // --- Clue Cards ---
  const clueCards: ClueCardLayout[] = [];

  const visibleVertical = state.puzzle.clues.filter(
    (c) => c.orientation === 'vertical' && !state.hiddenClueIds.has(c.id),
  );
  const visibleHorizontal = state.puzzle.clues.filter(
    (c) => c.orientation === 'horizontal' && !state.hiddenClueIds.has(c.id),
  );
  const hiddenClues = state.puzzle.clues.filter((c) => state.hiddenClueIds.has(c.id));

  // Layout Vertical Clues in a horizontal strip
  {
    const labelH = 18;
    const innerX = verticalPanelRect.x + 10;
    const innerY = verticalPanelRect.y + labelH + 3;
    const innerW = verticalPanelRect.w - 20;
    const innerH = verticalPanelRect.h - labelH - 7;
    const count = Math.max(1, visibleVertical.length);
    const cardGap = 6;
    const maxCardW = 58;
    const cardW = Math.max(38, Math.min(maxCardW, Math.floor((innerW - cardGap * (count - 1)) / count)));
    const cardH = Math.min(92, innerH);

    visibleVertical.forEach((clue, idx) => {
      const x = innerX + idx * (cardW + cardGap);
      if (x + cardW <= verticalPanelRect.x + verticalPanelRect.w - 4) {
        clueCards.push({
          clue,
          rect: { x, y: innerY, w: cardW, h: cardH },
          hidden: false,
        });
      }
    });
  }

  // Layout Horizontal Clues in a responsive 2-column grid
  {
    const labelH = 24;
    const innerX = horizontalPanelRect.x + 10;
    const innerY = horizontalPanelRect.y + labelH + 4;
    const innerW = horizontalPanelRect.w - 20;
    const innerH = horizontalPanelRect.h - labelH - 12;

    const cols = innerW >= 300 ? 2 : 1;
    const rows = Math.max(1, Math.ceil(visibleHorizontal.length / cols));
    const cardGap = 6;
    const cardW = Math.floor((innerW - cardGap * (cols - 1)) / cols);
    const cardH = Math.max(32, Math.min(54, Math.floor((innerH - cardGap * (rows - 1)) / rows)));

    visibleHorizontal.forEach((clue, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = innerX + col * (cardW + cardGap);
      const y = innerY + row * (cardH + cardGap);
      if (y + cardH <= horizontalPanelRect.y + horizontalPanelRect.h - 4) {
        clueCards.push({
          clue,
          rect: { x, y, w: cardW, h: cardH },
          hidden: false,
        });
      }
    });
  }

  // Layout Holding Bin Clues compactly
  {
    const labelH = 22;
    const innerX = binPanelRect.x + 10;
    const innerY = binPanelRect.y + labelH + 4;
    const innerW = binPanelRect.w - 20;
    const innerH = binPanelRect.h - labelH - 10;
    const cols = innerW >= 320 ? 3 : 2;
    const rows = Math.max(1, Math.ceil(hiddenClues.length / cols));
    const cardGap = 5;
    const cardW = Math.floor((innerW - cardGap * (cols - 1)) / cols);
    const cardH = Math.max(24, Math.min(36, Math.floor((innerH - cardGap * (rows - 1)) / rows)));

    hiddenClues.forEach((clue, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = innerX + col * (cardW + cardGap);
      const y = innerY + row * (cardH + cardGap);
      if (y + cardH <= binPanelRect.y + binPanelRect.h - 4) {
        clueCards.push({
          clue,
          rect: { x, y, w: cardW, h: cardH },
          hidden: true,
        });
      }
    });
  }

  // --- Win Modal Overlay ---
  let winModalRect: Rect | null = null;
  if (state.won) {
    const mw = Math.min(380, boardPanelRect.w - 24);
    const mh = 200;
    const mx = boardPanelRect.x + Math.floor((boardPanelRect.w - mw) / 2);
    const my = boardPanelRect.y + Math.floor((boardPanelRect.h - mh) / 2);
    winModalRect = { x: mx, y: my, w: mw, h: mh };

    const modalBtnW = 140;
    const modalBtnH = 36;
    const modalBtnY = my + mh - modalBtnH - 18;
    buttons.push({
      id: 'win-next',
      label: 'Next Puzzle',
      rect: { x: mx + Math.floor(mw / 2) - modalBtnW - 8, y: modalBtnY, w: modalBtnW, h: modalBtnH },
      accent: 'gold',
      active: true,
    });
    buttons.push({
      id: 'win-restart',
      label: 'Replay Seed',
      rect: { x: mx + Math.floor(mw / 2) + 8, y: modalBtnY, w: modalBtnW, h: modalBtnH },
    });
  }

  return {
    width,
    height,
    toolbarRect,
    statusRect,
    boardPanelRect,
    verticalPanelRect,
    horizontalPanelRect,
    binPanelRect,
    colHeaderRects,
    cells,
    clueCards,
    buttons,
    timerRect,
    winModalRect,
  };
}

export function hitTest(
  layout: GameLayout,
  state: GameState,
  px: number,
  py: number,
): HitTarget {
  // Check win modal buttons first if won
  if (layout.winModalRect && pointInRect(px, py, layout.winModalRect)) {
    for (const btn of layout.buttons) {
      if ((btn.id === 'win-next' || btn.id === 'win-restart') && pointInRect(px, py, btn.rect)) {
        return { kind: 'button', id: btn.id };
      }
    }
    return { kind: 'none' };
  }

  // Toolbar buttons
  for (const btn of layout.buttons) {
    if (!btn.disabled && pointInRect(px, py, btn.rect)) {
      return { kind: 'button', id: btn.id };
    }
  }

  // Board cells (confirmed tiles, active mini-icons, and eliminated mini-slots)
  if (!state.won) {
    for (const cell of layout.cells) {
      if (!pointInRect(px, py, cell.rect)) continue;
      const mask = state.board[cell.row]![cell.col]!;
      // Confirmed cell (single bit) -> right-click un-confirms
      if ((mask & (mask - 1)) === 0) {
        return { kind: 'confirmed-cell', row: cell.row, col: cell.col };
      }

      for (const slot of cell.miniSlots) {
        if (!pointInRect(px, py, slot.rect)) continue;
        if ((mask & (1 << slot.item)) !== 0) {
          return {
            kind: 'mini-icon',
            row: slot.row,
            col: slot.col,
            item: slot.item,
          };
        }
        return {
          kind: 'eliminated-slot',
          row: slot.row,
          col: slot.col,
          item: slot.item,
        };
      }
      return { kind: 'none' };
    }
  }

  // Clue cards (visible or holding bin)
  for (const card of layout.clueCards) {
    if (pointInRect(px, py, card.rect)) {
      return { kind: 'clue', clueId: card.clue.id };
    }
  }

  return { kind: 'none' };
}

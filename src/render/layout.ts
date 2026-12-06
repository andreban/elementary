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

export type LayoutMode = 'desktop' | 'tablet' | 'mobile';
export type ClueTab = 'horizontal' | 'vertical' | 'bin';

export interface LayoutUiState {
  readonly activeTab: ClueTab;
  readonly clueScrollY: number;
  readonly zoomedCell: { readonly row: number; readonly col: number } | null;
  readonly bottomInset?: number;
}

export const DEFAULT_LAYOUT_UI: LayoutUiState = {
  activeTab: 'horizontal',
  clueScrollY: 0,
  zoomedCell: null,
};

export type ButtonId =
  | 'size-4'
  | 'size-5'
  | 'size-6'
  | 'seed'
  | 'new'
  | 'mode'
  | 'mode-confirm'
  | 'mode-eliminate'
  | 'undo'
  | 'redo'
  | 'hint'
  | 'check'
  | 'mute'
  | 'help'
  | 'tab-horizontal'
  | 'tab-vertical'
  | 'tab-bin'
  | 'zoom-close'
  | 'zoom-unconfirm'
  | 'win-next'
  | 'win-restart';

export interface ButtonLayout {
  readonly id: ButtonId;
  readonly label: string;
  readonly rect: Rect;
  readonly active?: boolean;
  readonly disabled?: boolean;
  readonly accent?: 'gold' | 'teal' | 'red';
  readonly layer?: 'base' | 'zoom' | 'win';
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

export interface ZoomSlotLayout {
  readonly row: number;
  readonly col: number;
  readonly item: number;
  readonly rect: Rect;
  readonly eliminated: boolean;
}

export interface ZoomPopoverLayout {
  readonly row: number;
  readonly col: number;
  readonly rect: Rect;
  readonly confirmedItem: number;
  readonly slots: readonly ZoomSlotLayout[];
}

export interface GameLayout {
  readonly mode: LayoutMode;
  readonly width: number;
  readonly height: number;
  readonly toolbarRect: Rect;
  readonly statusRect: Rect;
  readonly boardPanelRect: Rect;
  readonly verticalPanelRect: Rect | null;
  readonly horizontalPanelRect: Rect | null;
  readonly binPanelRect: Rect | null;
  readonly cluePanelRect: Rect | null;
  readonly clueViewportRect: Rect | null;
  readonly clueScrollY: number;
  readonly clueMaxScrollY: number;
  readonly activeTab: ClueTab;
  readonly bottomBarRect: Rect | null;
  readonly colHeaderRects: readonly Rect[];
  readonly cells: readonly CellLayout[];
  readonly clueCards: readonly ClueCardLayout[];
  readonly buttons: readonly ButtonLayout[];
  readonly timerRect: Rect;
  readonly winModalRect: Rect | null;
  readonly zoomPopover: ZoomPopoverLayout | null;
  readonly useCellZoom: boolean;
}

export type HitTarget =
  | { readonly kind: 'button'; readonly id: ButtonId }
  | { readonly kind: 'mini-icon'; readonly row: number; readonly col: number; readonly item: number }
  | { readonly kind: 'eliminated-slot'; readonly row: number; readonly col: number; readonly item: number }
  | { readonly kind: 'confirmed-cell'; readonly row: number; readonly col: number }
  | { readonly kind: 'cell-zoom'; readonly row: number; readonly col: number }
  | {
      readonly kind: 'zoom-slot';
      readonly row: number;
      readonly col: number;
      readonly item: number;
      readonly eliminated: boolean;
    }
  | { readonly kind: 'clue'; readonly clueId: number }
  | { readonly kind: 'overlay-backdrop' }
  | { readonly kind: 'none' };

export function pointInRect(px: number, py: number, r: Rect): boolean {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

export function detectLayoutMode(width: number, height: number): LayoutMode {
  if (width >= 1050 && width >= height) return 'desktop';
  if (width >= 720 && width >= height) return 'tablet';
  return 'mobile';
}

export function computeLayout(
  width: number,
  height: number,
  state: GameState,
  clickMode: 'confirm' | 'eliminate',
  muted: boolean,
  ui: LayoutUiState = DEFAULT_LAYOUT_UI,
): GameLayout {
  const mode = detectLayoutMode(width, height);
  if (mode === 'desktop') {
    return computeDesktopLayout(width, height, state, clickMode, muted, ui);
  }
  if (mode === 'tablet') {
    return computeTabletLayout(width, height, state, clickMode, muted, ui);
  }
  return computeMobileLayout(width, height, state, clickMode, muted, ui);
}

function buildBoardGrid(
  boardPanelRect: Rect,
  size: GridSize,
): {
  colHeaderRects: Rect[];
  cells: CellLayout[];
  minSlotDim: number;
} {
  const headerH = 16;
  const boardInnerPad = 5;
  const availW = boardPanelRect.w - boardInnerPad * 2;
  const availH = boardPanelRect.h - boardInnerPad * 2 - headerH;
  const gap = 3;

  // Mini-icon subgrid: 2x2 for 4x4, 3x2 for 5x5 and 6x6
  const subCols = size <= 4 ? 2 : 3;
  const subRows = 2;
  const targetAspect = subCols / subRows;

  const maxCellW = (availW - gap * (size - 1)) / size;
  const maxCellH = (availH - gap * (size - 1)) / size;
  const cellH = Math.max(16, Math.floor(Math.min(maxCellH, maxCellW / targetAspect)));
  const cellW = Math.max(16, Math.floor(Math.min(maxCellW, cellH * targetAspect)));

  const totalGridW = cellW * size + gap * (size - 1);
  const totalGridH = cellH * size + gap * (size - 1);
  const gridStartX = boardPanelRect.x + Math.floor((boardPanelRect.w - totalGridW) / 2);
  const gridStartY =
    boardPanelRect.y + headerH + Math.floor((boardPanelRect.h - headerH - totalGridH) / 2);

  const colHeaderRects: Rect[] = [];
  for (let c = 0; c < size; c++) {
    colHeaderRects.push({
      x: gridStartX + c * (cellW + gap),
      y: gridStartY - headerH + 1,
      w: cellW,
      h: headerH - 2,
    });
  }

  let minSlotDim = Infinity;
  const cells: CellLayout[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const cx = gridStartX + c * (cellW + gap);
      const cy = gridStartY + r * (cellH + gap);
      const cellPad = 2;
      const innerW = cellW - cellPad * 2;
      const innerH = cellH - cellPad * 2;
      const slotW = innerW / subCols;
      const slotH = innerH / subRows;
      minSlotDim = Math.min(minSlotDim, slotW, slotH);

      const miniSlots: MiniIconSlot[] = [];
      for (let item = 0; item < size; item++) {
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

  return { colHeaderRects, cells, minSlotDim };
}

function layoutTwoColumnClues(
  state: GameState,
  verticalPanelRect: Rect,
  horizontalPanelRect: Rect,
  binPanelRect: Rect,
): ClueCardLayout[] {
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
    const cardW = Math.max(
      38,
      Math.min(maxCardW, Math.floor((innerW - cardGap * (count - 1)) / count)),
    );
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

  return clueCards;
}

function appendWinModal(
  state: GameState,
  anchorRect: Rect,
  buttons: ButtonLayout[],
): Rect | null {
  if (!state.won) return null;

  const mw = Math.min(380, Math.max(260, anchorRect.w - 24));
  const mh = 200;
  const mx = anchorRect.x + Math.floor((anchorRect.w - mw) / 2);
  const my = anchorRect.y + Math.floor((anchorRect.h - mh) / 2);
  const winModalRect: Rect = { x: mx, y: my, w: mw, h: mh };

  const modalBtnW = Math.min(140, Math.floor((mw - 36) / 2));
  const modalBtnH = 36;
  const modalBtnY = my + mh - modalBtnH - 18;
  buttons.push({
    id: 'win-next',
    label: 'Next Puzzle',
    rect: {
      x: mx + Math.floor(mw / 2) - modalBtnW - 8,
      y: modalBtnY,
      w: modalBtnW,
      h: modalBtnH,
    },
    accent: 'gold',
    active: true,
    layer: 'win',
  });
  buttons.push({
    id: 'win-restart',
    label: 'Replay Seed',
    rect: {
      x: mx + Math.floor(mw / 2) + 8,
      y: modalBtnY,
      w: modalBtnW,
      h: modalBtnH,
    },
    layer: 'win',
  });

  return winModalRect;
}

function appendZoomPopover(
  width: number,
  height: number,
  state: GameState,
  clickMode: 'confirm' | 'eliminate',
  zoomedCell: { readonly row: number; readonly col: number } | null,
  buttons: ButtonLayout[],
): ZoomPopoverLayout | null {
  if (!zoomedCell || state.won) return null;
  if (
    zoomedCell.row < 0 ||
    zoomedCell.row >= state.size ||
    zoomedCell.col < 0 ||
    zoomedCell.col >= state.size
  ) {
    return null;
  }

  const mask = state.board[zoomedCell.row]![zoomedCell.col]!;
  const isConfirmed = mask > 0 && (mask & (mask - 1)) === 0;
  let confirmedItem = -1;
  if (isConfirmed) {
    for (let i = 0; i < state.size; i++) {
      if ((mask & (1 << i)) !== 0) {
        confirmedItem = i;
        break;
      }
    }
  }

  const subCols = state.size <= 4 ? 2 : 3;
  const subRows = 2;
  const mw = Math.min(316, width - 24);
  const innerPad = 14;
  const headerH = 38;
  const footerH = 44;
  const slotGap = 8;

  const slotSize = Math.min(
    74,
    Math.floor((mw - innerPad * 2 - slotGap * (subCols - 1)) / subCols),
  );
  const bodyH = isConfirmed ? 104 : subRows * slotSize + slotGap * (subRows - 1) + 12;
  const mh = headerH + bodyH + footerH + innerPad;
  const mx = Math.floor((width - mw) / 2);
  const my = Math.floor((height - mh) / 2);

  buttons.push({
    id: 'zoom-close',
    label: '✕',
    rect: { x: mx + mw - 36, y: my + 8, w: 28, h: 26 },
    layer: 'zoom',
  });

  const slots: ZoomSlotLayout[] = [];
  if (isConfirmed) {
    const btnW = Math.min(200, mw - innerPad * 2);
    buttons.push({
      id: 'zoom-unconfirm',
      label: 'Restore Candidates',
      rect: {
        x: mx + Math.floor((mw - btnW) / 2),
        y: my + mh - footerH - 4,
        w: btnW,
        h: 34,
      },
      accent: 'red',
      active: true,
      layer: 'zoom',
    });
  } else {
    const gridW = subCols * slotSize + slotGap * (subCols - 1);
    const startX = mx + Math.floor((mw - gridW) / 2);
    const startY = my + headerH + 6;
    for (let item = 0; item < state.size; item++) {
      const sc = item % subCols;
      const sr = Math.floor(item / subCols);
      slots.push({
        row: zoomedCell.row,
        col: zoomedCell.col,
        item,
        eliminated: (mask & (1 << item)) === 0,
        rect: {
          x: startX + sc * (slotSize + slotGap),
          y: startY + sr * (slotSize + slotGap),
          w: slotSize,
          h: slotSize,
        },
      });
    }

    const modeGap = 8;
    const modeRowW = mw - innerPad * 2;
    const modeBtnW = Math.floor((modeRowW - modeGap) / 2);
    const modeBtnY = my + mh - footerH - 2;
    buttons.push({
      id: 'mode-confirm',
      label: '✓ Pick',
      rect: {
        x: mx + innerPad,
        y: modeBtnY,
        w: modeBtnW,
        h: 36,
      },
      accent: 'teal',
      active: clickMode === 'confirm',
      layer: 'zoom',
    });
    buttons.push({
      id: 'mode-eliminate',
      label: '✕ Cross',
      rect: {
        x: mx + innerPad + modeBtnW + modeGap,
        y: modeBtnY,
        w: modeBtnW,
        h: 36,
      },
      accent: 'red',
      active: clickMode === 'eliminate',
      layer: 'zoom',
    });
  }

  return {
    row: zoomedCell.row,
    col: zoomedCell.col,
    rect: { x: mx, y: my, w: mw, h: mh },
    confirmedItem,
    slots,
  };
}

function computeDesktopLayout(
  width: number,
  height: number,
  state: GameState,
  clickMode: 'confirm' | 'eliminate',
  muted: boolean,
  ui: LayoutUiState,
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
  let curX = toolbarRect.x + 178; // Reserve left space for ELEMENTARY logo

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
      layer: 'base',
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
  const bottomInset = Math.max(0, ui.bottomInset ?? 0);
  const contentY = statusRect.y + statusRect.h + 6;
  const contentH = Math.max(260, height - bottomInset - contentY - pad);
  const contentW = width - pad * 2;

  const rightW = Math.max(270, Math.min(440, Math.floor(contentW * 0.37)));
  const leftW = Math.max(300, contentW - rightW - pad);

  // Split left column into Board (top) + Vertical Clues (bottom)
  const verticalH = Math.max(88, Math.min(112, Math.floor(contentH * 0.165)));
  const boardPanelH = Math.max(150, contentH - verticalH - pad);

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
  const binH = Math.max(84, Math.min(156, Math.floor(contentH * 0.25)));
  const horizH = Math.max(150, contentH - binH - pad);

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

  const { colHeaderRects, cells } = buildBoardGrid(boardPanelRect, state.size);
  const clueCards = layoutTwoColumnClues(
    state,
    verticalPanelRect,
    horizontalPanelRect,
    binPanelRect,
  );
  const winModalRect = appendWinModal(state, boardPanelRect, buttons);

  return {
    mode: 'desktop',
    width,
    height,
    toolbarRect,
    statusRect,
    boardPanelRect,
    verticalPanelRect,
    horizontalPanelRect,
    binPanelRect,
    cluePanelRect: null,
    clueViewportRect: null,
    clueScrollY: 0,
    clueMaxScrollY: 0,
    activeTab: 'horizontal',
    bottomBarRect: null,
    colHeaderRects,
    cells,
    clueCards,
    buttons,
    timerRect,
    winModalRect,
    zoomPopover: null,
    useCellZoom: false,
  };
}

function computeTabletLayout(
  width: number,
  height: number,
  state: GameState,
  clickMode: 'confirm' | 'eliminate',
  muted: boolean,
  ui: LayoutUiState,
): GameLayout {
  const pad = 6;
  const toolbarH = 72;
  const statusH = 22;

  const toolbarRect: Rect = { x: pad, y: pad, w: width - pad * 2, h: toolbarH };
  const statusRect: Rect = {
    x: pad,
    y: toolbarRect.y + toolbarRect.h + 4,
    w: width - pad * 2,
    h: statusH,
  };

  const buttons: ButtonLayout[] = [];
  const btnH = 28;
  const row1Y = toolbarRect.y + 6;
  const row2Y = toolbarRect.y + 38;

  // Row 1: Logo (136px) + sizes + seed + new + timer on right
  let curX = toolbarRect.x + 136;
  const addBtnRow1 = (
    id: ButtonId,
    label: string,
    w: number,
    opts?: { active?: boolean; disabled?: boolean; accent?: 'gold' | 'teal' | 'red' },
  ) => {
    buttons.push({ id, label, rect: { x: curX, y: row1Y, w, h: btnH }, layer: 'base', ...opts });
    curX += w + 6;
  };

  for (const sz of [4, 5, 6] as GridSize[]) {
    addBtnRow1(`size-${sz}` as ButtonId, `${sz}×${sz}`, 38, { active: state.size === sz });
  }
  curX += 4;
  addBtnRow1('seed', `#${state.puzzle.seed}`, 74, { accent: 'gold' });
  addBtnRow1('new', 'New', 48);

  const timerW = 104;
  const timerRect: Rect = {
    x: toolbarRect.x + toolbarRect.w - timerW - 8,
    y: row1Y,
    w: timerW,
    h: btnH,
  };

  // Row 2: Mode + Undo + Redo + Hint + Check + SFX + Help
  const row2Defs: Array<{
    id: ButtonId;
    label: string;
    weight: number;
    active?: boolean;
    disabled?: boolean;
    accent?: 'gold' | 'teal' | 'red';
  }> = [
    {
      id: 'mode',
      label: clickMode === 'confirm' ? 'Mode: Pick' : 'Mode: Cross',
      weight: 1.6,
      accent: clickMode === 'confirm' ? 'teal' : 'red',
      active: true,
    },
    { id: 'undo', label: 'Undo', weight: 1, disabled: !state.canUndo },
    { id: 'redo', label: 'Redo', weight: 1, disabled: !state.canRedo },
    { id: 'hint', label: 'Hint', weight: 1, accent: 'gold', disabled: state.won },
    { id: 'check', label: 'Check', weight: 1, disabled: state.won },
    { id: 'mute', label: muted ? 'SFX Off' : 'SFX On', weight: 1.1 },
    { id: 'help', label: 'Help', weight: 0.9 },
  ];

  const row2Gap = 6;
  const row2InnerW = toolbarRect.w - 16;
  const totalWeight = row2Defs.reduce((acc, d) => acc + d.weight, 0);
  const availBtnW = row2InnerW - row2Gap * (row2Defs.length - 1);
  let r2x = toolbarRect.x + 8;
  for (const def of row2Defs) {
    const w = Math.floor((availBtnW * def.weight) / totalWeight);
    buttons.push({
      id: def.id,
      label: def.label,
      rect: { x: r2x, y: row2Y, w, h: btnH },
      active: def.active,
      disabled: def.disabled,
      accent: def.accent,
      layer: 'base',
    });
    r2x += w + row2Gap;
  }

  // Main 2-column content area
  const bottomInset = Math.max(0, ui.bottomInset ?? 0);
  const effectiveH = Math.max(335, height - bottomInset);
  const contentY = statusRect.y + statusRect.h + 5;
  const contentH = Math.max(220, effectiveH - contentY - pad);
  const contentW = width - pad * 2;

  const rightW = Math.max(240, Math.min(370, Math.floor(contentW * 0.39)));
  const leftW = Math.max(260, contentW - rightW - pad);

  const verticalH = Math.max(76, Math.min(106, Math.floor(contentH * 0.18)));
  const boardPanelH = Math.max(130, contentH - verticalH - pad);

  const boardPanelRect: Rect = { x: pad, y: contentY, w: leftW, h: boardPanelH };
  const verticalPanelRect: Rect = {
    x: pad,
    y: boardPanelRect.y + boardPanelRect.h + pad,
    w: leftW,
    h: verticalH,
  };

  const binH = Math.max(76, Math.min(136, Math.floor(contentH * 0.24)));
  const horizH = Math.max(130, contentH - binH - pad);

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

  const { colHeaderRects, cells, minSlotDim } = buildBoardGrid(boardPanelRect, state.size);
  const useCellZoom = minSlotDim < 28;
  const clueCards = layoutTwoColumnClues(
    state,
    verticalPanelRect,
    horizontalPanelRect,
    binPanelRect,
  );
  const winModalRect = appendWinModal(state, boardPanelRect, buttons);
  const zoomPopover = useCellZoom
    ? appendZoomPopover(width, effectiveH, state, clickMode, ui.zoomedCell, buttons)
    : null;

  return {
    mode: 'tablet',
    width,
    height,
    toolbarRect,
    statusRect,
    boardPanelRect,
    verticalPanelRect,
    horizontalPanelRect,
    binPanelRect,
    cluePanelRect: null,
    clueViewportRect: null,
    clueScrollY: 0,
    clueMaxScrollY: 0,
    activeTab: 'horizontal',
    bottomBarRect: null,
    colHeaderRects,
    cells,
    clueCards,
    buttons,
    timerRect,
    winModalRect,
    zoomPopover,
    useCellZoom,
  };
}

function computeMobileLayout(
  width: number,
  height: number,
  state: GameState,
  clickMode: 'confirm' | 'eliminate',
  muted: boolean,
  ui: LayoutUiState,
): GameLayout {
  const pad = 6;
  const toolbarH = 72;
  const statusH = 22;
  const bottomBarH = 46;
  const bottomInset = Math.max(0, ui.bottomInset ?? 0);
  const effectiveH = Math.max(360, height - bottomInset);
  const contentW = Math.max(260, width - pad * 2);

  const toolbarRect: Rect = { x: pad, y: pad, w: contentW, h: toolbarH };
  const statusRect: Rect = {
    x: pad,
    y: toolbarRect.y + toolbarRect.h + 4,
    w: contentW,
    h: statusH,
  };
  const bottomBarRect: Rect = {
    x: pad,
    y: Math.max(statusRect.y + statusRect.h + 200, effectiveH - pad - bottomBarH),
    w: contentW,
    h: bottomBarH,
  };

  const buttons: ButtonLayout[] = [];
  const row1H = 28;
  const row1Y = toolbarRect.y + 6;
  const row2H = 28;
  const row2Y = toolbarRect.y + 38;

  // Top bar Row 1: ELEMENTARY (left), Timer + SFX + ? (right)
  const helpBtnW = 32;
  const muteBtnW = width < 360 ? 48 : 56;
  const timerW = width < 360 ? 64 : 72;

  const helpX = toolbarRect.x + toolbarRect.w - helpBtnW - 6;
  const muteX = helpX - muteBtnW - 5;
  const timerX = muteX - timerW - 5;

  const timerRect: Rect = { x: timerX, y: row1Y, w: timerW, h: row1H };

  buttons.push({
    id: 'mute',
    label: muted ? 'Muted' : 'SFX',
    rect: { x: muteX, y: row1Y, w: muteBtnW, h: row1H },
    layer: 'base',
  });
  buttons.push({
    id: 'help',
    label: '?',
    rect: { x: helpX, y: row1Y, w: helpBtnW, h: row1H },
    layer: 'base',
  });

  // Top bar Row 2: 4x4, 5x5, 6x6, #seed, New (directly visible & tappable)
  const row2Defs: Array<{
    id: ButtonId;
    label: string;
    weight: number;
    active?: boolean;
    accent?: 'gold' | 'teal' | 'red';
  }> = [
    { id: 'size-4', label: '4×4', weight: 1, active: state.size === 4 },
    { id: 'size-5', label: '5×5', weight: 1, active: state.size === 5 },
    { id: 'size-6', label: '6×6', weight: 1, active: state.size === 6 },
    { id: 'seed', label: `#${state.puzzle.seed}`, weight: 1.85, accent: 'gold' },
    { id: 'new', label: 'New', weight: 1.15 },
  ];

  const r2Gap = 5;
  const r2InnerW = toolbarRect.w - 12;
  const r2WeightSum = row2Defs.reduce((acc, d) => acc + d.weight, 0);
  const r2AvailW = r2InnerW - r2Gap * (row2Defs.length - 1);
  let r2x = toolbarRect.x + 6;
  for (const def of row2Defs) {
    const w = Math.floor((r2AvailW * def.weight) / r2WeightSum);
    buttons.push({
      id: def.id,
      label: def.label,
      rect: { x: r2x, y: row2Y, w, h: row2H },
      active: def.active,
      accent: def.accent,
      layer: 'base',
    });
    r2x += w + r2Gap;
  }

  // Bottom thumb action bar: 5 evenly spaced buttons
  const bottomDefs: Array<{
    id: ButtonId;
    label: string;
    weight: number;
    active?: boolean;
    disabled?: boolean;
    accent?: 'gold' | 'teal' | 'red';
  }> = [
    {
      id: 'mode',
      label: clickMode === 'confirm' ? 'Pick' : 'Cross',
      weight: 1.25,
      accent: clickMode === 'confirm' ? 'teal' : 'red',
      active: true,
    },
    { id: 'undo', label: 'Undo', weight: 1, disabled: !state.canUndo },
    { id: 'redo', label: 'Redo', weight: 1, disabled: !state.canRedo },
    { id: 'hint', label: 'Hint', weight: 1, accent: 'gold', disabled: state.won },
    { id: 'check', label: 'Check', weight: 1, disabled: state.won },
  ];

  const bGap = 5;
  const bInnerW = bottomBarRect.w - 12;
  const bBtnH = 34;
  const bBtnY = bottomBarRect.y + Math.floor((bottomBarRect.h - bBtnH) / 2);
  const bWeightSum = bottomDefs.reduce((acc, d) => acc + d.weight, 0);
  const bAvailW = bInnerW - bGap * (bottomDefs.length - 1);
  let bx = bottomBarRect.x + 6;
  for (const def of bottomDefs) {
    const w = Math.floor((bAvailW * def.weight) / bWeightSum);
    buttons.push({
      id: def.id,
      label: def.label,
      rect: { x: bx, y: bBtnY, w, h: bBtnH },
      active: def.active,
      disabled: def.disabled,
      accent: def.accent,
      layer: 'base',
    });
    bx += w + bGap;
  }

  // Main stacked area: Board (top) + Tabbed Scrollable Clues (bottom)
  const stackY = statusRect.y + statusRect.h + 5;
  const stackH = Math.max(160, bottomBarRect.y - stackY - 5);

  const subCols = state.size <= 4 ? 2 : 3;
  const targetAspect = subCols / 2;
  const naturalCellW = (contentW - 10 - 3 * (state.size - 1)) / state.size;
  const naturalCellH = naturalCellW / targetAspect;
  const naturalBoardH = Math.ceil(naturalCellH * state.size + 3 * (state.size - 1) + 30);

  const minCluePanelH = Math.min(180, Math.max(88, Math.floor(stackH * 0.42)));
  const maxBoardH = Math.max(100, stackH - minCluePanelH - 5);
  const boardPanelH = Math.max(100, Math.min(naturalBoardH, maxBoardH));

  const boardPanelRect: Rect = {
    x: pad,
    y: stackY,
    w: contentW,
    h: boardPanelH,
  };

  const cluePanelY = boardPanelRect.y + boardPanelRect.h + 5;
  const cluePanelRect: Rect = {
    x: pad,
    y: cluePanelY,
    w: contentW,
    h: Math.max(48, bottomBarRect.y - cluePanelY - 5),
  };

  const { colHeaderRects, cells, minSlotDim } = buildBoardGrid(boardPanelRect, state.size);
  const useCellZoom = minSlotDim < 34;

  // Clue counts & tabs
  const visibleHorizontal = state.puzzle.clues.filter(
    (c) => c.orientation === 'horizontal' && !state.hiddenClueIds.has(c.id),
  );
  const visibleVertical = state.puzzle.clues.filter(
    (c) => c.orientation === 'vertical' && !state.hiddenClueIds.has(c.id),
  );
  const hiddenClues = state.puzzle.clues.filter((c) => state.hiddenClueIds.has(c.id));

  const tabH = 30;
  const tabY = cluePanelRect.y + 5;
  const tabGap = 5;
  const tabInnerW = cluePanelRect.w - 12;
  const tabW = Math.floor((tabInnerW - tabGap * 2) / 3);
  const tabs: Array<{ id: ButtonId; tab: ClueTab; label: string }> = [
    { id: 'tab-horizontal', tab: 'horizontal', label: `Row (${visibleHorizontal.length})` },
    { id: 'tab-vertical', tab: 'vertical', label: `Col (${visibleVertical.length})` },
    { id: 'tab-bin', tab: 'bin', label: `Bin (${hiddenClues.length})` },
  ];
  tabs.forEach((t, idx) => {
    buttons.push({
      id: t.id,
      label: t.label,
      rect: { x: cluePanelRect.x + 6 + idx * (tabW + tabGap), y: tabY, w: tabW, h: tabH },
      active: ui.activeTab === t.tab,
      layer: 'base',
    });
  });

  const clueViewportRect: Rect = {
    x: cluePanelRect.x + 6,
    y: tabY + tabH + 6,
    w: cluePanelRect.w - 12,
    h: Math.max(48, cluePanelRect.h - tabH - 17),
  };

  // Layout clues for the active tab with vertical scroll
  const clueCards: ClueCardLayout[] = [];
  let clueMaxScrollY = 0;
  let clueScrollY = 0;

  const activeList =
    ui.activeTab === 'horizontal'
      ? visibleHorizontal
      : ui.activeTab === 'vertical'
        ? visibleVertical
        : hiddenClues;

  const cardGap = 6;
  let cols = 1;
  let cardH = 44;
  if (ui.activeTab === 'horizontal') {
    cols = clueViewportRect.w >= 330 ? 2 : 1;
    cardH = 44;
  } else if (ui.activeTab === 'vertical') {
    cols = Math.max(3, Math.min(6, Math.floor((clueViewportRect.w + cardGap) / 62)));
    cardH = 82;
  } else {
    cols = clueViewportRect.w >= 300 ? 2 : 1;
    cardH = 38;
  }

  const rows = Math.max(1, Math.ceil(activeList.length / cols));
  const totalContentH =
    activeList.length === 0 ? 0 : rows * cardH + Math.max(0, rows - 1) * cardGap;
  clueMaxScrollY = Math.max(0, totalContentH - clueViewportRect.h);
  clueScrollY = Math.max(0, Math.min(ui.clueScrollY, clueMaxScrollY));

  const scrollbarReserve = clueMaxScrollY > 0 ? 8 : 0;
  const usableW = clueViewportRect.w - scrollbarReserve;
  const cardW = Math.floor((usableW - cardGap * (cols - 1)) / cols);

  activeList.forEach((clue, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = clueViewportRect.x + col * (cardW + cardGap);
    const y = clueViewportRect.y + row * (cardH + cardGap) - clueScrollY;
    clueCards.push({
      clue,
      rect: { x, y, w: cardW, h: cardH },
      hidden: ui.activeTab === 'bin',
    });
  });

  // Overlays (priority: zoom > win)
  const zoomPopover = useCellZoom
    ? appendZoomPopover(width, effectiveH, state, clickMode, ui.zoomedCell, buttons)
    : null;
  const winModalRect = appendWinModal(state, boardPanelRect, buttons);

  return {
    mode: 'mobile',
    width,
    height,
    toolbarRect,
    statusRect,
    boardPanelRect,
    verticalPanelRect: null,
    horizontalPanelRect: null,
    binPanelRect: null,
    cluePanelRect,
    clueViewportRect,
    clueScrollY,
    clueMaxScrollY,
    activeTab: ui.activeTab,
    bottomBarRect,
    colHeaderRects,
    cells,
    clueCards,
    buttons,
    timerRect,
    winModalRect,
    zoomPopover,
    useCellZoom,
  };
}

export function hitTest(
  layout: GameLayout,
  state: GameState,
  px: number,
  py: number,
): HitTarget {
  // 1. Cell Zoom Popover (topmost)
  if (layout.zoomPopover) {
    if (pointInRect(px, py, layout.zoomPopover.rect)) {
      for (const btn of layout.buttons) {
        if (btn.layer === 'zoom' && !btn.disabled && pointInRect(px, py, btn.rect)) {
          return { kind: 'button', id: btn.id };
        }
      }
      for (const slot of layout.zoomPopover.slots) {
        if (pointInRect(px, py, slot.rect)) {
          return {
            kind: 'zoom-slot',
            row: slot.row,
            col: slot.col,
            item: slot.item,
            eliminated: slot.eliminated,
          };
        }
      }
      return { kind: 'none' };
    }
    return { kind: 'overlay-backdrop' };
  }

  // 3. Win modal buttons
  if (layout.winModalRect && pointInRect(px, py, layout.winModalRect)) {
    for (const btn of layout.buttons) {
      if (btn.layer === 'win' && pointInRect(px, py, btn.rect)) {
        return { kind: 'button', id: btn.id };
      }
    }
    return { kind: 'none' };
  }

  // 4. Base buttons (toolbar, tabs, bottom bar)
  for (const btn of layout.buttons) {
    if ((btn.layer ?? 'base') === 'base' && !btn.disabled && pointInRect(px, py, btn.rect)) {
      return { kind: 'button', id: btn.id };
    }
  }

  // 5. Board cells
  if (!state.won) {
    for (const cell of layout.cells) {
      if (!pointInRect(px, py, cell.rect)) continue;

      if (layout.useCellZoom) {
        return { kind: 'cell-zoom', row: cell.row, col: cell.col };
      }

      const mask = state.board[cell.row]![cell.col]!;
      // Confirmed cell (single bit) -> right-click (or Cross tap on mobile) un-confirms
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

  // 6. Clue cards (clipped to clueViewportRect if scrollable)
  if (!layout.clueViewportRect || pointInRect(px, py, layout.clueViewportRect)) {
    for (const card of layout.clueCards) {
      if (pointInRect(px, py, card.rect)) {
        return { kind: 'clue', clueId: card.clue.id };
      }
    }
  }

  return { kind: 'none' };
}

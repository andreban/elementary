// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

import type { GameState } from '../engine/gameState.ts';
import { singleBitValue } from '../engine/solver.ts';
import type { BestTimes, ClickMode, Clue } from '../engine/types.ts';
import { drawIcon } from './icons.ts';
import type { ButtonLayout, ClueCardLayout, GameLayout, HitTarget } from './layout.ts';
import { drawBevelBox, drawRoundedRect, THEME } from './theme.ts';

export function formatTime(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function renderGame(
  ctx: CanvasRenderingContext2D,
  layout: GameLayout,
  state: GameState,
  hover: HitTarget,
  clickMode: ClickMode,
  bestTimes: BestTimes,
): void {
  // 1. Background
  ctx.fillStyle = THEME.bgOuter;
  ctx.fillRect(0, 0, layout.width, layout.height);

  // 2. Top Toolbar
  drawBevelBox(
    ctx,
    layout.toolbarRect.x,
    layout.toolbarRect.y,
    layout.toolbarRect.w,
    layout.toolbarRect.h,
    THEME.bgPanel,
  );

  // Brand Title
  ctx.fillStyle = THEME.textGold;
  ctx.font = 'bold 20px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('SHERLOCK', layout.toolbarRect.x + 14, layout.toolbarRect.y + layout.toolbarRect.h / 2 + 1);

  // Toolbar Buttons (skip modal buttons here)
  for (const btn of layout.buttons) {
    if (btn.id === 'win-next' || btn.id === 'win-restart') continue;
    const isHovered = hover.kind === 'button' && hover.id === btn.id;
    drawButton(ctx, btn, isHovered);
  }

  // Timer & Best Time
  drawTimer(ctx, layout, state, bestTimes);

  // 3. Status / Hint Banner
  drawStatusBanner(ctx, layout, state);

  // 4. Main Board Panel
  drawBevelBox(
    ctx,
    layout.boardPanelRect.x,
    layout.boardPanelRect.y,
    layout.boardPanelRect.w,
    layout.boardPanelRect.h,
    THEME.bgPanel,
  );

  // Column headers
  ctx.fillStyle = THEME.textMuted;
  ctx.font = 'bold 12px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  layout.colHeaderRects.forEach((hr, idx) => {
    ctx.fillText(`COL ${idx + 1}`, hr.x + hr.w / 2, hr.y + hr.h / 2);
  });

  // Board Cells
  const mistakeSet = new Set(state.mistakeCells.map((m) => `${m.row},${m.col}`));
  for (const cell of layout.cells) {
    const mask = state.board[cell.row]![cell.col]!;
    const confirmedItem = singleBitValue(mask);
    const isMistake = mistakeSet.has(`${cell.row},${cell.col}`);
    const isHintCell =
      state.activeHint !== null &&
      state.activeHint.targetRow === cell.row &&
      state.activeHint.targetCol === cell.col;

    const bg = isMistake
      ? THEME.cellMistakeBg
      : confirmedItem >= 0
        ? THEME.cellConfirmedBg
        : THEME.cellBg;

    drawBevelBox(
      ctx,
      cell.rect.x,
      cell.rect.y,
      cell.rect.w,
      cell.rect.h,
      bg,
      confirmedItem < 0,
      THEME.cellBorderLight,
      isMistake ? THEME.cellMistakeBorder : THEME.cellBorderDark,
    );

    if (isHintCell) {
      ctx.save();
      ctx.strokeStyle = THEME.cellHintGlow;
      ctx.lineWidth = 3;
      ctx.strokeRect(cell.rect.x + 2, cell.rect.y + 2, cell.rect.w - 4, cell.rect.h - 4);
      ctx.restore();
    }

    if (confirmedItem >= 0) {
      const minDim = Math.min(cell.rect.w, cell.rect.h);
      const iconPad = Math.max(4, Math.floor(minDim * 0.07));
      const iconSize = minDim - iconPad * 2;
      drawIcon(
        ctx,
        cell.row,
        confirmedItem,
        cell.rect.x + (cell.rect.w - iconSize) / 2,
        cell.rect.y + (cell.rect.h - iconSize) / 2,
        iconSize,
      );
    } else {
      // Draw mini-icon candidates (and faint hover ghost for eliminated slots)
      for (const slot of cell.miniSlots) {
        const present = (mask & (1 << slot.item)) !== 0;
        const pad = 1;
        const size = Math.min(slot.rect.w, slot.rect.h) - pad * 2;
        const ix = slot.rect.x + (slot.rect.w - size) / 2;
        const iy = slot.rect.y + (slot.rect.h - size) / 2;

        if (!present) {
          const isHoveredEmpty =
            hover.kind === 'eliminated-slot' &&
            hover.row === slot.row &&
            hover.col === slot.col &&
            hover.item === slot.item;
          if (isHoveredEmpty) {
            ctx.save();
            ctx.setLineDash([3, 2]);
            ctx.strokeStyle = THEME.accentTeal;
            ctx.lineWidth = 1.5;
            drawRoundedRect(ctx, slot.rect.x + 1, slot.rect.y + 1, slot.rect.w - 2, slot.rect.h - 2, 4);
            ctx.stroke();
            ctx.restore();
            drawIcon(ctx, slot.row, slot.item, ix, iy, size, true);
          }
          continue;
        }

        const isHovered =
          hover.kind === 'mini-icon' &&
          hover.row === slot.row &&
          hover.col === slot.col &&
          hover.item === slot.item;

        const isHintItem =
          isHintCell &&
          state.activeHint !== null &&
          state.activeHint.targetItem === slot.item;

        if (isHintItem) {
          ctx.fillStyle =
            state.activeHint!.kind === 'confirm'
              ? 'rgba(67, 184, 116, 0.35)'
              : 'rgba(217, 72, 72, 0.35)';
          drawRoundedRect(ctx, slot.rect.x + 1, slot.rect.y + 1, slot.rect.w - 2, slot.rect.h - 2, 4);
          ctx.fill();
          ctx.strokeStyle =
            state.activeHint!.kind === 'confirm' ? THEME.accentGreen : THEME.accentRed;
          ctx.lineWidth = 2;
          ctx.stroke();
        } else if (isHovered) {
          ctx.fillStyle =
            clickMode === 'confirm'
              ? 'rgba(58, 163, 154, 0.25)'
              : 'rgba(217, 72, 72, 0.22)';
          drawRoundedRect(ctx, slot.rect.x + 1, slot.rect.y + 1, slot.rect.w - 2, slot.rect.h - 2, 4);
          ctx.fill();
          ctx.strokeStyle =
            clickMode === 'confirm' ? THEME.accentTeal : THEME.accentRed;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        drawIcon(ctx, slot.row, slot.item, ix, iy, size);
      }
    }
  }

  // 5. Vertical Clues Panel
  drawBevelBox(
    ctx,
    layout.verticalPanelRect.x,
    layout.verticalPanelRect.y,
    layout.verticalPanelRect.w,
    layout.verticalPanelRect.h,
    THEME.bgPanel,
  );
  drawPanelTitle(ctx, layout.verticalPanelRect, 'COLUMN CLUES (VERTICAL)');

  // 6. Horizontal Clues Panel
  drawBevelBox(
    ctx,
    layout.horizontalPanelRect.x,
    layout.horizontalPanelRect.y,
    layout.horizontalPanelRect.w,
    layout.horizontalPanelRect.h,
    THEME.bgPanel,
  );
  drawPanelTitle(ctx, layout.horizontalPanelRect, 'ROW CLUES (HORIZONTAL)');

  // 7. Holding Bin Panel
  drawBevelBox(
    ctx,
    layout.binPanelRect.x,
    layout.binPanelRect.y,
    layout.binPanelRect.w,
    layout.binPanelRect.h,
    THEME.bgPanelInset,
    true,
  );
  const hiddenCount = state.hiddenClueIds.size;
  drawPanelTitle(
    ctx,
    layout.binPanelRect,
    `HOLDING BIN (${hiddenCount}) — CLICK CLUES TO HIDE / RESTORE`,
  );

  // Render all Clue Cards
  for (const card of layout.clueCards) {
    const isHovered = hover.kind === 'clue' && hover.clueId === card.clue.id;
    const isHintClue =
      state.activeHint !== null && state.activeHint.clueId === card.clue.id;
    drawClueCard(ctx, card, isHovered, isHintClue);
  }

  // 8. Win Modal Overlay
  if (state.won && layout.winModalRect) {
    drawWinOverlay(ctx, layout, state, hover);
  }
}

function drawPanelTitle(
  ctx: CanvasRenderingContext2D,
  rect: { x: number; y: number; w: number; h: number },
  title: string,
): void {
  ctx.fillStyle = THEME.textMuted;
  ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(title, rect.x + 10, rect.y + 7);
}

function drawButton(
  ctx: CanvasRenderingContext2D,
  btn: ButtonLayout,
  hovered: boolean,
): void {
  let fill: string = THEME.btnBg;
  let textColor: string = THEME.textPrimary;

  if (btn.disabled) {
    fill = THEME.btnDisabled;
    textColor = '#667185';
  } else if (btn.active) {
    if (btn.accent === 'red') {
      fill = hovered ? '#e65c5c' : THEME.accentRed;
      textColor = '#ffffff';
    } else if (btn.accent === 'teal') {
      fill = hovered ? '#47b8ae' : THEME.accentTeal;
      textColor = '#121820';
    } else {
      fill = hovered ? THEME.accentGoldHover : THEME.accentGold;
      textColor = '#181d26';
    }
  } else if (hovered) {
    fill = THEME.btnHover;
  }

  drawBevelBox(
    ctx,
    btn.rect.x,
    btn.rect.y,
    btn.rect.w,
    btn.rect.h,
    fill,
    Boolean(btn.active && !btn.accent),
  );

  ctx.fillStyle = textColor;
  ctx.font = 'bold 12px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(btn.label, btn.rect.x + btn.rect.w / 2, btn.rect.y + btn.rect.h / 2 + 0.5);
}

function drawTimer(
  ctx: CanvasRenderingContext2D,
  layout: GameLayout,
  state: GameState,
  bestTimes: BestTimes,
): void {
  const r = layout.timerRect;
  drawBevelBox(ctx, r.x, r.y, r.w, r.h, THEME.bgPanelInset, true);

  ctx.fillStyle = state.won ? THEME.accentGreen : THEME.textGold;
  ctx.font = 'bold 15px "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const best = bestTimes[state.size];
  const label = formatTime(state.elapsedSeconds);
  if (best !== undefined) {
    ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2 - 5);
    ctx.fillStyle = THEME.textMuted;
    ctx.font = '10px "Trebuchet MS", sans-serif';
    ctx.fillText(`Best ${formatTime(best)}`, r.x + r.w / 2, r.y + r.h / 2 + 8);
  } else {
    ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2 + 1);
  }
}

function drawStatusBanner(
  ctx: CanvasRenderingContext2D,
  layout: GameLayout,
  state: GameState,
): void {
  const r = layout.statusRect;
  drawBevelBox(ctx, r.x, r.y, r.w, r.h, THEME.bgPanelInset, true);

  let text =
    'Left-click: Confirm (or Cross in Cross Mode)  •  Right-click: Eliminate  •  Click any clue to move it to the Holding Bin';
  let color: string = THEME.textMuted;

  if (state.statusMessage) {
    text = state.statusMessage;
    color = state.mistakeCells.length > 0 ? '#ff8b8b' : THEME.textGold;
  } else if (state.won) {
    text = `Puzzle #${state.puzzle.seed} solved in ${formatTime(state.elapsedSeconds)}!`;
    color = THEME.accentGreen;
  }

  ctx.fillStyle = color;
  ctx.font = '600 12px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, r.x + r.w / 2, r.y + r.h / 2 + 0.5, r.w - 20);
}

function drawClueCard(
  ctx: CanvasRenderingContext2D,
  card: ClueCardLayout,
  hovered: boolean,
  isHint: boolean,
): void {
  const { rect, clue, hidden } = card;
  const bg = isHint
    ? THEME.clueHintBg
    : hidden
      ? hovered
        ? '#495469'
        : THEME.clueHiddenBg
      : hovered
        ? THEME.clueHoverBg
        : THEME.clueBg;

  drawBevelBox(
    ctx,
    rect.x,
    rect.y,
    rect.w,
    rect.h,
    bg,
    hidden,
    hidden ? THEME.bevelLight : THEME.cellBorderLight,
    hidden ? THEME.bevelDark : THEME.clueBorder,
  );

  if (isHint) {
    ctx.save();
    ctx.strokeStyle = THEME.cellHintGlow;
    ctx.lineWidth = 3;
    ctx.strokeRect(rect.x + 1.5, rect.y + 1.5, rect.w - 3, rect.h - 3);
    ctx.restore();
  }

  if (clue.orientation === 'vertical') {
    drawVerticalClueContents(ctx, clue, rect, hidden);
  } else {
    drawHorizontalClueContents(ctx, clue, rect, hidden);
  }
}

function drawVerticalClueContents(
  ctx: CanvasRenderingContext2D,
  clue: Extract<Clue, { orientation: 'vertical' }>,
  rect: { x: number; y: number; w: number; h: number },
  hidden: boolean,
): void {
  // Compact horizontal rendering when inside the holding bin
  if (hidden && rect.w > rect.h) {
    const iconSize = Math.min(rect.h - 6, Math.floor((rect.w - 24) / 2));
    const cy = rect.y + (rect.h - iconSize) / 2;
    const cx = rect.x + rect.w / 2;
    drawIcon(ctx, clue.a.row, clue.a.item, cx - iconSize - 10, cy, iconSize, true);
    drawIcon(ctx, clue.b.row, clue.b.item, cx + 10, cy, iconSize, true);
    ctx.fillStyle = clue.type === 'same-col' ? THEME.accentGreen : THEME.accentRed;
    ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(clue.type === 'same-col' ? '=' : '✕', cx, rect.y + rect.h / 2);
    return;
  }

  const iconSize = Math.min(rect.w - 8, Math.floor((rect.h - 14) / 2));
  const ix = rect.x + (rect.w - iconSize) / 2;
  const topY = rect.y + 3;
  const botY = rect.y + rect.h - iconSize - 3;

  drawIcon(ctx, clue.a.row, clue.a.item, ix, topY, iconSize, hidden);
  drawIcon(ctx, clue.b.row, clue.b.item, ix, botY, iconSize, hidden);

  // Connector symbol between top & bottom icons
  const midY = rect.y + rect.h / 2;
  const midX = rect.x + rect.w / 2;
  ctx.font = 'bold 14px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (clue.type === 'same-col') {
    ctx.fillStyle = '#247a49';
    ctx.fillText('═', midX, midY);
  } else {
    ctx.fillStyle = THEME.accentRed;
    ctx.fillText('✕', midX, midY);
    // Subtle red slash over bottom icon for instant classic readability
    ctx.save();
    ctx.strokeStyle = 'rgba(217, 72, 72, 0.72)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(ix + 4, botY + 4);
    ctx.lineTo(ix + iconSize - 4, botY + iconSize - 4);
    ctx.moveTo(ix + iconSize - 4, botY + 4);
    ctx.lineTo(ix + 4, botY + iconSize - 4);
    ctx.stroke();
    ctx.restore();
  }
}

function drawHorizontalClueContents(
  ctx: CanvasRenderingContext2D,
  clue: Extract<Clue, { orientation: 'horizontal' }>,
  rect: { x: number; y: number; w: number; h: number },
  hidden: boolean,
): void {
  const cy = rect.y + rect.h / 2;
  const cx = rect.x + rect.w / 2;

  if (clue.type === 'between') {
    const iconSize = Math.min(rect.h - 8, Math.floor((rect.w - 38) / 3));
    const iy = rect.y + (rect.h - iconSize) / 2;
    const gap = Math.min(16, Math.max(8, Math.floor((rect.w - iconSize * 3 - 10) / 2)));
    const startX = cx - (iconSize * 3 + gap * 2) / 2;

    drawIcon(ctx, clue.a.row, clue.a.item, startX, iy, iconSize, hidden);
    drawIcon(ctx, clue.middle.row, clue.middle.item, startX + iconSize + gap, iy, iconSize, hidden);
    drawIcon(ctx, clue.b.row, clue.b.item, startX + (iconSize + gap) * 2, iy, iconSize, hidden);

    ctx.fillStyle = hidden ? THEME.textMuted : THEME.clueText;
    ctx.font = `bold ${Math.max(10, Math.floor(iconSize * 0.42))}px "Trebuchet MS", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('↔', startX + iconSize + gap / 2, cy);
    ctx.fillText('↔', startX + iconSize * 2 + gap * 1.5, cy);
    return;
  }

  const iconSize = Math.min(rect.h - 8, Math.floor((rect.w - 44) / 2));
  const iy = rect.y + (rect.h - iconSize) / 2;
  const symbolW = Math.max(24, Math.min(44, rect.w - iconSize * 2 - 14));
  const leftX = cx - symbolW / 2 - iconSize;
  const rightX = cx + symbolW / 2;

  drawIcon(ctx, clue.a.row, clue.a.item, leftX, iy, iconSize, hidden);
  drawIcon(ctx, clue.b.row, clue.b.item, rightX, iy, iconSize, hidden);

  let symbol = '↔';
  let color: string = hidden ? THEME.textMuted : THEME.clueText;

  switch (clue.type) {
    case 'next-to':
      symbol = '↔';
      color = hidden ? THEME.textMuted : '#1f6e43';
      break;
    case 'not-next-to':
      symbol = '✕↔';
      color = THEME.accentRed;
      break;
    case 'immediately-left':
      symbol = '→';
      color = hidden ? THEME.textMuted : '#1e5ba8';
      break;
    case 'left-of':
      symbol = '…→';
      color = hidden ? THEME.textMuted : '#7a49a5';
      break;
  }

  ctx.fillStyle = color;
  ctx.font = `bold ${Math.max(11, Math.floor(iconSize * 0.48))}px "Trebuchet MS", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(symbol, cx, cy);
}

function drawWinOverlay(
  ctx: CanvasRenderingContext2D,
  layout: GameLayout,
  state: GameState,
  hover: HitTarget,
): void {
  const modal = layout.winModalRect;
  if (!modal) return;

  // Dim backdrop over board panel
  ctx.fillStyle = 'rgba(15, 19, 26, 0.72)';
  ctx.fillRect(
    layout.boardPanelRect.x,
    layout.boardPanelRect.y,
    layout.boardPanelRect.w,
    layout.boardPanelRect.h,
  );

  drawBevelBox(ctx, modal.x, modal.y, modal.w, modal.h, THEME.bgPanel);
  ctx.strokeStyle = THEME.textGold;
  ctx.lineWidth = 2;
  ctx.strokeRect(modal.x + 2, modal.y + 2, modal.w - 4, modal.h - 4);

  const cx = modal.x + modal.w / 2;
  ctx.fillStyle = THEME.textGold;
  ctx.font = 'bold 24px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('CASE SOLVED!', cx, modal.y + 22);

  ctx.fillStyle = THEME.textPrimary;
  ctx.font = '600 15px "Trebuchet MS", sans-serif';
  ctx.fillText(
    `${state.size}×${state.size} Puzzle #${state.puzzle.seed}  •  Time ${formatTime(state.elapsedSeconds)}`,
    cx,
    modal.y + 64,
  );

  ctx.fillStyle = THEME.textMuted;
  ctx.font = '13px "Trebuchet MS", sans-serif';
  ctx.fillText(
    state.hintsUsed === 0
      ? 'Pure deduction — zero hints used!'
      : `Hints used: ${state.hintsUsed}`,
    cx,
    modal.y + 92,
  );

  for (const btn of layout.buttons) {
    if (btn.id !== 'win-next' && btn.id !== 'win-restart') continue;
    const isHovered = hover.kind === 'button' && hover.id === btn.id;
    drawButton(ctx, btn, isHovered);
  }
}

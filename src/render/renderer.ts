// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

import type { GameState } from '../engine/gameState.ts';
import { singleBitValue } from '../engine/solver.ts';
import type { BestTimes, ClickMode, Clue } from '../engine/types.ts';
import { drawIcon } from './icons.ts';
import type {
  OnboardingRenderOverlay,
  SpotlightTone,
} from '../onboarding/spotlight.ts';
import type {
  ButtonLayout,
  ClueCardLayout,
  GameLayout,
  HitTarget,
  ZoomPopoverLayout,
} from './layout.ts';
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
  onboardingOverlay: OnboardingRenderOverlay | null = null,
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
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  if (layout.mode === 'desktop') {
    ctx.font = 'bold 20px Georgia, serif';
    ctx.fillText(
      'ELEMENTARY',
      layout.toolbarRect.x + 14,
      layout.toolbarRect.y + layout.toolbarRect.h / 2 + 1,
    );
  } else if (layout.mode === 'tablet') {
    ctx.font = 'bold 18px Georgia, serif';
    ctx.fillText('ELEMENTARY', layout.toolbarRect.x + 12, layout.toolbarRect.y + 20);
  } else {
    const compact = layout.width < 360;
    ctx.font = compact ? 'bold 16px Georgia, serif' : 'bold 18px Georgia, serif';
    ctx.fillText('ELEMENTARY', layout.toolbarRect.x + 10, layout.toolbarRect.y + 20);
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
  ctx.font = layout.mode === 'mobile' ? 'bold 11px "Trebuchet MS", sans-serif' : 'bold 12px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  layout.colHeaderRects.forEach((hr, idx) => {
    const label = hr.w < 54 ? `C${idx + 1}` : `COL ${idx + 1}`;
    ctx.fillText(label, hr.x + hr.w / 2, hr.y + hr.h / 2);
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
    const isZoomHovered =
      hover.kind === 'cell-zoom' && hover.row === cell.row && hover.col === cell.col;

    const bg = isMistake
      ? THEME.cellMistakeBg
      : confirmedItem >= 0
        ? THEME.cellConfirmedBg
        : isZoomHovered
          ? THEME.cellHoverBg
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
            drawRoundedRect(
              ctx,
              slot.rect.x + 1,
              slot.rect.y + 1,
              slot.rect.w - 2,
              slot.rect.h - 2,
              4,
            );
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
          drawRoundedRect(
            ctx,
            slot.rect.x + 1,
            slot.rect.y + 1,
            slot.rect.w - 2,
            slot.rect.h - 2,
            4,
          );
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
          drawRoundedRect(
            ctx,
            slot.rect.x + 1,
            slot.rect.y + 1,
            slot.rect.w - 2,
            slot.rect.h - 2,
            4,
          );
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

  // 5. Clue Panels (Desktop/Tablet 3-panel vs. Mobile Tabbed Scrollable Panel)
  if (layout.verticalPanelRect && layout.horizontalPanelRect && layout.binPanelRect) {
    drawBevelBox(
      ctx,
      layout.verticalPanelRect.x,
      layout.verticalPanelRect.y,
      layout.verticalPanelRect.w,
      layout.verticalPanelRect.h,
      THEME.bgPanel,
    );
    drawPanelTitle(ctx, layout.verticalPanelRect, 'COLUMN CLUES (VERTICAL)');

    drawBevelBox(
      ctx,
      layout.horizontalPanelRect.x,
      layout.horizontalPanelRect.y,
      layout.horizontalPanelRect.w,
      layout.horizontalPanelRect.h,
      THEME.bgPanel,
    );
    drawPanelTitle(ctx, layout.horizontalPanelRect, 'ROW CLUES (HORIZONTAL)');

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

    for (const card of layout.clueCards) {
      const isHovered = hover.kind === 'clue' && hover.clueId === card.clue.id;
      const isHintClue =
        state.activeHint !== null && state.activeHint.clueId === card.clue.id;
      drawClueCard(ctx, card, isHovered, isHintClue);
    }
  } else if (layout.cluePanelRect && layout.clueViewportRect) {
    drawBevelBox(
      ctx,
      layout.cluePanelRect.x,
      layout.cluePanelRect.y,
      layout.cluePanelRect.w,
      layout.cluePanelRect.h,
      layout.activeTab === 'bin' ? THEME.bgPanelInset : THEME.bgPanel,
      layout.activeTab === 'bin',
    );

    const vp = layout.clueViewportRect;
    ctx.save();
    ctx.beginPath();
    ctx.rect(vp.x, vp.y, vp.w, vp.h);
    ctx.clip();

    if (layout.clueCards.length === 0) {
      ctx.fillStyle = THEME.textMuted;
      ctx.font = '600 12px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const emptyMsg =
        layout.activeTab === 'bin'
          ? 'No hidden clues yet — tap any clue to move it here'
          : 'All clues in this section are in the Holding Bin';
      ctx.fillText(emptyMsg, vp.x + vp.w / 2, vp.y + vp.h / 2, vp.w - 16);
    } else {
      for (const card of layout.clueCards) {
        if (card.rect.y + card.rect.h < vp.y || card.rect.y > vp.y + vp.h) continue;
        const isHovered = hover.kind === 'clue' && hover.clueId === card.clue.id;
        const isHintClue =
          state.activeHint !== null && state.activeHint.clueId === card.clue.id;
        drawClueCard(ctx, card, isHovered, isHintClue);
      }
    }
    ctx.restore();

    // Scrollbar indicator when scrollable
    if (layout.clueMaxScrollY > 0) {
      const trackX = vp.x + vp.w - 4;
      const trackY = vp.y + 2;
      const trackH = vp.h - 4;
      const totalH = vp.h + layout.clueMaxScrollY;
      const thumbH = Math.max(24, Math.floor((vp.h / totalH) * trackH));
      const scrollRatio = layout.clueScrollY / layout.clueMaxScrollY;
      const thumbY = trackY + Math.floor(scrollRatio * (trackH - thumbH));

      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      drawRoundedRect(ctx, trackX, trackY, 4, trackH, 2);
      ctx.fill();

      ctx.fillStyle = THEME.textMuted;
      drawRoundedRect(ctx, trackX, thumbY, 4, thumbH, 2);
      ctx.fill();
    }
  }

  // 6. Bottom Action Bar (Mobile)
  if (layout.bottomBarRect) {
    drawBevelBox(
      ctx,
      layout.bottomBarRect.x,
      layout.bottomBarRect.y,
      layout.bottomBarRect.w,
      layout.bottomBarRect.h,
      THEME.bgPanel,
    );
  }

  // 7. Base Buttons (toolbar, tabs, bottom bar)
  for (const btn of layout.buttons) {
    if ((btn.layer ?? 'base') !== 'base') continue;
    const isHovered = hover.kind === 'button' && hover.id === btn.id;
    drawButton(ctx, btn, isHovered);
  }

  // 8. Win Modal Overlay
  if (state.won && layout.winModalRect) {
    drawWinOverlay(ctx, layout, state, hover);
  }

  // 9. Cell Zoom Popover Overlay
  if (layout.zoomPopover) {
    drawZoomPopover(ctx, layout, layout.zoomPopover, state, hover, clickMode);
  }

  // 10. Onboarding Spotlight Overlay
  if (!state.won && onboardingOverlay) {
    drawOnboardingOverlay(ctx, layout, onboardingOverlay);
  }
}

function spotlightToneColor(tone: SpotlightTone): string {
  switch (tone) {
    case 'gold':
      return THEME.cellHintGlow;
    case 'green':
      return THEME.accentGreen;
    case 'red':
      return THEME.accentRed;
    case 'teal':
      return THEME.accentTeal;
  }
}

function appendRoundedRectSubpath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawOnboardingOverlay(
  ctx: CanvasRenderingContext2D,
  layout: GameLayout,
  overlay: OnboardingRenderOverlay,
): void {
  ctx.save();

  if (overlay.dimBackdrop) {
    const pad = 3;
    ctx.beginPath();
    ctx.rect(0, 0, layout.width, layout.height);
    for (const cutout of overlay.cutouts) {
      const cx = Math.max(0, cutout.x - pad);
      const cy = Math.max(0, cutout.y - pad);
      const cw = Math.min(layout.width - cx, cutout.w + pad * 2);
      const ch = Math.min(layout.height - cy, cutout.h + pad * 2);
      if (cw > 0 && ch > 0) {
        appendRoundedRectSubpath(ctx, cx, cy, cw, ch, 6);
      }
    }
    ctx.fillStyle = 'rgba(12, 16, 24, 0.48)';
    ctx.fill('evenodd');
  }

  for (const highlight of overlay.highlights) {
    const r = highlight.rect;
    ctx.strokeStyle = spotlightToneColor(highlight.tone);
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, r.x, r.y, r.w, r.h, 5);
    ctx.stroke();
  }

  ctx.restore();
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
  ctx.fillText(title, rect.x + 10, rect.y + 7, rect.w - 20);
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
  ctx.fillText(
    btn.label,
    btn.rect.x + btn.rect.w / 2,
    btn.rect.y + btn.rect.h / 2 + 0.5,
    btn.rect.w - 8,
  );
}

function drawTimer(
  ctx: CanvasRenderingContext2D,
  layout: GameLayout,
  state: GameState,
  bestTimes: BestTimes,
): void {
  const r = layout.timerRect;
  drawBevelBox(ctx, r.x, r.y, r.w, r.h, THEME.bgPanelInset, true);

  const compact = r.w < 84;
  ctx.fillStyle = state.won ? THEME.accentGreen : THEME.textGold;
  ctx.font = compact ? 'bold 13px "Courier New", monospace' : 'bold 15px "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const best = bestTimes[state.size];
  const label = formatTime(state.elapsedSeconds);
  if (best !== undefined && !compact) {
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
    layout.mode === 'mobile'
      ? layout.useCellZoom
        ? 'Tap any cell to zoom & edit  •  Tap clues to hide/restore'
        : 'Tap mini-icon to Pick/Cross  •  Tap clues to hide/restore'
      : 'Left-click: Confirm (or Cross in Cross Mode)  •  Right-click: Eliminate  •  Click any clue to move it to the Holding Bin';
  let color: string = THEME.textMuted;

  if (state.statusMessage) {
    text = state.statusMessage;
    color = state.mistakeCells.length > 0 ? '#ff8b8b' : THEME.textGold;
  } else if (state.won) {
    text = `Puzzle #${state.puzzle.seed} solved in ${formatTime(state.elapsedSeconds)}!`;
    color = THEME.accentGreen;
  }

  ctx.fillStyle = color;
  ctx.font = layout.mode === 'mobile' ? '600 11px "Trebuchet MS", sans-serif' : '600 12px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, r.x + r.w / 2, r.y + r.h / 2 + 0.5, r.w - 16);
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

function drawZoomPopover(
  ctx: CanvasRenderingContext2D,
  layout: GameLayout,
  popover: ZoomPopoverLayout,
  state: GameState,
  hover: HitTarget,
  clickMode: ClickMode,
): void {
  // Full-screen dim backdrop
  ctx.fillStyle = 'rgba(12, 15, 22, 0.72)';
  ctx.fillRect(0, 0, layout.width, layout.height);

  const r = popover.rect;
  drawBevelBox(ctx, r.x, r.y, r.w, r.h, THEME.bgPanel);
  ctx.strokeStyle = THEME.textGold;
  ctx.lineWidth = 2;
  ctx.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);

  // Header
  ctx.fillStyle = THEME.textGold;
  ctx.font = 'bold 14px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`ROW ${popover.row + 1} • COL ${popover.col + 1}`, r.x + 14, r.y + 21);

  if (popover.confirmedItem >= 0) {
    const iconSize = 68;
    const ix = r.x + (r.w - iconSize) / 2;
    const iy = r.y + 48;
    drawBevelBox(
      ctx,
      ix - 8,
      iy - 8,
      iconSize + 16,
      iconSize + 16,
      THEME.cellConfirmedBg,
      false,
      THEME.cellBorderLight,
      THEME.cellBorderDark,
    );
    drawIcon(ctx, popover.row, popover.confirmedItem, ix, iy, iconSize);
  } else {
    const isHintCell =
      state.activeHint !== null &&
      state.activeHint.targetRow === popover.row &&
      state.activeHint.targetCol === popover.col;

    for (const slot of popover.slots) {
      const isHovered =
        hover.kind === 'zoom-slot' &&
        hover.row === slot.row &&
        hover.col === slot.col &&
        hover.item === slot.item;
      const isHintItem =
        isHintCell && state.activeHint !== null && state.activeHint.targetItem === slot.item;

      if (slot.eliminated) {
        drawBevelBox(ctx, slot.rect.x, slot.rect.y, slot.rect.w, slot.rect.h, THEME.bgPanelInset, true);
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = isHovered ? THEME.accentTeal : '#596579';
        ctx.lineWidth = 1.5;
        drawRoundedRect(ctx, slot.rect.x + 3, slot.rect.y + 3, slot.rect.w - 6, slot.rect.h - 6, 4);
        ctx.stroke();
        ctx.restore();
      } else {
        const bg = isHovered ? THEME.cellHoverBg : THEME.cellBg;
        drawBevelBox(
          ctx,
          slot.rect.x,
          slot.rect.y,
          slot.rect.w,
          slot.rect.h,
          bg,
          false,
          THEME.cellBorderLight,
          THEME.cellBorderDark,
        );
        if (isHintItem) {
          ctx.strokeStyle =
            state.activeHint!.kind === 'confirm' ? THEME.accentGreen : THEME.accentRed;
          ctx.lineWidth = 3;
          ctx.strokeRect(slot.rect.x + 2, slot.rect.y + 2, slot.rect.w - 4, slot.rect.h - 4);
        } else if (isHovered) {
          ctx.strokeStyle = clickMode === 'confirm' ? THEME.accentTeal : THEME.accentRed;
          ctx.lineWidth = 2;
          ctx.strokeRect(slot.rect.x + 2, slot.rect.y + 2, slot.rect.w - 4, slot.rect.h - 4);
        }
      }

      const iconPad = 8;
      const iconSize = Math.min(slot.rect.w, slot.rect.h) - iconPad * 2;
      drawIcon(
        ctx,
        slot.row,
        slot.item,
        slot.rect.x + (slot.rect.w - iconSize) / 2,
        slot.rect.y + (slot.rect.h - iconSize) / 2,
        iconSize,
        slot.eliminated,
      );
    }
  }

  for (const btn of layout.buttons) {
    if (btn.layer !== 'zoom') continue;
    const isHovered = hover.kind === 'button' && hover.id === btn.id;
    drawButton(ctx, btn, isHovered);
  }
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
    modal.w - 24,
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
    if (btn.layer !== 'win') continue;
    const isHovered = hover.kind === 'button' && hover.id === btn.id;
    drawButton(ctx, btn, isHovered);
  }
}

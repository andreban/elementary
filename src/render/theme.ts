// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

export const THEME = {
  bgOuter: '#1c212b',
  bgPanel: '#2b3342',
  bgPanelInset: '#202632',
  bevelLight: '#4c5870',
  bevelDark: '#12161e',

  cellBg: '#e9dfc6',
  cellConfirmedBg: '#f7f1df',
  cellHoverBg: '#f4ebd4',
  cellBorderLight: '#fffaf0',
  cellBorderDark: '#a89c80',
  cellMistakeBg: '#f6c5c5',
  cellMistakeBorder: '#d93838',
  cellHintGlow: '#f5c542',

  clueBg: '#e6dec9',
  clueHoverBg: '#f5eedc',
  clueHiddenBg: '#394254',
  clueHintBg: '#fff3c4',
  clueBorder: '#9b9076',
  clueText: '#1e2430',

  textPrimary: '#f5eedb',
  textMuted: '#a6b1c4',
  textGold: '#f5c542',
  accentGold: '#d89b2b',
  accentGoldHover: '#ebb03f',
  accentTeal: '#3aa39a',
  accentRed: '#d94848',
  accentGreen: '#43b874',

  btnBg: '#3a4457',
  btnHover: '#48556c',
  btnActive: '#c88d2c',
  btnDisabled: '#2a313f',
} as const;

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function drawBevelBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  inset = false,
  lightColor: string = THEME.bevelLight,
  darkColor: string = THEME.bevelDark,
): void {
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);

  const topLeft = inset ? darkColor : lightColor;
  const bottomRight = inset ? lightColor : darkColor;

  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 1, y + h - 1);
  ctx.lineTo(x + 1, y + 1);
  ctx.lineTo(x + w - 1, y + 1);
  ctx.strokeStyle = topLeft;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x + w - 1, y + 1);
  ctx.lineTo(x + w - 1, y + h - 1);
  ctx.lineTo(x + 1, y + h - 1);
  ctx.strokeStyle = bottomRight;
  ctx.stroke();
}

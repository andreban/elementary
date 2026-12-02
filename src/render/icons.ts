// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

import { drawRoundedRect } from './theme.ts';

/**
 * Draws any of the 36 classic logic-grid icons (6 categories x 6 items)
 * inside a square box (x, y, size, size).
 */
export function drawIcon(
  ctx: CanvasRenderingContext2D,
  row: number,
  item: number,
  x: number,
  y: number,
  size: number,
  dimmed = false,
): void {
  ctx.save();
  if (dimmed) {
    ctx.globalAlpha = 0.25;
  }
  // Normalize drawing coordinate space to [0..100] x [0..100] with a slight
  // 1.08x zoom to reclaim internal icon margins and maximize crispness.
  const zoom = 1.08;
  const offset = (size * (1 - zoom)) / 2;
  ctx.translate(x + offset, y + offset);
  const scale = (size * zoom) / 100;
  ctx.scale(scale, scale);

  switch (row) {
    case 0:
      drawFace(ctx, item);
      break;
    case 1:
      drawHouse(ctx, item);
      break;
    case 2:
      drawNumberBadge(ctx, item);
      break;
    case 3:
      drawFruit(ctx, item);
      break;
    case 4:
      drawStreetSign(ctx, item);
      break;
    case 5:
      drawLetterTile(ctx, item);
      break;
    default:
      drawNumberBadge(ctx, item);
      break;
  }

  ctx.restore();
}

function drawFace(ctx: CanvasRenderingContext2D, item: number): void {
  const skinColors = ['#f5c9a3', '#f2be9b', '#e8b690', '#f7d2b0', '#d89b72', '#efc098'];
  const bgColors = ['#355c7d', '#9e3b5c', '#4a6b53', '#8c5a2b', '#5e4b8b', '#2b4c6f'];
  const skin = skinColors[item % 6]!;
  const bg = bgColors[item % 6]!;

  // Portrait frame
  drawRoundedRect(ctx, 6, 6, 88, 88, 16);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#1e2430';
  ctx.stroke();

  // Shoulders
  ctx.fillStyle = '#222a38';
  ctx.beginPath();
  ctx.arc(50, 96, 30, Math.PI, 0);
  ctx.fill();

  // Head
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(50, 56, 23, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#1e2430';
  ctx.stroke();

  // Eyes
  ctx.fillStyle = '#1e2430';
  ctx.beginPath();
  ctx.arc(41, 53, 3.3, 0, Math.PI * 2);
  ctx.arc(59, 53, 3.3, 0, Math.PI * 2);
  ctx.fill();

  // Character-specific hats & features
  switch (item) {
    case 0: // Detective (deerstalker + mustache)
      ctx.fillStyle = '#8b693b';
      ctx.beginPath();
      ctx.ellipse(50, 34, 28, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(50, 34, 19, Math.PI, 0);
      ctx.fill();
      ctx.stroke();
      // Mustache
      ctx.fillStyle = '#4a3219';
      ctx.beginPath();
      ctx.ellipse(44, 65, 7, 3, -0.2, 0, Math.PI * 2);
      ctx.ellipse(56, 65, 7, 3, 0.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 1: // Lady (red beret + smile + hair)
      ctx.fillStyle = '#5c2d16';
      ctx.beginPath();
      ctx.arc(31, 56, 7, 0, Math.PI * 2);
      ctx.arc(69, 56, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d63e4f';
      ctx.beginPath();
      ctx.ellipse(52, 31, 24, 11, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#b52b3c';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(50, 62, 7, 0.2, Math.PI - 0.2);
      ctx.stroke();
      break;
    case 2: // Professor (glasses + white beard)
      ctx.fillStyle = '#e6ecf2';
      ctx.beginPath();
      ctx.arc(50, 68, 16, 0, Math.PI);
      ctx.fill();
      ctx.strokeStyle = '#1e2430';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(41, 53, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(59, 53, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(48, 53);
      ctx.lineTo(52, 53);
      ctx.stroke();
      break;
    case 3: // Chef (tall white toque)
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(38, 25, 11, 0, Math.PI * 2);
      ctx.arc(50, 21, 13, 0, Math.PI * 2);
      ctx.arc(62, 25, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(34, 27, 32, 12);
      ctx.strokeStyle = '#1e2430';
      ctx.lineWidth = 3;
      ctx.strokeRect(34, 27, 32, 12);
      ctx.beginPath();
      ctx.arc(50, 64, 6, 0.2, Math.PI - 0.2);
      ctx.stroke();
      break;
    case 4: // Artist (teal beanie + goatee)
      ctx.fillStyle = '#2fa89c';
      ctx.beginPath();
      ctx.arc(50, 38, 23, Math.PI, 0);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f5c542';
      ctx.beginPath();
      ctx.arc(50, 15, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2a1e16';
      ctx.beginPath();
      ctx.moveTo(45, 72);
      ctx.lineTo(55, 72);
      ctx.lineTo(50, 81);
      ctx.closePath();
      ctx.fill();
      break;
    case 5: // Captain (navy cap + gold star)
      ctx.fillStyle = '#1c3152';
      ctx.fillRect(28, 22, 44, 15);
      ctx.strokeRect(28, 22, 44, 15);
      ctx.fillStyle = '#111927';
      ctx.fillRect(24, 34, 52, 6);
      ctx.fillStyle = '#f5c542';
      ctx.beginPath();
      ctx.arc(50, 29, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1e2430';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(43, 66);
      ctx.lineTo(57, 66);
      ctx.stroke();
      break;
  }
}

function drawHouse(ctx: CanvasRenderingContext2D, item: number): void {
  const walls = ['#d94a4a', '#3b7dd8', '#3ea35f', '#e5b832', '#8a56c2', '#b86238'];
  const roofs = ['#7a1f1f', '#1c3f73', '#1e5c33', '#b84c27', '#4a2475', '#424957'];
  const wall = walls[item % 6]!;
  const roof = roofs[item % 6]!;

  // Ground line
  ctx.fillStyle = '#538a4e';
  drawRoundedRect(ctx, 8, 82, 84, 11, 5);
  ctx.fill();

  ctx.lineWidth = 4;
  ctx.strokeStyle = '#1e2430';

  // Chimney on odd items
  if (item % 2 === 0) {
    ctx.fillStyle = '#6d5c53';
    ctx.fillRect(66, 16, 11, 24);
    ctx.strokeRect(66, 16, 11, 24);
  }

  // Main body
  ctx.fillStyle = wall;
  ctx.fillRect(19, 46, 62, 38);
  ctx.strokeRect(19, 46, 62, 38);

  // Roof
  ctx.fillStyle = roof;
  ctx.beginPath();
  if (item === 4) {
    // Tall steep turret roof
    ctx.moveTo(14, 48);
    ctx.lineTo(50, 10);
    ctx.lineTo(86, 48);
  } else if (item === 5) {
    // Flat-top manor roof
    ctx.moveTo(13, 48);
    ctx.lineTo(25, 22);
    ctx.lineTo(75, 22);
    ctx.lineTo(87, 48);
  } else {
    ctx.moveTo(11, 49);
    ctx.lineTo(50, 16);
    ctx.lineTo(89, 49);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Door
  ctx.fillStyle = '#59361c';
  ctx.fillRect(42, 60, 16, 24);
  ctx.strokeRect(42, 60, 16, 24);

  // Windows
  ctx.fillStyle = '#fff5b8';
  ctx.fillRect(25, 54, 12, 12);
  ctx.strokeRect(25, 54, 12, 12);
  ctx.fillRect(63, 54, 12, 12);
  ctx.strokeRect(63, 54, 12, 12);
}

function drawNumberBadge(ctx: CanvasRenderingContext2D, item: number): void {
  const palette = ['#c93b3b', '#2b73c9', '#2b9454', '#c9881c', '#7d44b8', '#248c8a'];
  const color = palette[item % 6]!;

  drawRoundedRect(ctx, 10, 10, 80, 80, 18);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#1e2430';
  ctx.stroke();

  // Inner brass ring
  drawRoundedRect(ctx, 18, 18, 64, 64, 12);
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255, 250, 225, 0.55)';
  ctx.stroke();

  ctx.fillStyle = '#fffdf2';
  ctx.font = 'bold 54px "Trebuchet MS", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(item + 1), 50, 54);
}

function drawFruit(ctx: CanvasRenderingContext2D, item: number): void {
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#1e2430';

  switch (item) {
    case 0: // Red Apple
      ctx.fillStyle = '#d93636';
      ctx.beginPath();
      ctx.arc(41, 58, 24, 0, Math.PI * 2);
      ctx.arc(59, 58, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(50, 58, 30, 0, Math.PI * 2);
      ctx.stroke();
      // Stem + leaf
      ctx.strokeStyle = '#5c3a1e';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(50, 30);
      ctx.lineTo(54, 14);
      ctx.stroke();
      ctx.fillStyle = '#47a84d';
      ctx.beginPath();
      ctx.ellipse(65, 22, 12, 6, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#1e2430';
      ctx.stroke();
      break;

    case 1: // Banana
      ctx.fillStyle = '#f5d238';
      ctx.beginPath();
      ctx.moveTo(22, 72);
      ctx.quadraticCurveTo(54, 90, 82, 26);
      ctx.quadraticCurveTo(72, 20, 68, 22);
      ctx.quadraticCurveTo(52, 60, 24, 62);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#634321';
      ctx.fillRect(72, 16, 8, 8);
      break;

    case 2: // Grapes
      ctx.strokeStyle = '#3f7d3a';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(50, 14);
      ctx.lineTo(50, 30);
      ctx.stroke();
      ctx.fillStyle = '#7b3fb5';
      ctx.strokeStyle = '#1e2430';
      ctx.lineWidth = 3.5;
      const berries: [number, number][] = [
        [36, 38],
        [50, 38],
        [64, 38],
        [43, 54],
        [57, 54],
        [50, 70],
      ];
      for (const [bx, by] of berries) {
        ctx.beginPath();
        ctx.arc(bx, by, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      break;

    case 3: // Cherries
      ctx.strokeStyle = '#357a38';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(34, 64);
      ctx.quadraticCurveTo(42, 34, 52, 18);
      ctx.quadraticCurveTo(60, 34, 68, 66);
      ctx.stroke();
      ctx.fillStyle = '#d4243b';
      ctx.strokeStyle = '#1e2430';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(33, 68, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(67, 70, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Shine
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(28, 63, 4, 0, Math.PI * 2);
      ctx.arc(62, 65, 4, 0, Math.PI * 2);
      ctx.fill();
      break;

    case 4: // Orange
      ctx.fillStyle = '#f28c1d';
      ctx.beginPath();
      ctx.arc(50, 56, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#3f9945';
      ctx.beginPath();
      ctx.ellipse(58, 22, 13, 7, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.stroke();
      // Citrus highlight
      ctx.fillStyle = '#ffbb5c';
      ctx.beginPath();
      ctx.arc(39, 46, 6, 0, Math.PI * 2);
      ctx.fill();
      break;

    case 5: // Green Pear
      ctx.fillStyle = '#84bf3b';
      ctx.beginPath();
      ctx.moveTo(50, 22);
      ctx.bezierCurveTo(64, 22, 64, 42, 74, 58);
      ctx.bezierCurveTo(80, 72, 70, 88, 50, 88);
      ctx.bezierCurveTo(30, 88, 20, 72, 26, 58);
      ctx.bezierCurveTo(36, 42, 36, 22, 50, 22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#5c3a1e';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(50, 22);
      ctx.lineTo(54, 10);
      ctx.stroke();
      break;
  }
}

function drawStreetSign(ctx: CanvasRenderingContext2D, item: number): void {
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#1e2430';

  switch (item) {
    case 0: {
      // STOP Octagon
      ctx.fillStyle = '#d42c2c';
      ctx.beginPath();
      const r = 40;
      for (let i = 0; i < 8; i++) {
        const angle = (Math.PI / 8) + (i * Math.PI) / 4;
        const px = 50 + r * Math.cos(angle);
        const py = 50 + r * Math.sin(angle);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 23px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('STOP', 50, 52);
      break;
    }
    case 1: {
      // YIELD Inverted Triangle
      ctx.fillStyle = '#e03636';
      ctx.beginPath();
      ctx.moveTo(12, 18);
      ctx.lineTo(88, 18);
      ctx.lineTo(50, 88);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff9e6';
      ctx.beginPath();
      ctx.moveTo(27, 27);
      ctx.lineTo(73, 27);
      ctx.lineTo(50, 69);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 2: {
      // Blue One-Way Arrow Square
      drawRoundedRect(ctx, 12, 12, 76, 76, 12);
      ctx.fillStyle = '#256ec7';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(24, 42);
      ctx.lineTo(54, 42);
      ctx.lineTo(54, 28);
      ctx.lineTo(78, 50);
      ctx.lineTo(54, 72);
      ctx.lineTo(54, 58);
      ctx.lineTo(24, 58);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 3: {
      // Yellow Caution Diamond
      ctx.fillStyle = '#f2c12e';
      ctx.beginPath();
      ctx.moveTo(50, 10);
      ctx.lineTo(90, 50);
      ctx.lineTo(50, 90);
      ctx.lineTo(10, 50);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1e2430';
      ctx.font = 'bold 46px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', 50, 54);
      break;
    }
    case 4: {
      // Railroad Crossing Circle
      ctx.fillStyle = '#f7e04d';
      ctx.beginPath();
      ctx.arc(50, 50, 39, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#1e2430';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(25, 25);
      ctx.lineTo(75, 75);
      ctx.moveTo(75, 25);
      ctx.lineTo(25, 75);
      ctx.stroke();
      break;
    }
    case 5: {
      // Do Not Enter Red Circle with White Bar
      ctx.fillStyle = '#d42c2c';
      ctx.beginPath();
      ctx.arc(50, 50, 39, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      drawRoundedRect(ctx, 22, 41, 56, 18, 4);
      ctx.fill();
      break;
    }
  }
}

function drawLetterTile(ctx: CanvasRenderingContext2D, item: number): void {
  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
  const accents = ['#c93b3b', '#2b73c9', '#2b9454', '#b87a14', '#7d44b8', '#228280'];
  const accent = accents[item % 6]!;

  drawRoundedRect(ctx, 10, 10, 80, 80, 12);
  ctx.fillStyle = '#f7edd5';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = accent;
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.font = 'bold 54px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letters[item % 6]!, 50, 53);
}

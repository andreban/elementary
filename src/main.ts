// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

import { SoundEngine } from './audio/soundEngine.ts';
import { GameState } from './engine/gameState.ts';
import { normalizeSeed } from './engine/generator.ts';
import type { BestTimes, ClickMode, GridSize } from './engine/types.ts';
import {
  computeLayout,
  hitTest,
  type ButtonId,
  type GameLayout,
  type HitTarget,
} from './render/layout.ts';
import { renderGame } from './render/renderer.ts';
import {
  loadBestTimes,
  loadGameState,
  loadPrefs,
  recordBestTime,
  saveGameState,
  savePrefs,
  type UserPrefs,
} from './storage/persistence.ts';
import { registerSherlockWebMcpTools } from './webmcp/tools.ts';

function randomSeed(): number {
  return Math.floor(Math.random() * 999999) + 1;
}

function init(): void {
  const rawCanvas = document.getElementById('game-canvas');
  if (!(rawCanvas instanceof HTMLCanvasElement)) return;
  const rawCtx = rawCanvas.getContext('2d');
  if (!rawCtx) return;

  const canvasEl: HTMLCanvasElement = rawCanvas;
  const ctx: CanvasRenderingContext2D = rawCtx;

  const seedDialog = document.getElementById('seed-dialog') as HTMLDialogElement | null;
  const seedForm = document.getElementById('seed-form') as HTMLFormElement | null;
  const seedInput = document.getElementById('seed-input') as HTMLInputElement | null;
  const seedCancel = document.getElementById('seed-cancel') as HTMLButtonElement | null;

  const helpDialog = document.getElementById('help-dialog') as HTMLDialogElement | null;
  const helpClose = document.getElementById('help-close') as HTMLButtonElement | null;

  const prefs: UserPrefs = loadPrefs();
  const sound = new SoundEngine(prefs.muted);
  let bestTimes: BestTimes = loadBestTimes();

  const saved = loadGameState();
  let state: GameState = saved
    ? GameState.deserialize(saved)
    : GameState.fromSeed(prefs.lastSize, randomSeed());

  let hover: HitTarget = { kind: 'none' };
  let viewportW = window.innerWidth;
  let viewportH = window.innerHeight;
  let layout: GameLayout = computeLayout(
    viewportW,
    viewportH,
    state,
    prefs.clickMode,
    sound.isMuted(),
  );

  function resize(): void {
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    viewportW = window.innerWidth;
    viewportH = window.innerHeight;
    canvasEl.width = Math.floor(viewportW * dpr);
    canvasEl.height = Math.floor(viewportH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    redraw();
  }

  function redraw(): void {
    layout = computeLayout(
      viewportW,
      viewportH,
      state,
      prefs.clickMode,
      sound.isMuted(),
    );
    renderGame(ctx, layout, state, hover, prefs.clickMode, bestTimes);
  }

  function persistState(): void {
    saveGameState(state.serialize());
  }

  function startNewGame(size: GridSize, seed: number): void {
    prefs.lastSize = size;
    savePrefs(prefs);
    state = GameState.fromSeed(size, normalizeSeed(seed));
    hover = { kind: 'none' };
    persistState();
    redraw();
  }

  function handleWinTransition(wasWon: boolean): void {
    if (!wasWon && state.won) {
      bestTimes = recordBestTime(state.size, state.elapsedSeconds);
      sound.victory();
    }
  }

  function handleButton(id: ButtonId): void {
    switch (id) {
      case 'size-4':
        sound.uiClick();
        startNewGame(4, randomSeed());
        break;
      case 'size-5':
        sound.uiClick();
        startNewGame(5, randomSeed());
        break;
      case 'size-6':
        sound.uiClick();
        startNewGame(6, randomSeed());
        break;
      case 'new':
      case 'win-next':
        sound.uiClick();
        startNewGame(state.size, randomSeed());
        break;
      case 'win-restart':
        sound.uiClick();
        startNewGame(state.size, state.puzzle.seed);
        break;
      case 'seed':
        sound.uiClick();
        if (seedDialog && seedInput) {
          seedInput.value = String(state.puzzle.seed);
          seedDialog.showModal();
          seedInput.select();
        }
        break;
      case 'mode': {
        const nextMode: ClickMode =
          prefs.clickMode === 'confirm' ? 'eliminate' : 'confirm';
        prefs.clickMode = nextMode;
        savePrefs(prefs);
        sound.uiClick();
        redraw();
        break;
      }
      case 'undo':
        if (state.undo()) {
          sound.undo();
          persistState();
          redraw();
        }
        break;
      case 'redo':
        if (state.redo()) {
          sound.uiClick();
          persistState();
          redraw();
        }
        break;
      case 'hint': {
        const hint = state.requestHint();
        if (hint) {
          sound.hint();
        } else {
          sound.error();
        }
        persistState();
        redraw();
        break;
      }
      case 'check': {
        const mistakes = state.checkMistakes();
        if (mistakes.length > 0) {
          sound.error();
        } else {
          sound.confirm();
        }
        redraw();
        break;
      }
      case 'mute': {
        const muted = sound.toggleMute();
        prefs.muted = muted;
        savePrefs(prefs);
        redraw();
        break;
      }
      case 'help':
        sound.uiClick();
        if (helpDialog) {
          helpDialog.showModal();
        }
        break;
    }
  }

  function getCanvasCoords(ev: MouseEvent): { x: number; y: number } {
    const rect = canvasEl.getBoundingClientRect();
    return {
      x: ev.clientX - rect.left,
      y: ev.clientY - rect.top,
    };
  }

  canvasEl.addEventListener('mousemove', (ev) => {
    const { x, y } = getCanvasCoords(ev);
    const nextHover = hitTest(layout, state, x, y);
    const changed = JSON.stringify(nextHover) !== JSON.stringify(hover);
    hover = nextHover;
    canvasEl.style.cursor = nextHover.kind === 'none' ? 'default' : 'pointer';
    if (changed) {
      redraw();
    }
  });

  canvasEl.addEventListener('mouseleave', () => {
    if (hover.kind !== 'none') {
      hover = { kind: 'none' };
      canvasEl.style.cursor = 'default';
      redraw();
    }
  });

  canvasEl.addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
  });

  canvasEl.addEventListener('mousedown', (ev) => {
    if (ev.button !== 0 && ev.button !== 2) return;
    const { x, y } = getCanvasCoords(ev);
    const target = hitTest(layout, state, x, y);

    if (target.kind === 'button') {
      if (ev.button === 0) {
        handleButton(target.id);
      }
      return;
    }

    if (target.kind === 'clue') {
      const wasHidden = state.hiddenClueIds.has(target.clueId);
      if (state.toggleClueHidden(target.clueId)) {
        if (wasHidden) sound.clueRestore();
        else sound.clueHide();
        persistState();
        redraw();
      }
      return;
    }

    if (target.kind === 'eliminated-slot') {
      if (ev.button === 2 && state.restoreItem(target.row, target.col, target.item)) {
        sound.clueRestore();
        persistState();
        redraw();
      }
      return;
    }

    if (target.kind === 'confirmed-cell') {
      if (ev.button === 2 && state.unconfirmCell(target.row, target.col)) {
        sound.undo();
        persistState();
        redraw();
      }
      return;
    }

    if (target.kind === 'mini-icon') {
      const wasWon = state.won;
      const shouldEliminate =
        ev.button === 2 || (ev.button === 0 && prefs.clickMode === 'eliminate');

      if (shouldEliminate) {
        if (state.eliminateItem(target.row, target.col, target.item)) {
          sound.eliminate();
          handleWinTransition(wasWon);
          persistState();
          redraw();
        }
      } else {
        if (state.confirmItem(target.row, target.col, target.item)) {
          sound.confirm();
          handleWinTransition(wasWon);
          persistState();
          redraw();
        }
      }
    }
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (ev) => {
    if (seedDialog?.open || helpDialog?.open) return;

    const meta = ev.metaKey || ev.ctrlKey;
    if (meta && ev.key.toLowerCase() === 'z') {
      ev.preventDefault();
      if (ev.shiftKey) {
        handleButton('redo');
      } else {
        handleButton('undo');
      }
      return;
    }
    if (meta && ev.key.toLowerCase() === 'y') {
      ev.preventDefault();
      handleButton('redo');
      return;
    }

    if (!meta && !ev.altKey) {
      switch (ev.key.toLowerCase()) {
        case 'h':
          handleButton('hint');
          break;
        case 'm':
          handleButton('mute');
          break;
        case 'c':
          handleButton('check');
          break;
        case '?':
          handleButton('help');
          break;
      }
    }
  });

  // Seed dialog handlers
  if (seedForm && seedInput && seedDialog) {
    seedForm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const parsed = Number.parseInt(seedInput.value, 10);
      if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 999999) {
        sound.uiClick();
        startNewGame(state.size, parsed);
        seedDialog.close();
      }
    });
    seedDialog.addEventListener('click', (ev) => {
      if (ev.target === seedDialog) seedDialog.close();
    });
  }
  if (seedCancel && seedDialog) {
    seedCancel.addEventListener('click', () => {
      seedDialog.close();
    });
  }

  // Help dialog handler
  if (helpClose && helpDialog) {
    helpClose.addEventListener('click', () => {
      helpDialog.close();
    });
    helpDialog.addEventListener('click', (ev) => {
      if (ev.target === helpDialog) helpDialog.close();
    });
  }

  // 1-second timer tick
  window.setInterval(() => {
    if (document.hidden || state.won || seedDialog?.open || helpDialog?.open) {
      return;
    }
    state.elapsedSeconds += 1;
    if (state.elapsedSeconds % 5 === 0) {
      persistState();
    }
    redraw();
  }, 1000);

  // Register WebMCP tools on document.modelContext (if supported by the browser)
  const cleanupWebMcp = registerSherlockWebMcpTools({
    getState: () => state,
    getBestTimes: () => bestTimes,
    startNewPuzzle: (size, seed) => startNewGame(size, seed),
    randomSeed,
    syncUi: (sfx) => {
      if (state.won) {
        bestTimes = recordBestTime(state.size, state.elapsedSeconds);
      }
      if (sfx) {
        sound[sfx]();
      }
      persistState();
      redraw();
    },
  });
  window.addEventListener('pagehide', cleanupWebMcp, { once: true });

  window.addEventListener('resize', resize);
  resize();
}

init();

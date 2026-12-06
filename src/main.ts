// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

import { SoundEngine } from './audio/soundEngine.ts';
import { GameState } from './engine/gameState.ts';
import { normalizeSeed } from './engine/generator.ts';
import type { BestTimes, ClickMode, GridSize } from './engine/types.ts';
import {
  computeLayout,
  hitTest,
  pointInRect,
  type ButtonId,
  type ClueTab,
  type GameLayout,
  type HitTarget,
} from './render/layout.ts';
import { renderGame } from './render/renderer.ts';
import {
  chooseCoachmarkDock,
  computeClueScrollToReveal,
  getRequiredClueTab,
  resolveOnboardingOverlay,
  type OnboardingRenderOverlay,
} from './onboarding/spotlight.ts';
import {
  captureReplaySnapshot,
  OnboardingController,
  type OnboardingMode,
  type ReplaySnapshot,
} from './onboarding/tutorial.ts';
import {
  loadBestTimes,
  loadGameState,
  loadPrefs,
  recordBestTime,
  saveGameState,
  savePrefs,
  shouldShowFirstRunWelcome,
  type UserPrefs,
} from './storage/persistence.ts';
import { registerElementaryWebMcpTools } from './webmcp/tools.ts';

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
  const helpReplayTutorial = document.getElementById('help-replay-tutorial') as HTMLButtonElement | null;

  const welcomeDialog = document.getElementById('welcome-dialog') as HTMLDialogElement | null;
  const welcomeSkip = document.getElementById('welcome-skip') as HTMLButtonElement | null;
  const welcomeStart = document.getElementById('welcome-start') as HTMLButtonElement | null;

  const onboardingCard = document.getElementById('onboarding-card') as HTMLElement | null;
  const onboardingStepPill = document.getElementById('onboarding-step-pill');
  const onboardingTitle = document.getElementById('onboarding-title');
  const onboardingBody = document.getElementById('onboarding-body');
  const onboardingNudge = document.getElementById('onboarding-nudge') as HTMLElement | null;
  const onboardingExit = document.getElementById('onboarding-exit') as HTMLButtonElement | null;
  const onboardingSecondary = document.getElementById('onboarding-secondary') as HTMLButtonElement | null;
  const onboardingPrimary = document.getElementById('onboarding-primary') as HTMLButtonElement | null;

  const prefs: UserPrefs = loadPrefs();
  const showWelcome = shouldShowFirstRunWelcome(prefs);
  const sound = new SoundEngine(prefs.muted);
  let bestTimes: BestTimes = loadBestTimes();
  let onboarding: OnboardingController | null = null;
  const isOnboardingActive = (): boolean => onboarding?.isActive() ?? false;

  const saved = loadGameState();
  let state: GameState = saved
    ? GameState.deserialize(saved)
    : GameState.fromSeed(prefs.lastSize, randomSeed());

  const uiState: {
    activeTab: ClueTab;
    clueScrollY: number;
    zoomedCell: { row: number; col: number } | null;
    bottomInset: number;
  } = {
    activeTab: 'horizontal',
    clueScrollY: 0,
    zoomedCell: null,
    bottomInset: 0,
  };

  let hover: HitTarget = { kind: 'none' };
  let viewportW = canvasEl.clientWidth || window.innerWidth;
  let viewportH = canvasEl.clientHeight || window.innerHeight;
  let layout: GameLayout = computeLayout(
    viewportW,
    viewportH,
    state,
    prefs.clickMode,
    sound.isMuted(),
    uiState,
  );

  function getOnboardingOverlay(targetLayout: GameLayout): OnboardingRenderOverlay | null {
    if (!onboarding?.isActive()) return null;
    return resolveOnboardingOverlay(
      onboarding.getStep(),
      onboarding.getScenario(),
      targetLayout,
      state,
      prefs.clickMode,
    );
  }

  function resize(): void {
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    viewportW = canvasEl.clientWidth || window.innerWidth;
    viewportH = canvasEl.clientHeight || window.innerHeight;
    canvasEl.width = Math.floor(viewportW * dpr);
    canvasEl.height = Math.floor(viewportH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    redraw();
    if (isOnboardingActive()) {
      const prevTab = uiState.activeTab;
      const prevScrollY = uiState.clueScrollY;
      applyOnboardingStepState();
      if (uiState.activeTab !== prevTab || uiState.clueScrollY !== prevScrollY) {
        redraw();
      }
    }
    renderOnboardingCard();
  }

  function redraw(): void {
    layout = computeLayout(
      viewportW,
      viewportH,
      state,
      prefs.clickMode,
      sound.isMuted(),
      uiState,
    );
    uiState.clueScrollY = layout.clueScrollY;
    if (!layout.useCellZoom && uiState.zoomedCell !== null) {
      uiState.zoomedCell = null;
    }
    renderGame(
      ctx,
      layout,
      state,
      hover,
      prefs.clickMode,
      bestTimes,
      getOnboardingOverlay(layout),
    );
  }

  function persistState(): void {
    if (isOnboardingActive()) return;
    saveGameState(state.serialize());
  }

  function setOnboardingDockClass(dock: 'top' | 'bottom'): void {
    if (!onboardingCard) return;
    onboardingCard.classList.toggle('onboarding-card--top', dock === 'top');
    onboardingCard.classList.toggle('onboarding-card--bottom', dock === 'bottom');
  }

  function hideOnboardingCard(): void {
    if (onboardingCard) {
      onboardingCard.hidden = true;
      setOnboardingDockClass('bottom');
    }
    uiState.bottomInset = 0;
  }

  function measureOnboardingBottomInset(): number {
    if (!onboardingCard || onboardingCard.hidden || !isOnboardingActive()) return 0;
    const rect = onboardingCard.getBoundingClientRect();
    if (rect.height <= 0) return 0;
    const canvasRect = canvasEl.getBoundingClientRect();
    const canvasBottom = canvasRect.height > 0 ? canvasRect.bottom : viewportH;
    return Math.min(
      Math.floor(viewportH * 0.45),
      Math.max(0, Math.ceil(canvasBottom - rect.top) + 6),
    );
  }

  function revealOnboardingClue(targetLayout: GameLayout): boolean {
    if (!onboarding?.isActive() || targetLayout.mode !== 'mobile' || !targetLayout.clueViewportRect) {
      return false;
    }
    const step = onboarding.getStep();
    const scenario = onboarding.getScenario();
    const targetClueId =
      step === 'read-clues' || step === 'eliminate'
        ? scenario.elimClue.id
        : step === 'confirm' || step === 'hide-clue'
          ? scenario.confirmClue.id
          : null;
    if (targetClueId === null) return false;
    const card = targetLayout.clueCards.find((c) => c.clue.id === targetClueId);
    if (!card) return false;
    const nextScrollY = computeClueScrollToReveal(
      card.rect,
      targetLayout.clueViewportRect,
      targetLayout.clueScrollY,
      targetLayout.clueMaxScrollY,
    );
    if (nextScrollY === uiState.clueScrollY) return false;
    uiState.clueScrollY = nextScrollY;
    return true;
  }

  function renderOnboardingCard(): void {
    if (!onboardingCard || !onboarding?.isActive()) {
      const hadInset = uiState.bottomInset !== 0;
      hideOnboardingCard();
      if (hadInset) redraw();
      return;
    }

    const updateCardDom = (): void => {
      if (!onboarding) return;
      const view = onboarding.getStepView(layout.mode, layout.useCellZoom, uiState.zoomedCell, prefs.clickMode);
      if (onboardingStepPill) onboardingStepPill.textContent = `Step ${view.stepNumber} of ${view.totalSteps}`;
      if (onboardingTitle) onboardingTitle.textContent = view.title;
      if (onboardingBody) onboardingBody.textContent = view.body;
      if (onboardingNudge) {
        onboardingNudge.textContent = view.nudgeMessage ?? '';
        onboardingNudge.hidden = view.nudgeMessage === null;
      }
      if (onboardingExit) onboardingExit.hidden = !view.showExit;
      if (onboardingSecondary) {
        onboardingSecondary.textContent = view.secondaryLabel ?? '';
        onboardingSecondary.hidden = view.secondaryLabel === null;
      }
      if (onboardingPrimary) {
        onboardingPrimary.textContent = view.primaryLabel ?? '';
        onboardingPrimary.hidden = view.primaryLabel === null;
      }
      onboardingCard.hidden = false;
    };

    const baseLayout =
      uiState.bottomInset === 0
        ? layout
        : computeLayout(
            viewportW,
            viewportH,
            state,
            prefs.clickMode,
            sound.isMuted(),
            { ...uiState, bottomInset: 0 },
          );
    const dock = chooseCoachmarkDock(baseLayout, getOnboardingOverlay(baseLayout));
    setOnboardingDockClass(dock);
    updateCardDom();

    const nextInset = dock === 'bottom' ? measureOnboardingBottomInset() : 0;
    if (nextInset !== uiState.bottomInset) {
      uiState.bottomInset = nextInset;
      redraw();
      if (revealOnboardingClue(layout)) {
        redraw();
      }
      updateCardDom();
      if (dock === 'bottom') {
        const settledInset = measureOnboardingBottomInset();
        if (settledInset !== uiState.bottomInset) {
          uiState.bottomInset = settledInset;
          redraw();
          if (revealOnboardingClue(layout)) {
            redraw();
          }
        }
      }
    }
  }

  function applyOnboardingStepState(): boolean {
    if (!onboarding?.isActive() || layout.mode !== 'mobile') return false;
    const prevTab = uiState.activeTab;
    const prevScrollY = uiState.clueScrollY;
    const step = onboarding.getStep();
    const scenario = onboarding.getScenario();
    const targetTab = getRequiredClueTab(step, scenario, state);
    if (targetTab && uiState.activeTab !== targetTab) {
      uiState.activeTab = targetTab;
      uiState.clueScrollY = 0;
    }
    const tabLayout = computeLayout(
      viewportW,
      viewportH,
      state,
      prefs.clickMode,
      sound.isMuted(),
      uiState,
    );
    revealOnboardingClue(tabLayout);
    return uiState.activeTab !== prevTab || uiState.clueScrollY !== prevScrollY;
  }

  function syncOnboarding(hintTriggered: boolean): void {
    if (!onboarding?.isActive()) return;
    const advanced = onboarding.syncProgress(state, hintTriggered);
    if (advanced) {
      uiState.zoomedCell = null;
    }
    const clueStateChanged = applyOnboardingStepState();
    if (advanced || clueStateChanged) {
      redraw();
    }
    renderOnboardingCard();
  }

  function skipWelcome(): void {
    if (welcomeDialog?.open) welcomeDialog.close();
    if (prefs.onboardingStatus === 'unseen') {
      prefs.onboardingStatus = 'skipped';
      savePrefs(prefs);
    }
  }

  let preReplayWonSnapshot: ReplaySnapshot | null = null;

  function applyReplaySnapshot(snapshot: ReplaySnapshot): void {
    state = GameState.deserialize(snapshot.serializedState);
    prefs.lastSize = snapshot.lastSize;
    uiState.activeTab = snapshot.activeTab;
    uiState.clueScrollY = 0;
  }

  function resetTutorialFreePlay(): void {
    prefs.lastSize = state.size;
    state.elapsedSeconds = 0;
    state.hintsUsed = 0;
    savePrefs(prefs);
  }

  function beginOnboarding(mode: OnboardingMode, snapshot: ReplaySnapshot | null): boolean {
    try {
      onboarding ??= new OnboardingController();
      state = onboarding.start(mode, snapshot);
      hover = { kind: 'none' };
      uiState.zoomedCell = null;
      uiState.clueScrollY = 0;
      uiState.activeTab = 'horizontal';
      applyOnboardingStepState();
      redraw();
      renderOnboardingCard();
      return true;
    } catch (err) {
      console.error('Failed to start onboarding tutorial:', err);
      const rollbackSnapshot = snapshot ?? (mode === 'replay' ? preReplayWonSnapshot : null);
      preReplayWonSnapshot = null;
      onboarding?.dismissForExternalAction();
      if (rollbackSnapshot) {
        applyReplaySnapshot(rollbackSnapshot);
      }
      hideOnboardingCard();
      redraw();
      return false;
    }
  }

  function startFirstRunTutorial(): void {
    if (welcomeDialog?.open) welcomeDialog.close();
    preReplayWonSnapshot = null;
    if (!beginOnboarding('first-run', null)) {
      skipWelcome();
    }
  }

  function startReplayTutorial(): void {
    if (helpDialog?.open) helpDialog.close();
    if (onboarding?.isActive() && onboarding.getMode() === 'first-run') {
      startFirstRunTutorial();
      return;
    }
    const isNestedReplay =
      onboarding !== null && onboarding.isActive() && onboarding.getMode() === 'replay';
    const snapshot: ReplaySnapshot | null = isNestedReplay
      ? (onboarding?.getReplaySnapshot() ?? null)
      : captureReplaySnapshot(state, prefs.lastSize, uiState.activeTab);
    if (!isNestedReplay) {
      preReplayWonSnapshot =
        snapshot === null && state.won
          ? {
              serializedState: state.serialize(),
              lastSize: prefs.lastSize,
              activeTab: uiState.activeTab,
            }
          : null;
    }
    beginOnboarding('replay', snapshot);
  }

  function exitOnboarding(): void {
    if (!onboarding?.isActive()) return;
    const wasReplay = onboarding.getMode() === 'replay';
    const { restoreSnapshot, nextStatus } = onboarding.exit();
    const wonFallback = wasReplay && !restoreSnapshot ? preReplayWonSnapshot : null;
    preReplayWonSnapshot = null;
    if (nextStatus && prefs.onboardingStatus === 'unseen') {
      prefs.onboardingStatus = nextStatus;
      savePrefs(prefs);
    }
    const snapshotToRestore = restoreSnapshot ?? wonFallback;
    let restoredReplay = false;
    if (snapshotToRestore) {
      applyReplaySnapshot(snapshotToRestore);
      restoredReplay = true;
    } else if (wasReplay) {
      const saved = loadGameState();
      if (saved) {
        state = GameState.deserialize(saved);
        uiState.clueScrollY = 0;
        restoredReplay = true;
      }
    }
    if (!restoredReplay) {
      resetTutorialFreePlay();
    }
    uiState.zoomedCell = null;
    hover = { kind: 'none' };
    hideOnboardingCard();
    persistState();
    redraw();
  }

  function finishOnboarding(choice: 'play-tutorial' | 'restore-previous'): void {
    if (!onboarding?.isActive()) return;
    const { restoreSnapshot, nextStatus } = onboarding.finish(choice);
    preReplayWonSnapshot = null;
    prefs.onboardingStatus = nextStatus;
    if (restoreSnapshot) {
      applyReplaySnapshot(restoreSnapshot);
      savePrefs(prefs);
    } else {
      resetTutorialFreePlay();
    }
    uiState.zoomedCell = null;
    hover = { kind: 'none' };
    hideOnboardingCard();
    persistState();
    redraw();
  }

  function dismissOnboardingForExternalAction(): void {
    if (welcomeDialog?.open) skipWelcome();
    preReplayWonSnapshot = null;
    if (!onboarding?.isActive()) return;
    const { nextStatus } = onboarding.dismissForExternalAction();
    hideOnboardingCard();
    if (nextStatus && prefs.onboardingStatus === 'unseen') {
      prefs.onboardingStatus = nextStatus;
      savePrefs(prefs);
    }
  }

  function startNewGame(size: GridSize, seed: number): void {
    prefs.lastSize = size;
    savePrefs(prefs);
    state = GameState.fromSeed(size, normalizeSeed(seed));
    hover = { kind: 'none' };
    uiState.zoomedCell = null;
    uiState.clueScrollY = 0;
    persistState();
    redraw();
  }

  function handleWinTransition(wasWon: boolean): void {
    if (!wasWon && state.won) {
      uiState.zoomedCell = null;
      bestTimes = recordBestTime(state.size, state.elapsedSeconds);
      sound.victory();
    }
  }

  function handleButton(id: ButtonId): void {
    let hintSucceeded = false;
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
          seedInput.focus();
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
      case 'mode-confirm':
        if (prefs.clickMode !== 'confirm') {
          prefs.clickMode = 'confirm';
          savePrefs(prefs);
          sound.uiClick();
          redraw();
        }
        break;
      case 'mode-eliminate':
        if (prefs.clickMode !== 'eliminate') {
          prefs.clickMode = 'eliminate';
          savePrefs(prefs);
          sound.uiClick();
          redraw();
        }
        break;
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
        hintSucceeded = hint !== null;
        if (hint) {
          sound.hint();
          if (layout.mode === 'mobile' && hint.clueId !== null) {
            if (state.hiddenClueIds.has(hint.clueId)) {
              uiState.activeTab = 'bin';
            } else {
              const clue = state.puzzle.clues.find((c) => c.id === hint.clueId);
              if (clue) {
                uiState.activeTab = clue.orientation;
              }
            }
            uiState.clueScrollY = 0;
          }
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
      case 'tab-horizontal':
        if (uiState.activeTab !== 'horizontal') {
          sound.uiClick();
          uiState.activeTab = 'horizontal';
          uiState.clueScrollY = 0;
          redraw();
        }
        break;
      case 'tab-vertical':
        if (uiState.activeTab !== 'vertical') {
          sound.uiClick();
          uiState.activeTab = 'vertical';
          uiState.clueScrollY = 0;
          redraw();
        }
        break;
      case 'tab-bin':
        if (uiState.activeTab !== 'bin') {
          sound.uiClick();
          uiState.activeTab = 'bin';
          uiState.clueScrollY = 0;
          redraw();
        }
        break;
      case 'zoom-close':
        sound.uiClick();
        uiState.zoomedCell = null;
        redraw();
        break;
      case 'zoom-unconfirm':
        if (uiState.zoomedCell) {
          const { row, col } = uiState.zoomedCell;
          if (state.unconfirmCell(row, col)) {
            sound.undo();
            persistState();
            redraw();
          }
        }
        break;
    }
    if (isOnboardingActive()) {
      syncOnboarding(id === 'hint' && hintSucceeded);
    }
  }

  function getCanvasCoords(ev: { clientX: number; clientY: number }): { x: number; y: number } {
    const rect = canvasEl.getBoundingClientRect();
    return {
      x: ev.clientX - rect.left,
      y: ev.clientY - rect.top,
    };
  }

  function handleActionAt(
    x: number,
    y: number,
    button: number,
    isTouchLike: boolean,
  ): void {
    const target = hitTest(layout, state, x, y);
    if (onboarding?.isActive()) {
      if (!onboarding.isCanvasActionAllowed(target, button, state)) {
        if (target.kind !== 'none') {
          sound.uiClick();
          onboarding.recordOffTargetClick();
          renderOnboardingCard();
        }
        return;
      }
      onboarding.clearNudge();
    }
    applyCanvasTarget(target, button, isTouchLike);
    if (target.kind !== 'button') {
      syncOnboarding(false);
    }
  }

  function applyCanvasTarget(
    target: HitTarget,
    button: number,
    isTouchLike: boolean,
  ): void {

    if (target.kind === 'overlay-backdrop') {
      if (uiState.zoomedCell !== null) {
        sound.uiClick();
        uiState.zoomedCell = null;
        redraw();
      }
      return;
    }

    if (target.kind === 'button') {
      if (button === 0) {
        handleButton(target.id);
      }
      return;
    }

    if (target.kind === 'cell-zoom') {
      if (button === 0) {
        sound.uiClick();
        uiState.zoomedCell = { row: target.row, col: target.col };
        redraw();
      }
      return;
    }

    if (target.kind === 'zoom-slot') {
      if (target.eliminated) {
        if (state.restoreItem(target.row, target.col, target.item)) {
          sound.clueRestore();
          persistState();
          redraw();
        }
        return;
      }

      const wasWon = state.won;
      const guided = onboarding?.getGuidedSlotAction(target, button) ?? null;
      const shouldEliminate = guided !== null
        ? guided === 'eliminate'
        : button === 2 || (button === 0 && prefs.clickMode === 'eliminate');

      if (shouldEliminate) {
        if (state.eliminateItem(target.row, target.col, target.item)) {
          sound.eliminate();
          const remainingMask = state.board[target.row]![target.col]!;
          if (remainingMask > 0 && (remainingMask & (remainingMask - 1)) === 0) {
            uiState.zoomedCell = null;
          }
          handleWinTransition(wasWon);
          persistState();
          redraw();
        }
      } else {
        if (state.confirmItem(target.row, target.col, target.item)) {
          sound.confirm();
          uiState.zoomedCell = null;
          handleWinTransition(wasWon);
          persistState();
          redraw();
        }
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
      const allowRestore =
        button === 2 || (button === 0 && (isTouchLike || layout.mode === 'mobile'));
      if (allowRestore && state.restoreItem(target.row, target.col, target.item)) {
        sound.clueRestore();
        persistState();
        redraw();
      }
      return;
    }

    if (target.kind === 'confirmed-cell') {
      const allowUnconfirm =
        button === 2 ||
        (button === 0 &&
          (isTouchLike || layout.mode === 'mobile') &&
          prefs.clickMode === 'eliminate');
      if (allowUnconfirm && state.unconfirmCell(target.row, target.col)) {
        sound.undo();
        persistState();
        redraw();
      }
      return;
    }

    if (target.kind === 'mini-icon') {
      const wasWon = state.won;
      const guided = onboarding?.getGuidedSlotAction(target, button) ?? null;
      const shouldEliminate = guided !== null
        ? guided === 'eliminate'
        : button === 2 || (button === 0 && prefs.clickMode === 'eliminate');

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
  }

  let activePointer: {
    pointerId: number;
    startX: number;
    startY: number;
    startScrollY: number;
    scrollableClues: boolean;
    moved: boolean;
    button: number;
    isTouchLike: boolean;
  } | null = null;

  canvasEl.addEventListener('pointermove', (ev) => {
    const { x, y } = getCanvasCoords(ev);

    if (activePointer && activePointer.pointerId === ev.pointerId) {
      const dx = x - activePointer.startX;
      const dy = y - activePointer.startY;
      const threshold = activePointer.scrollableClues ? 8 : 14;
      if (!activePointer.moved && (Math.abs(dx) > threshold || Math.abs(dy) > threshold)) {
        activePointer.moved = true;
      }
      if (activePointer.moved && activePointer.scrollableClues) {
        uiState.clueScrollY = Math.max(
          0,
          Math.min(layout.clueMaxScrollY, activePointer.startScrollY - dy),
        );
        redraw();
        if (applyOnboardingStepState()) {
          redraw();
        }
      }
      return;
    }

    if (ev.pointerType !== 'mouse') return;

    const nextHover = hitTest(layout, state, x, y);
    const changed = JSON.stringify(nextHover) !== JSON.stringify(hover);
    hover = nextHover;
    canvasEl.style.cursor =
      nextHover.kind === 'none' || nextHover.kind === 'overlay-backdrop'
        ? 'default'
        : 'pointer';
    if (changed) {
      redraw();
    }
  });

  canvasEl.addEventListener('pointerleave', () => {
    if (hover.kind !== 'none') {
      hover = { kind: 'none' };
      canvasEl.style.cursor = 'default';
      redraw();
    }
  });

  canvasEl.addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
  });

  canvasEl.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 && ev.button !== 2) return;
    const { x, y } = getCanvasCoords(ev);
    const isTouchLike = ev.pointerType !== 'mouse';

    const scrollableClues =
      ev.button === 0 &&
      !layout.zoomPopover &&
      !layout.winModalRect &&
      layout.clueViewportRect !== null &&
      layout.clueMaxScrollY > 0 &&
      pointInRect(x, y, layout.clueViewportRect);

    // Defer touch taps (and clue-scroll gestures) until pointerup so lifting a finger
    // never dismisses a newly opened modal/keyboard or triggers accidental taps while scrolling.
    if (isTouchLike || scrollableClues) {
      activePointer = {
        pointerId: ev.pointerId,
        startX: x,
        startY: y,
        startScrollY: uiState.clueScrollY,
        scrollableClues,
        moved: false,
        button: ev.button,
        isTouchLike,
      };
      try {
        canvasEl.setPointerCapture(ev.pointerId);
      } catch {
        // Ignore if capture is unavailable
      }
      return;
    }

    handleActionAt(x, y, ev.button, false);
  });

  canvasEl.addEventListener('pointerup', (ev) => {
    if (!activePointer || activePointer.pointerId !== ev.pointerId) return;
    const gesture = activePointer;
    activePointer = null;
    if (!gesture.moved) {
      const { x, y } = getCanvasCoords(ev);
      handleActionAt(x, y, gesture.button, gesture.isTouchLike);
    }
  });

  canvasEl.addEventListener('pointercancel', (ev) => {
    if (activePointer && activePointer.pointerId === ev.pointerId) {
      activePointer = null;
    }
  });

  canvasEl.addEventListener(
    'wheel',
    (ev) => {
      if (!layout.clueViewportRect || layout.clueMaxScrollY <= 0) return;
      if (layout.zoomPopover) return;
      const { x, y } = getCanvasCoords(ev);
      if (!pointInRect(x, y, layout.clueViewportRect)) return;
      ev.preventDefault();
      uiState.clueScrollY = Math.max(
        0,
        Math.min(layout.clueMaxScrollY, uiState.clueScrollY + ev.deltaY * 0.6),
      );
      redraw();
      if (applyOnboardingStepState()) {
        redraw();
      }
    },
    { passive: false },
  );

  // Keyboard shortcuts
  window.addEventListener('keydown', (ev) => {
    if (seedDialog?.open || helpDialog?.open || welcomeDialog?.open) return;

    if (onboarding?.isActive()) {
      if (ev.key === 'Escape') {
        if (uiState.zoomedCell !== null) {
          uiState.zoomedCell = null;
          redraw();
          renderOnboardingCard();
        } else if (onboarding.getStep() === 'complete') {
          finishOnboarding(onboarding.hasReplaySnapshot() ? 'restore-previous' : 'play-tutorial');
        } else {
          exitOnboarding();
        }
        return;
      }
      const meta = ev.metaKey || ev.ctrlKey;
      const key = ev.key.toLowerCase();
      if (meta && (key === 'z' || key === 'y')) {
        ev.preventDefault();
        return;
      }
      if (!meta && !ev.altKey) {
        if (key === 'h' && onboarding.getStep() === 'hint-and-modes') handleButton('hint');
        else if (key === 'm') handleButton('mute');
        else if (key === '?') handleButton('help');
      }
      return;
    }

    if (ev.key === 'Escape') {
      if (uiState.zoomedCell !== null) {
        uiState.zoomedCell = null;
        redraw();
      }
      return;
    }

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
    let seedBackdropDown = false;
    seedForm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const parsed = Number.parseInt(seedInput.value, 10);
      if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 999999) {
        sound.uiClick();
        startNewGame(state.size, parsed);
        seedDialog.close();
      }
    });
    seedDialog.addEventListener('pointerdown', (ev) => {
      seedBackdropDown = ev.target === seedDialog;
    });
    seedDialog.addEventListener('click', (ev) => {
      if (seedBackdropDown && ev.target === seedDialog) seedDialog.close();
      seedBackdropDown = false;
    });
  }
  if (seedCancel && seedDialog) {
    seedCancel.addEventListener('click', () => {
      seedDialog.close();
    });
  }

  // Help dialog handler
  if (helpClose && helpDialog) {
    let helpBackdropDown = false;
    helpClose.addEventListener('click', () => {
      helpDialog.close();
    });
    helpDialog.addEventListener('pointerdown', (ev) => {
      helpBackdropDown = ev.target === helpDialog;
    });
    helpDialog.addEventListener('click', (ev) => {
      if (helpBackdropDown && ev.target === helpDialog) helpDialog.close();
      helpBackdropDown = false;
    });
  }
  helpReplayTutorial?.addEventListener('click', () => {
    sound.uiClick();
    startReplayTutorial();
  });

  // Welcome dialog & onboarding card handlers
  if (welcomeDialog) {
    let welcomeBackdropDown = false;
    welcomeDialog.addEventListener('cancel', () => skipWelcome());
    welcomeDialog.addEventListener('pointerdown', (ev) => {
      welcomeBackdropDown = ev.target === welcomeDialog;
    });
    welcomeDialog.addEventListener('click', (ev) => {
      if (welcomeBackdropDown && ev.target === welcomeDialog) skipWelcome();
      welcomeBackdropDown = false;
    });
  }
  welcomeSkip?.addEventListener('click', () => {
    sound.uiClick();
    skipWelcome();
  });
  welcomeStart?.addEventListener('click', () => {
    sound.uiClick();
    startFirstRunTutorial();
  });
  onboardingExit?.addEventListener('click', () => {
    sound.uiClick();
    exitOnboarding();
  });
  onboardingPrimary?.addEventListener('click', () => {
    if (!onboarding?.isActive()) return;
    sound.uiClick();
    if (onboarding.getStep() === 'read-clues' && onboarding.advanceFromReadClues()) {
      applyOnboardingStepState();
      redraw();
      renderOnboardingCard();
    } else if (onboarding.getStep() === 'complete') {
      finishOnboarding(onboarding.hasReplaySnapshot() ? 'restore-previous' : 'play-tutorial');
    }
  });
  onboardingSecondary?.addEventListener('click', () => {
    if (!onboarding?.isActive() || onboarding.getStep() !== 'complete') return;
    sound.uiClick();
    finishOnboarding('play-tutorial');
  });

  // 1-second timer tick
  window.setInterval(() => {
    if (
      document.hidden ||
      state.won ||
      seedDialog?.open ||
      helpDialog?.open ||
      welcomeDialog?.open ||
      isOnboardingActive()
    ) {
      return;
    }
    state.elapsedSeconds += 1;
    if (state.elapsedSeconds % 5 === 0) {
      persistState();
    }
    redraw();
  }, 1000);

  // Register WebMCP tools on document.modelContext (if supported by the browser)
  const cleanupWebMcp = registerElementaryWebMcpTools({
    getState: () => state,
    getBestTimes: () => bestTimes,
    startNewPuzzle: (size, seed) => {
      dismissOnboardingForExternalAction();
      startNewGame(size, seed);
    },
    randomSeed,
    syncUi: (sfx) => {
      dismissOnboardingForExternalAction();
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
  window.visualViewport?.addEventListener('resize', resize);
  resize();

  if (showWelcome && welcomeDialog) {
    try {
      welcomeDialog.showModal();
    } catch (err) {
      console.error('Failed to display welcome dialog:', err);
      skipWelcome();
    }
  }
}

init();

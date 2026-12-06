// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

import type { HistoryEntry, SerializedGameState } from '../engine/gameState.ts';
import type { BestTimes, ClickMode, GridSize } from '../engine/types.ts';

const STATE_KEY = 'elementary_v1_state';
const PREFS_KEY = 'elementary_v1_prefs';
const STATS_KEY = 'elementary_v1_stats';

export type OnboardingStatus = 'unseen' | 'completed' | 'skipped';

export interface UserPrefs {
  muted: boolean;
  clickMode: ClickMode;
  lastSize: GridSize;
  onboardingStatus: OnboardingStatus;
}

export const DEFAULT_PREFS: UserPrefs = {
  muted: false,
  clickMode: 'confirm',
  lastSize: 4,
  onboardingStatus: 'unseen',
};

function getSafeStorage(): Storage | null {
  try {
    const s = window.localStorage;
    if (s && typeof s.getItem === 'function' && typeof s.setItem === 'function') {
      return s;
    }
  } catch {
    // Storage unavailable (private mode / sandbox)
  }
  return null;
}

function isGridSize(v: unknown): v is GridSize {
  return v === 4 || v === 5 || v === 6;
}

function isOnboardingStatus(v: unknown): v is OnboardingStatus {
  return v === 'unseen' || v === 'completed' || v === 'skipped';
}

export function hasExistingPlayerData(): boolean {
  const storage = getSafeStorage();
  if (!storage) return false;
  try {
    return (
      storage.getItem(STATE_KEY) !== null ||
      storage.getItem(PREFS_KEY) !== null ||
      storage.getItem(STATS_KEY) !== null
    );
  } catch {
    return false;
  }
}

export function shouldShowFirstRunWelcome(prefs: UserPrefs): boolean {
  return prefs.onboardingStatus === 'unseen';
}

export function loadPrefs(): UserPrefs {
  const storage = getSafeStorage();
  if (!storage) return { ...DEFAULT_PREFS };
  try {
    const raw = storage.getItem(PREFS_KEY);
    if (raw === null) {
      return {
        ...DEFAULT_PREFS,
        onboardingStatus: hasExistingPlayerData() ? 'skipped' : 'unseen',
      };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...DEFAULT_PREFS, onboardingStatus: 'skipped' };
    }
    const obj = parsed as Record<string, unknown>;
    return {
      muted: typeof obj.muted === 'boolean' ? obj.muted : DEFAULT_PREFS.muted,
      clickMode:
        obj.clickMode === 'confirm' || obj.clickMode === 'eliminate'
          ? obj.clickMode
          : DEFAULT_PREFS.clickMode,
      lastSize: isGridSize(obj.lastSize) ? obj.lastSize : DEFAULT_PREFS.lastSize,
      onboardingStatus: isOnboardingStatus(obj.onboardingStatus)
        ? obj.onboardingStatus
        : 'skipped',
    };
  } catch {
    return {
      ...DEFAULT_PREFS,
      onboardingStatus: hasExistingPlayerData() ? 'skipped' : 'unseen',
    };
  }
}

export function savePrefs(prefs: UserPrefs): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota errors
  }
}

export function loadBestTimes(): BestTimes {
  const storage = getSafeStorage();
  if (!storage) return {};
  try {
    const raw = storage.getItem(STATS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const obj = parsed as Record<string, unknown>;
    const out: BestTimes = {};
    for (const sz of [4, 5, 6] as const) {
      const val = obj[String(sz)];
      if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
        out[sz] = Math.floor(val);
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function recordBestTime(size: GridSize, seconds: number): BestTimes {
  const times = loadBestTimes();
  const prev = times[size];
  if (prev === undefined || seconds < prev) {
    times[size] = Math.floor(seconds);
    const storage = getSafeStorage();
    if (storage) {
      try {
        storage.setItem(STATS_KEY, JSON.stringify(times));
      } catch {
        // Ignore
      }
    }
  }
  return times;
}

export function saveGameState(state: SerializedGameState): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore
  }
}

function parseValidBoard(raw: unknown, size: GridSize): number[][] | null {
  if (!Array.isArray(raw) || raw.length !== size) return null;
  const maxMask = (1 << size) - 1;
  const board: number[][] = [];
  for (const row of raw) {
    if (!Array.isArray(row) || row.length !== size) return null;
    const cleanRow: number[] = [];
    for (const cell of row) {
      if (typeof cell !== 'number' || !Number.isInteger(cell) || cell < 1 || cell > maxMask) {
        return null;
      }
      cleanRow.push(cell);
    }
    board.push(cleanRow);
  }
  return board;
}

export function loadGameState(): SerializedGameState | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(STATE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as Record<string, unknown>;

    if (obj.version !== 1) return null;
    if (!isGridSize(obj.size)) return null;
    if (typeof obj.seed !== 'number' || !Number.isInteger(obj.seed)) return null;

    const board = parseValidBoard(obj.board, obj.size);
    if (!board) return null;

    const hiddenClueIds = Array.isArray(obj.hiddenClueIds)
      ? obj.hiddenClueIds.filter((x): x is number => typeof x === 'number' && Number.isInteger(x))
      : [];

    const undoStack: HistoryEntry[] = [];
    if (Array.isArray(obj.undoStack)) {
      for (const item of obj.undoStack.slice(-60)) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const entryBoard = parseValidBoard(rec.board, obj.size);
        if (!entryBoard) continue;
        const entryHidden = Array.isArray(rec.hiddenClueIds)
          ? rec.hiddenClueIds.filter((x): x is number => typeof x === 'number' && Number.isInteger(x))
          : [];
        undoStack.push({ board: entryBoard, hiddenClueIds: entryHidden });
      }
    }

    const elapsedSeconds =
      typeof obj.elapsedSeconds === 'number' && Number.isFinite(obj.elapsedSeconds)
        ? Math.max(0, Math.floor(obj.elapsedSeconds))
        : 0;

    const hintsUsed =
      typeof obj.hintsUsed === 'number' && Number.isFinite(obj.hintsUsed)
        ? Math.max(0, Math.floor(obj.hintsUsed))
        : 0;

    return {
      version: 1,
      size: obj.size,
      seed: obj.seed,
      board,
      hiddenClueIds,
      undoStack,
      elapsedSeconds,
      hintsUsed,
      won: Boolean(obj.won),
    };
  } catch {
    return null;
  }
}

// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PREFS,
  hasExistingPlayerData,
  loadPrefs,
  savePrefs,
  shouldShowFirstRunWelcome,
  type UserPrefs,
} from './persistence.ts';

function stubMemoryStorage(initial: Record<string, string> = {}): Map<string, string> {
  const store = new Map<string, string>(Object.entries(initial));
  const storage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
  vi.stubGlobal('window', { localStorage: storage });
  return store;
}

describe('persistence & onboarding migration', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defaults brand-new visitors to 4x4 with unseen onboarding status', () => {
    stubMemoryStorage();
    expect(hasExistingPlayerData()).toBe(false);
    const prefs = loadPrefs();
    expect(prefs).toEqual({
      muted: false,
      clickMode: 'confirm',
      lastSize: 4,
      onboardingStatus: 'unseen',
    });
    expect(DEFAULT_PREFS.lastSize).toBe(4);
    expect(shouldShowFirstRunWelcome(prefs)).toBe(true);
  });

  it('detects returning players with state or stats only and skips welcome', () => {
    stubMemoryStorage({ elementary_v1_state: '{"version":1}' });
    expect(hasExistingPlayerData()).toBe(true);
    const stateOnlyPrefs = loadPrefs();
    expect(stateOnlyPrefs.onboardingStatus).toBe('skipped');
    expect(shouldShowFirstRunWelcome(stateOnlyPrefs)).toBe(false);

    stubMemoryStorage({ elementary_v1_stats: '{"4":50}' });
    expect(hasExistingPlayerData()).toBe(true);
    const statsOnlyPrefs = loadPrefs();
    expect(statsOnlyPrefs.onboardingStatus).toBe('skipped');
    expect(shouldShowFirstRunWelcome(statsOnlyPrefs)).toBe(false);
  });

  it('migrates legacy prefs without onboardingStatus while preserving lastSize', () => {
    stubMemoryStorage({
      elementary_v1_prefs: JSON.stringify({
        muted: true,
        clickMode: 'eliminate',
        lastSize: 6,
      }),
    });
    const prefs = loadPrefs();
    expect(prefs).toEqual({
      muted: true,
      clickMode: 'eliminate',
      lastSize: 6,
      onboardingStatus: 'skipped',
    });
    expect(shouldShowFirstRunWelcome(prefs)).toBe(false);
  });

  it('persists explicit onboardingStatus values across savePrefs and loadPrefs', () => {
    stubMemoryStorage();
    for (const status of ['completed', 'skipped', 'unseen'] as const) {
      const next: UserPrefs = {
        muted: false,
        clickMode: 'confirm',
        lastSize: 5,
        onboardingStatus: status,
      };
      savePrefs(next);
      expect(loadPrefs()).toEqual(next);
      expect(shouldShowFirstRunWelcome(loadPrefs())).toBe(status === 'unseen');
    }
  });

  it('treats malformed or non-object prefs JSON as returning player with skipped status', () => {
    for (const raw of ['{not-json', '[]', '"hello"', 'null']) {
      stubMemoryStorage({ elementary_v1_prefs: raw });
      const prefs = loadPrefs();
      expect(prefs.onboardingStatus).toBe('skipped');
      expect(shouldShowFirstRunWelcome(prefs)).toBe(false);
    }
  });

  it('handles unavailable or throwing localStorage without throwing', () => {
    vi.stubGlobal('window', {
      get localStorage() {
        throw new Error('SecurityError');
      },
    });
    expect(hasExistingPlayerData()).toBe(false);
    const prefs = loadPrefs();
    expect(prefs).toEqual(DEFAULT_PREFS);
    expect(() => savePrefs(prefs)).not.toThrow();

    vi.stubGlobal('window', {});
    expect(hasExistingPlayerData()).toBe(false);
    expect(loadPrefs()).toEqual(DEFAULT_PREFS);
  });
});

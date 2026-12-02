// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { GameState } from '../engine/gameState.ts';
import type { BestTimes, GridSize } from '../engine/types.ts';
import { registerElementaryWebMcpTools, type ElementaryWebMcpHost } from './tools.ts';

interface CapturedRegistration {
  tool: WebMCP.ModelContextTool;
  options?: WebMCP.ModelContextRegisterToolOptions;
}

describe('WebMCP tools', () => {
  let captured: Map<string, CapturedRegistration>;
  let state: GameState;
  let bestTimes: BestTimes;
  let syncSpy: Mock<ElementaryWebMcpHost['syncUi']>;
  let cleanup: () => void;

  beforeEach(() => {
    captured = new Map();
    state = GameState.fromSeed(6, 4242);
    bestTimes = { 4: 48, 6: 310 };
    syncSpy = vi.fn<ElementaryWebMcpHost['syncUi']>();

    const mockModelContext = {
      registerTool: vi.fn(
        async (
          tool: WebMCP.ModelContextTool,
          options?: WebMCP.ModelContextRegisterToolOptions,
        ) => {
          captured.set(tool.name, { tool, options });
        },
      ),
    };

    vi.stubGlobal('document', { modelContext: mockModelContext });

    const host: ElementaryWebMcpHost = {
      getState: () => state,
      getBestTimes: () => bestTimes,
      startNewPuzzle: (size: GridSize, seed: number) => {
        state = GameState.fromSeed(size, seed);
      },
      randomSeed: () => 77777,
      syncUi: syncSpy,
    };

    cleanup = registerElementaryWebMcpTools(host);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  async function callTool(
    name: string,
    args: Record<string, unknown> = {},
  ): Promise<Record<string, unknown>> {
    const entry = captured.get(name);
    if (!entry) throw new Error(`Tool ${name} not registered`);
    const controller = new AbortController();
    const res = await entry.tool.execute(args, { signal: controller.signal });
    return res as Record<string, unknown>;
  }

  it('registers all 8 tools within character budgets and with AbortSignal', () => {
    expect(captured.size).toBe(8);
    for (const [name, { tool, options }] of captured.entries()) {
      expect(name.length).toBeLessThanOrEqual(30);
      expect(tool.description.length).toBeLessThanOrEqual(500);
      expect(options?.signal).toBeInstanceOf(AbortSignal);
      expect(options?.signal?.aborted).toBe(false);
    }

    // Read-only annotations strictly opt-in
    expect(captured.get('get_game_state')?.tool.annotations).toEqual({ readOnlyHint: true });
    expect(captured.get('list_clues')?.tool.annotations).toEqual({ readOnlyHint: true });
    expect(captured.get('apply_board_moves')?.tool.annotations).toBeUndefined();
    expect(captured.get('start_puzzle')?.tool.annotations).toBeUndefined();

    // Cleanup aborts the registration signal
    cleanup();
    for (const { options } of captured.values()) {
      expect(options?.signal?.aborted).toBe(true);
    }
  });

  it('keeps get_game_state and list_clues payloads under the 1,500-char budget even on 6x6', async () => {
    const summary = await callTool('get_game_state');
    expect(JSON.stringify(summary).length).toBeLessThanOrEqual(1500);
    expect(summary.size).toBe(6);
    expect(summary.seed).toBe(4242);

    const withBoard = await callTool('get_game_state', { include_board: true });
    expect(JSON.stringify(withBoard).length).toBeLessThanOrEqual(1500);

    const clues = await callTool('list_clues', { status: 'all', page: 1, page_size: 10 });
    expect(JSON.stringify(clues).length).toBeLessThanOrEqual(1500);
    expect(clues.page).toBe(1);
    expect(Array.isArray(clues.clues)).toBe(true);
  });

  it('applies batched board moves and rejects ambiguous item names with actionable error', async () => {
    const ambiguous = await callTool('apply_board_moves', {
      moves: [{ action: 'eliminate', item: 'house', column: 1 }],
    });
    expect(ambiguous.code).toBe('AMBIGUOUS_ITEM');
    expect(ambiguous.retryable).toBe(true);

    const ok = await callTool('apply_board_moves', {
      moves: [
        { action: 'eliminate', item: 'Apple', column: 1 },
        { action: 'confirm', item: 'Detective', column: 2 },
      ],
    });
    expect(ok.applied_count).toBe(2);
    expect(syncSpy).toHaveBeenCalled();

    const undone = await callTool('step_history', { direction: 'undo', steps: 2 });
    expect(undone.steps_applied).toBe(2);
  });

  it('toggles clue visibility and surfaces explainable hints', async () => {
    const listed = await callTool('list_clues', { status: 'active' });
    const firstClueId = (listed.clues as { clue_id: number }[])[0]!.clue_id;

    const hid = await callTool('set_clues_visibility', {
      clue_ids: [firstClueId],
      hidden: true,
    });
    expect(hid.updated_count).toBe(1);
    expect(hid.hidden_clues).toBe(1);

    const hint = await callTool('request_hint');
    expect(typeof hint.explanation).toBe('string');
    expect(hint.hints_used).toBe(1);
  });

  it('protects in-progress board work on start_puzzle unless discard_progress is true', async () => {
    // Make one move so the board has in-progress work
    await callTool('apply_board_moves', {
      moves: [{ action: 'eliminate', item: 'Apple', column: 1 }],
    });

    const blocked = await callTool('start_puzzle', {
      action: 'load_seed',
      size: 5,
      seed: 1337,
    });
    expect(blocked.code).toBe('UNSAVED_PROGRESS');
    expect(state.puzzle.seed).toBe(4242);

    const allowed = await callTool('start_puzzle', {
      action: 'load_seed',
      size: 5,
      seed: 1337,
      discard_progress: true,
    });
    expect(allowed.size).toBe(5);
    expect(allowed.seed).toBe(1337);
    expect(state.size).toBe(5);
    expect(state.puzzle.seed).toBe(1337);
  });
});

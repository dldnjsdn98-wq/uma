// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/preact';
import type { PreciseOutcome } from '@uma/domain/lineage-search';
import type { PlannerRequest } from '@uma/workers/planner';
import type { PlannerCtx } from './context.ts';

interface Call {
  index: number;
  signal: AbortSignal;
  onProgress: (e: unknown) => void;
  finish: () => void;
}
const calls: Call[] = [];
vi.mock('@uma/workers/planner', () => ({
  plannerBatch: (_: unknown, args: { index: number }, opts: Omit<Call, 'index' | 'finish'>) =>
    new Promise<void>((finish) => void calls.push({ index: args.index, ...opts, finish })),
}));
const { useRebuild } = await import('./use-rebuild.ts');

beforeEach(() => void (calls.length = 0));
afterEach(cleanup);

const ctx = {
  data: {},
  state: { base: null },
  editDraft: [],
  worker: { version: 'v', data: () => ({}) },
} as unknown as PlannerCtx;
const request = { runnerId: '1', draft: [] } as unknown as PlannerRequest;
const outcome = (total: number) =>
  ({ alternatives: [{ objective: { total } }] }) as unknown as PreciseOutcome;
const result = (cardId: string) => ({
  kind: 'result',
  cardId,
  outcome: outcome(1),
  checked: 1,
  total: 2,
});
const settle = (fn: () => void) =>
  act(async () => {
    fn();
    await Promise.resolve();
  });

describe('이 후보로 재설계: 이어서 실행(D280)', () => {
  it('다시 실행하면 앞 실행을 멈추고, 앞 실행의 늦은 결과는 섞지 않는다', async () => {
    const { result: hook } = renderHook(() => useRebuild(ctx, request, 1));
    await settle(() => void hook.current.run(['a'], 1000));
    await settle(() => void hook.current.run(['b'], 1000));
    expect(calls[0]!.signal.aborted).toBe(true);
    await settle(() => calls[0]!.onProgress(result('a')));
    expect([...hook.current.results.keys()]).toEqual([]);
    await settle(() => calls[0]!.finish());
    expect(hook.current.running).toBe(true);
    await settle(() => calls[1]!.onProgress(result('b')));
    await settle(() => calls[1]!.finish());
    expect([...hook.current.results.keys()]).toEqual(['b']);
    expect(hook.current.running).toBe(false);
  });

  it('다른 칸으로 옮긴 뒤에 온 앞 칸의 결과는 버린다', async () => {
    const { result: hook, rerender } = renderHook(
      ({ index }: { index: number }) => useRebuild(ctx, request, index),
      { initialProps: { index: 1 } },
    );
    await settle(() => void hook.current.run(['a'], 1000));
    await settle(() => rerender({ index: 2 }));
    await settle(() => calls[0]!.onProgress(result('a')));
    expect([...hook.current.results.keys()]).toEqual([]);
    expect(hook.current.running).toBe(false);
  });

  it('[계산 중단]을 누르면 그때까지의 결과를 남기고 끝난다', async () => {
    const { result: hook } = renderHook(() => useRebuild(ctx, request, 1));
    await settle(() => void hook.current.run(['a', 'b'], 1000));
    await settle(() => calls[0]!.onProgress(result('a')));
    await settle(() => hook.current.stop());
    await settle(() => calls[0]!.finish());
    expect([...hook.current.results.keys()]).toEqual(['a']);
    expect(hook.current.running).toBe(false);
  });
});

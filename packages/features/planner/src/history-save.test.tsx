// @vitest-environment jsdom
/** 되돌리기 이력과 성공 알림은 저장이 된 뒤에만 바뀐다(D461, D462) */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/preact';
import { buildAffinityIndex } from '@uma/domain/affinity';
import { evaluateTree } from '@uma/domain/lineage';
import { initRuntime, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { toast } from '@uma/ui';
import {
  forgetOriginal,
  history,
  plannerState,
  redo,
  rememberOriginal,
  setSettings,
  undo,
} from './actions.ts';
import type { PlannerCtx } from './context.ts';
import planner from './index.ts';
import { TreeWorkspace } from './Tree.tsx';

const platform = { kind: 'web', has: () => false } as unknown as Parameters<
  typeof initRuntime
>[0]['platform'];
let stop = () => {};
/** 앞으로 실패할 저장 횟수 */
let failures = 0;
const backend = createMemoryBackend();
beforeAll(async () => {
  const put = backend.put.bind(backend);
  backend.put = async (...args) => {
    // 저장은 늦게 끝난다: 연달아 누르면 앞의 저장이 끝나기 전이다
    await new Promise((r) => setTimeout(r, 2));
    if (failures > 0) {
      failures--;
      throw new Error('disk');
    }
    return put(...args);
  };
  initRuntime({ storage: createStorage(backend), platform });
  ({ stop } = await startFeatures([planner]));
  await plannerState.reload();
});
afterAll(() => stop());

const settle = (fn: () => unknown) =>
  act(async () => {
    fn();
    await new Promise((r) => setTimeout(r, 60));
  });
const setWeight = (skill: number) => setSettings((s) => ({ weights: { ...s.weights, skill } }));
const weight = () => plannerState.value.value.settings.weights.skill;
const messages = () => toast.visible.value.map((t) => t.message);

beforeEach(async () => {
  failures = 0;
  await setWeight(0);
  history.clear();
});
afterEach(() => {
  cleanup();
  forgetOriginal();
  toast.clear();
});

describe('처음으로의 알림(D461)', () => {
  const press = async () => {
    rememberOriginal();
    await setWeight(1);
    const { draft } = plannerState.value.value;
    const card = () => undefined;
    const ctx = {
      data: { affinityFile: { meta: { sources: [] } } },
      state: plannerState.value.value,
      inputs: { output: 'middle' },
      card,
      isOwned: () => true,
      individual: () => undefined,
      affinity: buildAffinityIndex({ items: [] }),
      evaluation: evaluateTree(draft, {
        card,
        isOwned: () => true,
        race: { surface: 'turf', distance: 2400, pace: '2' },
      }),
      draft,
      editDraft: draft,
      previewing: false,
    } as unknown as PlannerCtx;
    const noop = () => undefined;
    render(<TreeWorkspace ctx={ctx} onOpen={noop} onImage={noop} onSlots={noop} />);
    return () => settle(() => screen.getByRole('button', { name: '처음으로' }).click());
  };

  it('저장하지 못하면 돌아갔다고 하지 않는다', async () => {
    const reset = await press();
    failures = 1;
    await reset();
    expect(messages()).toEqual(['저장하지 못했어요']);
    expect(weight()).toBe(1);
  });

  it('저장하면 돌아갔다고 알린다', async () => {
    const reset = await press();
    await reset();
    expect(messages()).toEqual(['처음 입력으로 돌아갔어요']);
    expect(weight()).toBe(0);
  });
});

describe('저장하지 못한 편집의 이력(D462)', () => {
  it('편집을 저장하지 못하면 이력에 남기지 않고, 다시 실행할 것도 그대로다', async () => {
    await setWeight(1);
    await settle(undo);
    failures = 1;
    expect(await setWeight(2)).toBe(false);
    expect(history.canUndo.value).toBe(false);
    await settle(redo);
    expect(weight()).toBe(1);
  });

  it('되돌리기를 저장하지 못하면 다시 누를 수 있다', async () => {
    await setWeight(1);
    failures = 1;
    await settle(undo);
    expect(weight()).toBe(1);
    expect([history.canUndo.value, history.canRedo.value]).toEqual([true, false]);
    await settle(undo);
    expect(weight()).toBe(0);
  });

  it('다시 실행을 저장하지 못하면 다시 누를 수 있다', async () => {
    await setWeight(1);
    await settle(undo);
    failures = 1;
    await settle(redo);
    expect(weight()).toBe(0);
    expect([history.canUndo.value, history.canRedo.value]).toEqual([false, true]);
    await settle(redo);
    expect(weight()).toBe(1);
  });

  it('겹친 편집 가운데 앞의 것만 실패하면, 되돌려도 실패한 값이 나오지 않는다', async () => {
    failures = 1;
    await settle(() => {
      void setWeight(1);
      void setSettings({ mode: 'fast' });
    });
    expect([weight(), plannerState.value.value.settings.mode]).toEqual([0, 'fast']);
    await settle(undo);
    expect([weight(), plannerState.value.value.settings.mode]).toEqual([0, 'precise']);
  });
});

describe('연달아 누를 때의 순서(D462)', () => {
  const edits = async () => {
    for (const n of [1, 2, 3]) await setWeight(n);
  };

  it('되돌리기를 이어 누르면 하나씩 돌아가고, 다시 실행도 같은 순서로 온다', async () => {
    await edits();
    await settle(() => (undo(), undo()));
    expect(weight()).toBe(1);
    await settle(() => (redo(), redo()));
    expect(weight()).toBe(3);
    await settle(() => (undo(), redo(), undo(), undo()));
    expect(weight()).toBe(1);
  });

  it('이어 누른 것 가운데 하나가 실패하면 그 한 칸만 덜 간다', async () => {
    await edits();
    failures = 1;
    await settle(() => (undo(), undo()));
    expect(weight()).toBe(2);
    await settle(redo);
    expect(weight()).toBe(3);
  });

  it('편집 바로 뒤에 누르면 그 편집을 되돌린다', async () => {
    await setWeight(1);
    await settle(() => (void setWeight(2), undo()));
    expect(weight()).toBe(1);
    await settle(redo);
    expect(weight()).toBe(2);
  });

  it('되돌리기 바로 뒤의 편집은 되돌린 값에 더하고, 다시 실행할 것을 비운다', async () => {
    await edits();
    await settle(() => {
      undo();
      void setSettings((s) => ({ weights: { ...s.weights, skill: s.weights.skill + 0.5 } }));
    });
    expect(weight()).toBe(2.5);
    expect(history.canRedo.value).toBe(false);
    await settle(undo);
    expect(weight()).toBe(2);
    await settle(undo);
    expect(weight()).toBe(1);
  });

  it('되돌리기 뒤에 편집이 밀려 있으면, 그사이의 새 편집도 맨 뒤에 한다', async () => {
    await edits();
    await settle(async () => {
      undo();
      const first = setWeight(4);
      void setWeight(4.5);
      // 첫 편집이 저장된 때 두 번째 편집은 아직 끝나지 않았다
      await first;
      void setWeight(5);
    });
    expect(weight()).toBe(5);
    await settle(undo);
    expect(weight()).toBe(4.5);
  });

  it('방금 한 편집이 저장되지 않으면, 이어 누른 되돌리기가 앞의 편집까지 되돌리지 않는다', async () => {
    await setWeight(1);
    failures = 1;
    await settle(() => (void setWeight(2), undo()));
    expect(weight()).toBe(1);
    // 실패를 본 뒤에 누르면 앞의 편집을 되돌린다
    await settle(undo);
    expect(weight()).toBe(0);
  });

  it('되돌리기가 저장되지 않으면, 이어 누른 다시 실행이 다른 것을 다시 하지 않는다', async () => {
    await edits();
    await settle(undo);
    failures = 1;
    await settle(() => (undo(), redo()));
    expect(weight()).toBe(2);
  });
});

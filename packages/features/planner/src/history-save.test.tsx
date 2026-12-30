// @vitest-environment jsdom
/** 성공 알림은 저장이 된 뒤에만 뜬다(D461) */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/preact';
import { buildAffinityIndex } from '@uma/domain/affinity';
import { evaluateTree } from '@uma/domain/lineage';
import { initRuntime, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { toast } from '@uma/ui';
import { forgetOriginal, history, plannerState, rememberOriginal, setSettings } from './actions.ts';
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

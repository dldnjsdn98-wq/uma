// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { initRuntime, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { toast } from '@uma/ui';
import { plannerState } from './actions.ts';
import type { PlannerCtx } from './context.ts';
import planner from './index.ts';
import { SlotsDialog } from './SlotsDialog.tsx';
import { plannerStore } from './store.ts';

const platform = { kind: 'web', has: () => false } as unknown as Parameters<
  typeof initRuntime
>[0]['platform'];
let stop = () => {};
let broken = false;
/** 있으면 저장소 쓰기가 이것을 기다린다 */
let slow: Promise<void> | null = null;
const backend = createMemoryBackend();
beforeAll(async () => {
  const put = backend.put.bind(backend);
  backend.put = (...args) =>
    broken ? Promise.reject(new Error('disk')) : Promise.resolve(slow).then(() => put(...args));
  initRuntime({ storage: createStorage(backend), platform });
  ({ stop } = await startFeatures([planner]));
  await plannerState.reload();
});
afterAll(() => stop());
afterEach(() => {
  cleanup();
  toast.clear();
});

function Page() {
  const ctx = { state: plannerState.value.value } as unknown as PlannerCtx;
  return <SlotsDialog ctx={ctx} open onClose={() => undefined} />;
}
const settle = (fn: () => void) =>
  act(async () => {
    fn();
    await new Promise((r) => setTimeout(r, 0));
  });
const name = () => screen.getByLabelText<HTMLInputElement>('이름');
// fireEvent와 달리 click()은 꺼진 버튼에서 실제 누름처럼 아무 일도 하지 않는다
const save = () => settle(() => screen.getByRole('button', { name: '저장' }).click());

it('슬롯을 저장하지 못하면 이름을 남기고 저장됐다고 하지 않는다(D279)', async () => {
  broken = true;
  render(<Page />);
  const messages = () => toast.visible.value.map((t) => t.message);
  await settle(() => fireEvent.input(name(), { target: { value: '내 슬롯' } }));
  await save();
  expect(messages()).toEqual(['저장하지 못했어요']);
  expect(name().value).toBe('내 슬롯');
  broken = false;
  await save();
  expect(messages()).toContain('가계도를 저장했어요');
  expect(name().value).toBe('');
  expect(plannerState.value.value.slots.map((s) => s.name)).toEqual(['내 슬롯']);
});

it('저장을 기다리는 동안 두 번 눌러도 한 번만 저장하고, 이어 친 이름은 남는다', async () => {
  await plannerState.set({ ...plannerState.value.value, slots: [] });
  render(<Page />);
  await settle(() => fireEvent.input(name(), { target: { value: 'A' } }));
  let release = () => {};
  slow = new Promise((r) => (release = r));
  await save();
  await save();
  await settle(() => fireEvent.input(name(), { target: { value: 'B' } }));
  slow = null;
  await settle(() => release());
  expect(plannerState.value.value.slots.map((s) => s.name)).toEqual(['A']);
  expect(name().value).toBe('B');
});

describe('저장 슬롯 50개(D329)', () => {
  const FULL = '저장은 50개까지예요. 안 쓰는 것을 지워 주세요';
  const slots = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      id: `s${i}`,
      name: `슬롯 ${i}`,
      created: '2026-12-25T00:00:00.000Z',
      draft: [],
      settings: plannerState.value.value.settings,
    }));
  /** 같은 저장소를 쓰는 다른 탭 */
  const otherTab = async () => {
    const storage = createStorage(backend);
    await storage.register([plannerStore]);
    return storage.single(plannerStore);
  };
  const stored = async () => (await otherTab()).get();
  const messages = () => toast.visible.value.map((t) => t.message);
  const typeName = () => settle(() => fireEvent.input(name(), { target: { value: '새 슬롯' } }));

  it('가득 차 있으면 저장하지 않고 알린다. 이미 저장된 것과 입력은 남는다', async () => {
    await plannerState.set({ ...plannerState.value.value, slots: slots(50) });
    render(<Page />);
    await typeName();
    await save();
    expect(messages()).toEqual([FULL]);
    expect(name().value).toBe('새 슬롯');
    expect((await stored()).slots).toEqual(slots(50));
  });

  it('화면이 모르는 사이 다른 탭이 채웠어도 지우지 않는다', async () => {
    await plannerState.set({ ...plannerState.value.value, slots: slots(49) });
    render(<Page />);
    await typeName();
    await (await otherTab()).update((s) => ({ ...s, slots: slots(50) }));
    await save();
    expect(messages()).toEqual([FULL]);
    expect(name().value).toBe('새 슬롯');
    expect((await stored()).slots.map((s) => s.id)).toEqual(slots(50).map((s) => s.id));
    // 무엇이 채웠는지 화면에도 보인다
    expect(plannerState.value.value.slots).toHaveLength(50);
  });

  it('화면에는 가득 차 보여도 다른 탭이 하나 지웠으면 저장한다', async () => {
    await plannerState.set({ ...plannerState.value.value, slots: slots(50) });
    render(<Page />);
    await typeName();
    await (await otherTab()).update((s) => ({ ...s, slots: slots(49) }));
    await save();
    expect(messages()).toEqual(['가계도를 저장했어요']);
    expect((await stored()).slots.map((s) => s.name)).toEqual([
      '새 슬롯',
      ...slots(49).map((s) => s.name),
    ]);
  });

  it('49개면 50번째를 저장한다', async () => {
    await plannerState.set({ ...plannerState.value.value, slots: slots(49) });
    render(<Page />);
    await typeName();
    await save();
    expect(messages()).toEqual(['가계도를 저장했어요']);
    expect((await stored()).slots).toHaveLength(50);
  });
});

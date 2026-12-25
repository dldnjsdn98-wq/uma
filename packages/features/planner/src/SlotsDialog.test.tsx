// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { initRuntime, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { toast } from '@uma/ui';
import { plannerState } from './actions.ts';
import type { PlannerCtx } from './context.ts';
import planner from './index.ts';
import { SlotsDialog } from './SlotsDialog.tsx';

const platform = { kind: 'web', has: () => false } as unknown as Parameters<
  typeof initRuntime
>[0]['platform'];
let stop = () => {};
let broken = false;
/** 있으면 저장소 쓰기가 이것을 기다린다 */
let slow: Promise<void> | null = null;
beforeAll(async () => {
  const backend = createMemoryBackend();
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
  expect(messages()).toContain('저장됨');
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

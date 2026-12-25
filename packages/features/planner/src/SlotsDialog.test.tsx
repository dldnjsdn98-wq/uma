// @vitest-environment jsdom
import { afterAll, beforeAll, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/preact';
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
let broken = true;
beforeAll(async () => {
  const backend = createMemoryBackend();
  const put = backend.put.bind(backend);
  backend.put = (...args) => (broken ? Promise.reject(new Error('disk')) : put(...args));
  initRuntime({ storage: createStorage(backend), platform });
  ({ stop } = await startFeatures([planner]));
  await plannerState.reload();
});
afterAll(() => stop());

function Page() {
  const ctx = { state: plannerState.value.value } as unknown as PlannerCtx;
  return <SlotsDialog ctx={ctx} open onClose={() => undefined} />;
}
const settle = (fn: () => void) =>
  act(async () => {
    fn();
    await new Promise((r) => setTimeout(r, 0));
  });

it('슬롯을 저장하지 못하면 이름을 남기고 저장됐다고 하지 않는다(D279)', async () => {
  render(<Page />);
  const name = () => screen.getByLabelText<HTMLInputElement>('이름');
  const save = () => settle(() => fireEvent.click(screen.getByRole('button', { name: '저장' })));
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

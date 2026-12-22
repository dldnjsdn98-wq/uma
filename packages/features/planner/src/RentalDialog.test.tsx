// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { initRuntime, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { plannerState } from './actions.ts';
import type { PlannerCtx } from './context.ts';
import planner from './index.ts';
import { RentalDialog } from './RentalDialog.tsx';
import type { SavedRental } from './store.ts';

const platform = { kind: 'web', has: () => false } as unknown as Parameters<
  typeof initRuntime
>[0]['platform'];
let stop = () => {};
beforeAll(async () => {
  initRuntime({ storage: createStorage(createMemoryBackend()), platform });
  ({ stop } = await startFeatures([planner]));
  await plannerState.reload();
});
afterAll(() => stop());
afterEach(cleanup);

const card = { id: '100101', characterId: '1001', nameJa: '', display: { label: '스페셜 위크' } };
const saved: SavedRental = {
  id: 'r1',
  name: '저장한 이력',
  record: {
    position: 2,
    confirmed: false,
    cards: [card.id, '', '', '', '', '', ''],
    factors: Array.from({ length: 7 }, () => ({ type: 'middle' as const, stars: 3 })),
    skills: [['가속', '회복'], [], [], [], [], [], []],
  },
};

/** 저장 상태가 바뀌면 다시 그린다(실제 페이지와 같은 흐름) */
function Page() {
  const ctx = {
    cards: [card],
    card: (id: string) => (id === card.id ? card : undefined),
    state: plannerState.value.value,
  } as unknown as PlannerCtx;
  return <RentalDialog ctx={ctx} open onClose={() => undefined} />;
}
const open = async () => {
  await plannerState.set({ ...plannerState.value.value, rentals: [structuredClone(saved)] });
  render(<Page />);
};
const settle = (fn: () => void) =>
  act(async () => {
    fn();
    await new Promise((r) => setTimeout(r, 0));
  });
const skills = (k = 0) => screen.getAllByLabelText<HTMLInputElement>('확인한 스킬(쉼표)')[k]!;
/** 한 글자씩 친다: 글자마다 지금 칸에 보이는 값 뒤에 붙인다 */
const type = async (el: () => HTMLInputElement, text: string) => {
  for (const ch of text)
    await settle(() => fireEvent.input(el(), { target: { value: el().value + ch } }));
};
const choose = (value: string) =>
  settle(() =>
    fireEvent.change(screen.getByLabelText('대여 이력', { selector: 'select' }), {
      target: { value },
    }),
  );
const save = () => settle(() => fireEvent.click(screen.getByRole('button', { name: '저장' })));

describe('대여 이력의 확인한 스킬', () => {
  it('쉼표를 직접 쳐서 여러 개를 넣는다(#209)', async () => {
    await open();
    await choose('r1');
    await type(() => skills(1), '가속, 회복');
    expect(skills(1).value).toBe('가속, 회복');
    await save();
    expect(plannerState.value.value.rentals[0]!.record.skills[1]).toEqual(['가속', '회복']);
  });

  it('저장할 때 빈 항목과 앞뒤 공백을 뺀다', async () => {
    await open();
    await choose('r1');
    await type(() => skills(2), ' 가속,, 회복 , ');
    await save();
    expect(plannerState.value.value.rentals[0]!.record.skills[2]).toEqual(['가속', '회복']);
  });

  it('저장하면 칸이 저장된 값으로 바뀐다(20개까지)', async () => {
    await open();
    await choose('r1');
    const names = Array.from({ length: 21 }, (_, i) => `스킬${i + 1}`);
    await settle(() => fireEvent.input(skills(1), { target: { value: names.join(',') } }));
    await save();
    expect(plannerState.value.value.rentals[0]!.record.skills[1]).toEqual(names.slice(0, 20));
    expect(skills(1).value).toBe(names.slice(0, 20).join(', '));
  });

  it('저장한 이력을 열면 쉼표로 이어 보이고, 새 이력을 고르면 비운다', async () => {
    await open();
    await choose('r1');
    expect(skills().value).toBe('가속, 회복');
    await choose('');
    expect(skills().value).toBe('');
  });
});

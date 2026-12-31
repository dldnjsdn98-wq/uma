// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { initRuntime, startFeatures } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { toast } from '@uma/ui';
import { plannerState } from './actions.ts';
import type { PlannerCtx } from './context.ts';
import planner from './index.ts';
import { RentalDialog } from './RentalDialog.tsx';
import { plannerStore, type SavedRental } from './store.ts';

const platform = { kind: 'web', has: () => false } as unknown as Parameters<
  typeof initRuntime
>[0]['platform'];
let stop = () => {};
/** 켜 두면 저장소 쓰기가 실패한다 */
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
  broken = false;
  cleanup();
  toast.clear();
});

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

describe('대여 이력 저장 실패(D279)', () => {
  const name = () => screen.getByLabelText<HTMLInputElement>('이름');
  const fill = async () => {
    await settle(() => fireEvent.input(name(), { target: { value: '새 이력' } }));
    await settle(() => fireEvent.input(skills(1), { target: { value: '가속' } }));
    await settle(() =>
      fireEvent.click(screen.getByLabelText('7개체 이력 확인함', { selector: 'input' })),
    );
    // 본체를 고른다
    const picker = screen.getByRole('combobox', { name: '대여 본체' });
    await settle(() => fireEvent.focus(picker));
    await settle(() => fireEvent.input(picker, { target: { value: '스페셜' } }));
    await settle(() => fireEvent.click(screen.getByText('스페셜 위크')));
  };
  const messages = () => toast.visible.value.map((t) => t.message);
  const kept = () => {
    expect(name().value).toBe('새 이력');
    expect(skills(1).value).toBe('가속');
    expect(messages()).not.toContain('대여 이력을 저장했어요');
  };
  const start = async (rentals: SavedRental[]) => {
    await plannerState.set({ ...plannerState.value.value, rentals });
    render(<Page />);
    await fill();
  };

  it('저장소에 쓰지 못하면 입력을 남기고 성공이라고 하지 않는다', async () => {
    await start([]);
    broken = true;
    await save();
    kept();
    expect(messages()).toEqual(['저장하지 못했어요']);
    // 다시 누르면 같은 입력이 저장된다
    broken = false;
    await save();
    expect(messages()).toContain('대여 이력을 저장했어요');
    expect(plannerState.value.value.rentals.map((r) => r.name)).toEqual(['새 이력']);
    expect(name().value).toBe('새 이력');
  });

  it('50개가 차 있으면 이유를 알리고 입력을 남긴다', async () => {
    await start(Array.from({ length: 50 }, (_, i) => ({ ...structuredClone(saved), id: `r${i}` })));
    await save();
    kept();
    expect(messages()).toEqual(['대여 이력은 50개까지예요. 안 쓰는 이력을 지워 주세요']);
    expect(plannerState.value.value.rentals).toHaveLength(50);
  });

  describe('저장을 기다리는 동안', () => {
    let release = () => {};
    const hold = () => void (slow = new Promise((r) => (release = r)));
    const finish = async () => {
      slow = null;
      await settle(() => release());
    };

    it('새 이력에서 이어 고친 내용을 지우지 않는다', async () => {
      await start([]);
      hold();
      await save();
      await settle(() => fireEvent.input(name(), { target: { value: '새 이력 2' } }));
      await settle(() => fireEvent.input(skills(2), { target: { value: '회복' } }));
      await finish();
      expect([name().value, skills(1).value, skills(2).value]).toEqual([
        '새 이력 2',
        '가속',
        '회복',
      ]);
      // 다시 저장하면 새로 만들지 않고 같은 이력을 고친다
      await save();
      const { rentals } = plannerState.value.value;
      expect(rentals.map((r) => r.name)).toEqual(['새 이력 2']);
      expect(rentals[0]!.record.skills[2]).toEqual(['회복']);
    });

    it('다른 이력을 고르면 그 이력에 머문다', async () => {
      await start([structuredClone(saved)]);
      hold();
      await save();
      await choose('r1');
      await finish();
      expect(name().value).toBe('저장한 이력');
      expect(plannerState.value.value.rentals).toHaveLength(2);
    });
  });

  it('이름을 비우고 저장하면 붙은 이름이 보인다', async () => {
    await start([]);
    await settle(() => fireEvent.input(name(), { target: { value: '' } }));
    await save();
    expect(name().value).toBe('대여 이력 1');
  });

  it('화면이 모르는 사이 다른 탭이 50개를 채웠어도 이유를 알리고 입력을 남긴다(D329)', async () => {
    const many = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ ...structuredClone(saved), id: `r${i}` }));
    await start(many(49));
    const storage = createStorage(backend);
    await storage.register([plannerStore]);
    const otherTab = storage.single(plannerStore);
    await otherTab.update((s) => ({ ...s, rentals: many(50) }));
    await save();
    kept();
    expect(messages()).toEqual(['대여 이력은 50개까지예요. 안 쓰는 이력을 지워 주세요']);
    expect((await otherTab.get()).rentals.map((r) => r.id)).toEqual(many(50).map((r) => r.id));
  });

  it('지우지 못하면 고른 이력을 그대로 둔다', async () => {
    await open();
    await choose('r1');
    broken = true;
    await settle(() => fireEvent.click(screen.getByRole('button', { name: '삭제' })));
    expect(name().value).toBe('저장한 이력');
    expect(plannerState.value.value.rentals).toHaveLength(1);
  });
});

describe('고른 의상 보기와 비우기', () => {
  const row = (name = '대여 본체') => within(screen.getByRole('group', { name }));
  const label = '스페셜 위크';
  const pick = async (name: string) => {
    const box = row(name).getByRole('combobox', { name });
    await settle(() => fireEvent.mouseDown(box));
    await settle(() => row(name).getByRole('option', { name: label }).click());
  };

  it('의상을 고르면 그 사람 묶음에만 이름이 보인다', async () => {
    await open();
    expect(screen.queryByText(label)).toBeNull();
    await pick('조부모 1-1');
    expect(row('조부모 1-1').getByText(label)).toBeTruthy();
    expect(screen.getAllByText(label)).toHaveLength(1);
  });

  it('저장한 이력을 불러오면 이름이 보이고, 새 이력을 고르면 사라진다', async () => {
    await open();
    await choose('r1');
    expect(row().getByText(label)).toBeTruthy();
    await choose('');
    expect(screen.queryByText(label)).toBeNull();
  });

  it('비우고 저장하면 저장된 값도 빈다. 적인자와 스킬은 그대로다', async () => {
    const full = structuredClone(saved);
    full.record.cards[3] = card.id;
    full.record.skills[3] = ['직선'];
    await plannerState.set({ ...plannerState.value.value, rentals: [full] });
    render(<Page />);
    await choose('r1');
    const name = '조부모 1-1';
    await settle(() =>
      row(name)
        .getByRole('button', { name: `${label} 빼기` })
        .click(),
    );
    expect(row(name).queryByText(label)).toBeNull();
    await save();
    expect(plannerState.value.value.rentals[0]!.record).toEqual({
      ...full.record,
      cards: saved.record.cards,
    });
  });

  it('필수인 대여 본체를 비우고 저장하면 이유를 알리고 저장된 값은 그대로다', async () => {
    await open();
    await choose('r1');
    await settle(() =>
      row()
        .getByRole('button', { name: `${label} 빼기` })
        .click(),
    );
    await save();
    expect(toast.visible.value.map((t) => t.message)).toEqual(['대여 본체를 골라 주세요']);
    expect(plannerState.value.value.rentals[0]!.record.cards[0]).toBe(card.id);
  });

  it('목록에 없는 의상은 id로 보이고 비울 수 있다', async () => {
    const gone = structuredClone(saved);
    gone.record.cards[0] = '999999';
    await plannerState.set({ ...plannerState.value.value, rentals: [gone] });
    render(<Page />);
    await choose('r1');
    await settle(() => row().getByRole('button', { name: '999999 빼기' }).click());
    expect(screen.queryByText('999999')).toBeNull();
  });
});

describe('개체 한 줄의 묶음과 읽는 순서', () => {
  it('일곱 명이 각각 이름 붙은 묶음이고, 의상 → 적인자 → 별 → 스킬 순서다', async () => {
    await open();
    const rows = [
      '대여 본체',
      '본체 부모 1',
      '본체 부모 2',
      '조부모 1-1',
      '조부모 1-2',
      '조부모 2-1',
      '조부모 2-2',
    ];
    for (const row of rows) {
      const group = screen.getByRole('group', { name: row });
      const names = [...group.querySelectorAll('input, select')].map((e) =>
        e.getAttribute('aria-label'),
      );
      expect(names).toEqual([row, '남길 적인자', '별', '확인한 스킬(쉼표)']);
    }
  });
});

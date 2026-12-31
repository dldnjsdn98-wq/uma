// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import type { Signal } from '@preact/signals';
import type { DeckSlotView } from './deck-view.ts';

const setAcquired = vi.fn();
const linkParent = vi.fn();
vi.mock('./overlay-state.ts', async () => {
  const { signal } = await import('@preact/signals');
  const row = (skillId: string, name: string, extra: object = {}) => ({
    skillId,
    name,
    source: 'hint',
    hintLv: 0,
    acquired: false,
    manual: false,
    grade: null,
    important: false,
    ...extra,
  });
  const slots: DeckSlotView[] = [
    { ref: { kind: 'trainee' }, id: null, rows: [], linked: null },
    {
      ref: { kind: 'support', index: 0 },
      id: '30001',
      rows: [
        row('200762', '외장 탱크', { hintLv: 2, important: true, grade: 'core' }),
        row('200012', '좋은 출발', { acquired: true, manual: true, source: 'event' }),
      ] as DeckSlotView['rows'],
      linked: null,
    },
    { ref: { kind: 'parent', index: 0 }, id: '100201', rows: null, linked: null },
    { ref: { kind: 'parent', index: 1 }, id: '100401', rows: null, linked: null },
  ];
  return { deckSlots: signal(slots) };
});
vi.mock('./state.ts', () => ({ setAcquired, linkParent }));
vi.mock('@uma/feature-factors/selectors', async () => {
  const { signal } = await import('@preact/signals');
  const ind = (id: string, name: string, cardId: string, day: string) => ({
    id,
    name,
    cardId,
    updatedAt: `2026-12-${day}T00:00:00Z`,
    factors: [{ name: '스피드', stars: 3, colorCategory: 'stat' }],
  });
  const list = [
    ind('ind-1', '다른 개체', '100999', '05'),
    ind('ind-2', '같은 카드 개체', '100201', '01'),
    ind('ind-3', '옛 개체', '100401', '02'),
    ind('ind-4', '새 개체', '100401', '09'),
  ];
  return {
    factorIndividuals: { list: signal(list), byId: (id: string) => list.find((x) => x.id === id) },
  };
});
vi.mock('./data.ts', () => ({
  names: { card: (id: string) => `카드${id}`, support: (id: string) => `서포트${id}` },
}));

const { solidDate } = await import('./model.ts');
const { DeckSkillRow } = await import('./DeckSkills.tsx');
const { deckSlots } = (await import('./overlay-state.ts')) as unknown as {
  deckSlots: Signal<DeckSlotView[]>;
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('덱 줄(TRN-09)', () => {
  it('서포트를 누르면 스킬 목록: 힌트 Lv·목표 등급, 체크하면 획득 직접 지정', () => {
    render(<DeckSkillRow />);
    fireEvent.click(screen.getByRole('button', { name: '서포트30001' }));
    expect(screen.getByText('Lv2')).toBeTruthy();
    expect(screen.getByText('핵심')).toBeTruthy();
    const boxes = screen.getAllByRole('checkbox') as HTMLInputElement[];
    expect(boxes.map((b) => b.checked)).toEqual([false, true]);
    fireEvent.click(boxes[0]!);
    expect(setAcquired).toHaveBeenCalledWith('200762', true);
  });

  it('부모: 같은 카드의 개체가 하나면 이름이 적힌 버튼 한 번으로 연결한다', () => {
    render(<DeckSkillRow />);
    fireEvent.click(screen.getByRole('button', { name: '카드100201' }));
    expect(screen.getByText('인자 정보 없음')).toBeTruthy();
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(linkParent).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '같은 카드 개체 연결' }));
    expect(linkParent).toHaveBeenCalledWith(0, 'ind-2');
  });

  it('부모: 같은 카드의 개체가 여럿이면 최근 것부터 한 목록으로, 누르면 바로 연결한다', () => {
    render(<DeckSkillRow />);
    fireEvent.click(screen.getByRole('button', { name: '카드100401' }));
    const list = screen.getByRole('list', { name: '같은 카드의 개체' });
    const buttons = within(list).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['새 개체 연결', '옛 개체 연결']);
    expect(list.textContent).toContain(`스피드 ★★★ · ${solidDate('2026-12-09')}`);
    fireEvent.click(buttons[1]!);
    expect(linkParent).toHaveBeenCalledWith(1, 'ind-3');
  });

  it('부모: 못 읽은 칸도 눌러 개체를 고르면 바로 연결한다. 다른 부모 칸의 개체는 빼고 최근 것부터', () => {
    const before = deckSlots.value;
    deckSlots.value = before.map((x) =>
      x.ref.kind !== 'parent'
        ? x
        : x.ref.index === 0
          ? { ...x, id: null }
          : { ...x, linked: 'ind-4', rows: [] },
    );
    render(<DeckSkillRow />);
    fireEvent.click(screen.getByRole('button', { name: '부모 1번' }));
    const options = screen.getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual([
      expect.stringContaining('다른 개체'),
      expect.stringContaining('옛 개체'),
      expect.stringContaining('같은 카드 개체'),
    ]);
    fireEvent.click(options[0]!);
    expect(linkParent).toHaveBeenCalledWith(0, 'ind-1');
    deckSlots.value = before;
  });

  it('빈 칸은 누를 수 없다', () => {
    render(<DeckSkillRow />);
    expect(screen.queryByRole('button', { name: '육성마' })).toBeNull();
  });
});

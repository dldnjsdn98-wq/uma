// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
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
  ];
  return { deckSlots: signal(slots) };
});
vi.mock('./state.ts', () => ({ setAcquired, linkParent }));
vi.mock('@uma/feature-factors/selectors', async () => {
  const { signal } = await import('@preact/signals');
  const list = [
    { id: 'ind-1', name: '다른 개체', cardId: '100999' },
    { id: 'ind-2', name: '같은 카드 개체', cardId: '100201' },
  ];
  return {
    factorIndividuals: { list: signal(list), byId: (id: string) => list.find((x) => x.id === id) },
  };
});
vi.mock('./data.ts', () => ({
  names: { card: (id: string) => `카드${id}`, support: (id: string) => `서포트${id}` },
}));

const { DeckSkillRow } = await import('./DeckSkills.tsx');

afterEach(cleanup);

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

  it('부모: 연결이 없으면 "인자 정보 없음"과 연결만, 같은 카드 개체가 먼저', () => {
    render(<DeckSkillRow />);
    fireEvent.click(screen.getByRole('button', { name: '카드100201' }));
    expect(screen.getByText('인자 정보 없음')).toBeTruthy();
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    const select = screen.getByLabelText('인자 평가 개체') as HTMLSelectElement;
    expect([...select.options].map((o) => o.value)).toEqual(['', 'ind-2', 'ind-1']);
    fireEvent.change(select, { target: { value: 'ind-2' } });
    fireEvent.click(screen.getByRole('button', { name: '연결' }));
    expect(linkParent).toHaveBeenCalledWith(0, 'ind-2');
  });

  it('빈 칸은 누를 수 없다', () => {
    render(<DeckSkillRow />);
    expect(screen.queryByRole('button', { name: '육성마' })).toBeNull();
  });
});

// @vitest-environment jsdom
/** 가진 스킬의 수만큼 강해지는 카드의 한 줄과, 본육성 덱에서 나올 수 있는 핵심 스킬 수 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/preact';
import type { SupportSkillBonus } from '@uma/schema/data';

const loadSkillDetails = vi.hoisted(() => vi.fn());
vi.mock('./data.ts', async (original) => ({ ...(await original<object>()), loadSkillDetails }));
import { ctxOf, data } from './fixture.test-util.ts';
import { MainTab } from './MainTab.tsx';
import { computeDesign } from './model.ts';
import { SlotDrawer } from './SlotDrawer.tsx';
import { DEFAULT_DECK_STATE, setSlot } from './store.ts';

/** 30001은 스킬 1, 30002는 2, 30003은 3을 준다. 목표에서 1·3은 핵심, 2는 있으면 좋음 */
const bonus: SupportSkillBonus = {
  supportId: '30001',
  skill: 'speed',
  maxSkills: 3,
  unlockLevel: 30,
  bonus: { kind: 'wit', perSkill: 1, max: 3 },
};
const speed = (id: string) => [
  id,
  { id, groups: [{ effects: [{ type: 27, value: 1500, target: null }] }] },
];
beforeEach(() => {
  loadSkillDetails.mockReset().mockResolvedValue(new Map(['1', '2', '3'].map(speed) as never));
});
afterEach(cleanup);

const LINE = '속도 스킬을 3개까지 배울수록 지능 보너스가 올라요';
const context = (mainDeck: (string | null)[]) => {
  const ctx = ctxOf({ ...DEFAULT_DECK_STATE, mainDeck });
  return { ...ctx, data: { ...data, skillBonus: new Map([['30001', bonus]]) } };
};
const deckOf = (...ids: string[]) =>
  ids.reduce((deck, id, i) => setSlot(deck, i, id), [...DEFAULT_DECK_STATE.mainDeck]);

describe('본육성 덱', () => {
  it('그런 카드의 칸에 한 줄과 필수·핵심 개수를 보인다', async () => {
    render(<MainTab ctx={context(deckOf('30001', '30002', '30003'))} />);
    expect(screen.getAllByText(LINE)).toHaveLength(1);
    // 2는 핵심이 아니라 세지 않는다
    expect(await screen.findByText('나올 수 있는 핵심 속도 스킬 2개')).toBeTruthy();
  });
  it('그런 카드가 없으면 스킬 상세를 읽지 않는다', () => {
    render(<MainTab ctx={context(deckOf('30002'))} />);
    expect(screen.queryByText(LINE)).toBeNull();
    expect(loadSkillDetails).not.toHaveBeenCalled();
  });
  it('스킬 상세를 못 읽으면 수만 보이지 않는다', async () => {
    loadSkillDetails.mockRejectedValue(new Error('끊김'));
    render(<MainTab ctx={context(deckOf('30001'))} />);
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByText(LINE)).toBeTruthy();
    expect(screen.queryByText(/나올 수 있는 핵심/)).toBeNull();
  });
});

describe('인자작 덱', () => {
  it('카드 상세에 한 줄만 두고, 추천은 그대로다', () => {
    const ctx = context(DEFAULT_DECK_STATE.mainDeck);
    const design = computeDesign(ctx);
    const plain = computeDesign({ ...ctx, data });
    expect(design.slots).toEqual(plain.slots);
    const props = { ctx, design, onClose: () => {} };
    const { rerender } = render(<SlotDrawer {...props} cardId="30001" />);
    expect(screen.getByText(LINE)).toBeTruthy();
    expect(screen.queryByText(/나올 수 있는 핵심/)).toBeNull();
    rerender(<SlotDrawer {...props} cardId="30002" />);
    expect(screen.queryByText(LINE)).toBeNull();
  });
});

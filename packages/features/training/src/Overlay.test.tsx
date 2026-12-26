// @vitest-environment jsdom
/** 오버레이·버블 패널의 구역 접기(TRN-05). 값은 지어낸 것이다 */
import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { m } from './messages.ts';
import { OverlayView } from './Overlay.tsx';
import type { OverlaySnapshot } from './overlay-model.ts';

afterEach(cleanup);

const full: OverlaySnapshot = {
  v: 1,
  live: 'on',
  turn: null,
  event: {
    title: '지어낸 이벤트',
    choices: [{ label: '위', effects: ['체력 +5'], important: false }],
  },
  hints: [{ name: '받은 스킬', lv: 1, important: false, uncertain: false }],
  missing: [
    {
      name: '못 받은 스킬',
      cards: ['카드 A'],
      ways: ['training'],
      gone: false,
      planned: false,
      important: false,
    },
  ],
  missed: [{ name: '놓친 것', sure: false, left: [] }],
  remaining: [
    { label: '카드 A', remaining: 2, total: 3, important: 0 },
    { label: '카드 B', remaining: 1, total: 3, important: 0 },
  ],
  deck: [{ kind: 'support', label: '카드 칸', skills: [] }],
  attribution: null,
};
const view = (snap: OverlaySnapshot) => <OverlayView snap={snap} clickThrough={false} />;
const head = (name: string) => screen.getByRole('button', { name });
const isOpen = (name: string) => head(name).getAttribute('aria-expanded') === 'true';

it('지금 볼 것은 펼치고, 나머지는 접은 채 제목에 건수를 보인다', () => {
  render(view(full));
  expect(screen.getByText('지어낸 이벤트')).toBeTruthy();
  expect(screen.getByText(/받은 스킬 Lv1/)).toBeTruthy();
  // 남은 이벤트는 카드 수가 아니라 이벤트 수다. 놓친 것이 확실하지 않으면 제목도 그렇게 적는다
  for (const name of [
    `${m.planned.maybeMissed} 1`,
    `${m.missing.title} 1`,
    `${m.tabs.events} 3`,
    `${m.deckSkills.row} 1`,
  ])
    expect(isOpen(name), name).toBe(false);
  for (const text of ['못 받은 스킬', '놓친 것', '카드 A', '카드 칸'])
    expect(screen.queryByText(text), text).toBeNull();
});

it('펼친 구역은 값이 바뀌어도, 잠깐 없어졌다 다시 나와도 펼친 채다', () => {
  const { rerender } = render(view(full));
  fireEvent.click(head(`${m.tabs.events} 3`));
  expect(screen.getByText('카드 A')).toBeTruthy();
  rerender(view({ ...full, remaining: [{ ...full.remaining[0]!, remaining: 1 }] }));
  expect(isOpen(`${m.tabs.events} 1`)).toBe(true);
  rerender(view({ ...full, remaining: [] }));
  rerender(view(full));
  expect(isOpen(`${m.tabs.events} 3`)).toBe(true);
  // 다른 구역은 그대로 접혀 있고, 다시 접을 수 있다
  expect(isOpen(`${m.deckSkills.row} 1`)).toBe(false);
  fireEvent.click(head(`${m.tabs.events} 3`));
  expect(screen.queryByText('카드 A')).toBeNull();
});

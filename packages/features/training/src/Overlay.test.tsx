// @vitest-environment jsdom
/** 오버레이·버블 패널의 구역 접기(TRN-05). 값은 지어낸 것이다 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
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

it('제안(T19b)은 이벤트 선택지 아래에 나오고, 단추는 같은 이름으로 앱에 알린다', () => {
  const onAction = vi.fn();
  const snap: OverlaySnapshot = {
    ...full,
    deckOffer: { kind: 'near', changed: 1, unread: 0 },
    result: {
      trainee: '지어낸 육성마',
      people: ['a:1', 'b:1'].map((id) => ({
        id,
        heads: [{ name: '스피드', stars: 3, color: 'blue' as const }],
        whites: 4,
      })),
      dropped: 2,
    },
  };
  const { rerender } = render(<OverlayView snap={snap} clickThrough={false} onAction={onAction} />);
  const offer = screen.getByRole('region', { name: m.match.title });
  const event = screen.getByText('지어낸 이벤트');
  expect(event.compareDocumentPosition(offer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  vi.useFakeTimers();
  // 이어서 누른 것은 0.7초 동안 받지 않는다(D382)
  const press = (name: string, i = 0) => {
    fireEvent.click(screen.getAllByRole('button', { name })[i]!);
    act(() => void vi.advanceTimersByTime(700));
  };
  press(m.match.load);
  press(m.offer.close(m.match.title));
  press(m.factors.send, 1);
  press(m.offer.close(m.factors.title));
  vi.useRealTimers();
  expect(onAction.mock.calls.flat()).toEqual([
    'deck-load',
    'deck-close',
    'result-send:b:1',
    'result-close',
  ]);
  expect(screen.getByText(m.factors.several)).toBeTruthy();
  rerender(
    <OverlayView
      snap={{ ...snap, result: { ...snap.result!, state: 'sent' } }}
      clickThrough={false}
      onAction={onAction}
    />,
  );
  expect(screen.getByText(m.factors.done)).toBeTruthy();
  expect(screen.queryByRole('button', { name: m.factors.send })).toBeNull();
  // 앱으로 보내는 길이 없으면 누를 수 없는 제안을 보이지 않는다
  rerender(<OverlayView snap={snap} clickThrough={false} />);
  expect(screen.queryByRole('region', { name: m.match.title })).toBeNull();
});

it('화면을 읽지 못하는 까닭 한 줄(T19b): 읽은 값은 그대로 두고, 다시 연결할 일이면 [앱 열기]', () => {
  const onOpenApp = vi.fn();
  const show = (trouble: 'away' | 'ended') => (
    <OverlayView snap={{ ...full, trouble }} clickThrough={false} onOpenApp={onOpenApp} />
  );
  const { rerender } = render(show('away'));
  expect(screen.getByText(m.trouble.away)).toBeTruthy();
  expect(screen.getByText('지어낸 이벤트')).toBeTruthy();
  expect(screen.queryByRole('button', { name: m.openApp })).toBeNull();
  rerender(show('ended'));
  expect(screen.getByText(m.trouble.ended)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: m.openApp }));
  expect(onOpenApp).toHaveBeenCalled();
});

it('힌트가 여섯 개를 넘으면 몇 개 더 있는지 보이고 펼 수 있다(D376)', () => {
  const hints = Array.from({ length: 9 }, (_, i) => ({
    name: `힌트 ${i + 1}`,
    lv: 1,
    important: false,
    uncertain: false,
  }));
  render(view({ ...full, hints }));
  expect(screen.queryByText(/힌트 7 Lv1/)).toBeNull();
  fireEvent.click(head(m.hints.more(3)));
  expect(screen.getByText(/힌트 9 Lv1/)).toBeTruthy();
  fireEvent.click(head(m.missing.less));
  expect(screen.queryByText(/힌트 7 Lv1/)).toBeNull();
  cleanup();
  render(view({ ...full, hints: hints.slice(0, 6) }));
  expect(screen.queryByRole('button', { name: /^외 / })).toBeNull();
});

it('짐작한 턴은 괄호와 까닭을 함께 보인다(D373)', () => {
  const turn = {
    label: '(주니어 4월 후반)',
    stats: [150, 126, 112, 83, 133],
    skillPt: 120,
    mood: null,
    energy: null,
    turnsLeft: null,
    guessed: true as const,
  };
  render(view({ ...full, turn }));
  expect(screen.getByText('(주니어 4월 후반)')).toBeTruthy();
  expect(screen.getByText(m.guessed)).toBeTruthy();
});

describe('제안을 빠르게 두 번 누름(D382)', () => {
  const offers = (over: Partial<OverlaySnapshot>): OverlaySnapshot => ({ ...full, ...over });
  const past = (kind: 'ask' | 'used') => ({ kind, entries: 12, purpose: 'main' as const });
  const show = (snap: OverlaySnapshot, onAction: (t: string) => void) => (
    <OverlayView snap={snap} clickThrough={false} onAction={onAction} />
  );
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('지난 출주표: 쓰기 단추가 잠깐 남고, [되돌리기]는 닫기 옆이다', () => {
    const onAction = vi.fn();
    const { rerender } = render(show(offers({ pastOffer: past('ask') }), onAction));
    const slot = head(m.past.use);
    fireEvent.click(slot);
    rerender(show(offers({ pastOffer: past('used') }), onAction));
    expect(slot.isConnected).toBe(true);
    fireEvent.click(slot);
    expect(onAction.mock.calls).toEqual([['past-use']]);
    wait(700);
    expect(slot.isConnected).toBe(false);
    const undo = head(m.match.undo);
    expect(undo.closest('.training-offer__head')).toBeTruthy();
    fireEvent.click(undo);
    expect(onAction).toHaveBeenLastCalledWith('past-undo');
  });

  it('선택지 불러오기: 카드가 사라진 자리로 지난 출주표의 단추가 바로 올라오지 않는다', () => {
    const onAction = vi.fn();
    const near = { kind: 'near' as const, changed: 1, unread: 0 };
    const { rerender } = render(show(offers({ deckOffer: near }), onAction));
    fireEvent.click(head(m.match.load));
    rerender(show(offers({ pastOffer: past('ask') }), onAction));
    expect(screen.queryByRole('button', { name: m.past.use })).toBeNull();
    wait(700);
    fireEvent.click(head(m.past.use));
    expect(onAction.mock.calls).toEqual([['deck-load'], ['past-use']]);
  });

  it('닫기: 카드는 바로 사라지고, 이어서 누른 것이 다음 카드를 닫지 않는다', () => {
    const onAction = vi.fn();
    const near = { kind: 'near' as const, changed: 1, unread: 0 };
    const { rerender } = render(show(offers({ deckOffer: near }), onAction));
    fireEvent.click(head(m.offer.close(m.match.title)));
    rerender(show(offers({ pastOffer: past('ask') }), onAction));
    fireEvent.click(head(m.offer.close(m.past.title)));
    expect(onAction.mock.calls).toEqual([['deck-close']]);
    wait(700);
    fireEvent.click(head(m.offer.close(m.past.title)));
    expect(onAction).toHaveBeenLastCalledWith('past-close');
  });
});

it('추천이 없는 까닭은 선택지 위에 한 줄로 보인다(TRN-15)', () => {
  const event = { ...full.event!, noAdvice: '선택지 차이가 작아요' };
  render(view({ ...full, event }));
  expect(screen.getByText(`${m.choice.none.title}: 선택지 차이가 작아요`)).toBeTruthy();
  cleanup();
  render(view(full));
  expect(screen.queryByText(new RegExp(m.choice.none.title))).toBeNull();
});

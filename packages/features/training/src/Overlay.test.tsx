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

it('지금 볼 것은 펼치고, 나머지는 접은 채 이름 옆에 건수를 보인다', () => {
  render(view(full));
  expect(screen.getByText('지어낸 이벤트')).toBeTruthy();
  // 남은 이벤트는 카드 수가 아니라 이벤트 수다. 놓친 것이 확실하지 않으면 제목도 그렇게 적는다
  for (const name of [
    `${m.now.hints} 1개`,
    `${m.planned.maybeMissed} 1개`,
    `${m.missing.title} 1개`,
    `${m.tabs.events} 3개`,
    `${m.deckSkills.row} 1개`,
  ])
    expect(isOpen(name), name).toBe(false);
  for (const text of ['못 받은 스킬', '놓친 것', '카드 A', '카드 칸', /받은 스킬 Lv1/])
    expect(screen.queryByText(text), String(text)).toBeNull();
  fireEvent.click(head(`${m.now.hints} 1개`));
  expect(screen.getByText(/받은 스킬 Lv1/)).toBeTruthy();
});

it('펼친 구역은 값이 바뀌어도, 잠깐 없어졌다 다시 나와도 펼친 채다', () => {
  const { rerender } = render(view(full));
  fireEvent.click(head(`${m.tabs.events} 3개`));
  expect(screen.getByText('카드 A')).toBeTruthy();
  rerender(view({ ...full, remaining: [{ ...full.remaining[0]!, remaining: 1 }] }));
  expect(isOpen(`${m.tabs.events} 1개`)).toBe(true);
  rerender(view({ ...full, remaining: [] }));
  rerender(view(full));
  expect(isOpen(`${m.tabs.events} 3개`)).toBe(true);
  // 다른 구역은 그대로 접혀 있고, 다시 접을 수 있다
  expect(isOpen(`${m.deckSkills.row} 1개`)).toBe(false);
  fireEvent.click(head(`${m.tabs.events} 3개`));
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
  fireEvent.click(head(`${m.now.hints} 9개`));
  expect(screen.getByText(/힌트 1 Lv1/)).toBeTruthy();
  expect(screen.queryByText(/힌트 7 Lv1/)).toBeNull();
  fireEvent.click(head(m.hints.more(3)));
  expect(screen.getByText(/힌트 9 Lv1/)).toBeTruthy();
  fireEvent.click(head(m.missing.less));
  expect(screen.queryByText(/힌트 7 Lv1/)).toBeNull();
  cleanup();
  render(view({ ...full, hints: hints.slice(0, 6) }));
  fireEvent.click(head(`${m.now.hints} 6개`));
  expect(screen.getByText(/힌트 6 Lv1/)).toBeTruthy();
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
  expect(screen.getByText('(주니어 4월 후반), 120 Pt')).toBeTruthy();
  expect(screen.getByText(m.guessed)).toBeTruthy();
});

it('배운 뒤 다시 읽지 못한 스킬 Pt는 괄호와 까닭을 함께 보인다(D483)', () => {
  const turn = {
    label: '클래식 10월 전반',
    stats: [150, 126, 112, 83, 133],
    skillPt: 305,
    mood: null,
    energy: null,
    turnsLeft: null,
  };
  const { rerender } = render(view({ ...full, turn: { ...turn, ptSpent: true as const } }));
  expect(screen.getByText(/^클래식 10월 전반, \(305\)\s?Pt$/)).toBeTruthy();
  expect(screen.getByText(m.carried.spentHelp)).toBeTruthy();
  rerender(view({ ...full, turn }));
  expect(screen.getByText(/^클래식 10월 전반, 305\s?Pt$/)).toBeTruthy();
  expect(screen.queryByText(m.carried.spentHelp)).toBeNull();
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

describe('맨 위에는 급한 것 하나만 큰 제목으로 둔다(T30)', () => {
  const pick = {
    kind: 'training' as const,
    role: 'pick' as const,
    icon: 'target' as const,
    title: '스피드',
    scope: '눌러 본 2개 중 · 지능도 눌러 보기',
    reason: '우정 훈련 2명, 스탯이 평소보다 더 올라요',
    help: '자세한 까닭',
    say: {
      title: '스피드 훈련이 좋아요',
      seen: '눌러 본 훈련 2개 중에서 골랐어요',
      more: '지능도 눌러 보세요',
    },
  };
  const alt = {
    ...pick,
    kind: 'race' as const,
    role: 'alt' as const,
    title: '레이스',
    reason: '목표까지 팬 3,752명 모자라요',
    say: { title: '레이스도 괜찮아요' },
  };
  const buy = {
    kind: 'buy-skills' as const,
    icon: 'coins' as const,
    title: '스킬 구입 확인',
    reason: '232 Pt로 충동 외 1개',
    help: '힌트를 받은 핵심 스킬이에요',
    say: { title: m.advice.buySkills.row, value: '2개' },
  };
  const snap: OverlaySnapshot = {
    v: 1,
    live: 'on',
    turn: {
      label: '주니어 9월 전반',
      stats: [297, 276, 177, 188, 190],
      skillPt: 232,
      mood: '호조',
      energy: 70,
      turnsLeft: 9,
    },
    event: null,
    hints: [],
    remaining: [],
    attribution: null,
    advice: [pick, alt, buy],
    gains: [44, 0, 5, null, 0],
  };
  const titles = () => screen.queryAllByRole('heading', { level: 1 }).map((h) => h.textContent);

  it('추천 문장, 까닭, 스탯, 대안, 행 순서이고 상태는 말하지 않는다', () => {
    const { container } = render(view(snap));
    expect(titles()).toEqual(['스피드 훈련이 좋아요']);
    const text = container.textContent!;
    const order = [
      '주니어 9월 전반, 232\u00a0Pt, 호조',
      '스피드 훈련이 좋아요',
      pick.reason,
      '지능도 눌러 보세요',
      '297',
      '레이스도 괜찮아요',
      alt.reason,
      m.advice.buySkills.row,
    ].map((x) => text.indexOf(x));
    expect(order.every((x) => x >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(text).not.toContain(m.live.on);
    fireEvent.click(head(`${m.advice.buySkills.row} 2개`));
    expect(screen.getByText(buy.reason)).toBeTruthy();
  });

  it('오르는 스탯에만 오르는 양을 붙인다. 못 읽은 칸은 비워 둔다', () => {
    render(view(snap));
    const cells = [...screen.getByLabelText(m.turn, { selector: 'dl' }).children];
    expect(cells.map((c) => c.textContent)).toEqual([
      '스피드297 +44',
      '스태미나276',
      '파워177 +5',
      '근성188',
      '지능190',
    ]);
    expect(cells.map((c) => !!c.querySelector('.uma-strong'))).toEqual([
      true,
      false,
      true,
      false,
      false,
    ]);
  });

  it('화면을 못 읽음, 이벤트, 계승, 덱을 묻는 카드가 추천보다 먼저다', () => {
    const inherit = { pick: 0 as const, title: '후보 1', reason: '까닭', help: '', rows: [] };
    const event = full.event;
    const { rerender } = render(view({ ...snap, trouble: 'stalled', inherit }));
    expect(titles()).toEqual([m.trouble.stalled]);
    rerender(view({ ...snap, inherit }));
    expect(titles()).toEqual(['후보 1이 좋아요']);
    // 이벤트 때는 선택지가 바로 보이게 큰 제목을 쓰지 않는다
    rerender(view({ ...snap, event, trouble: 'stalled' }));
    expect(titles()).toEqual([]);
    const late = screen.getByText(m.trouble.stalled);
    const choice = screen.getByText('위');
    expect(choice.compareDocumentPosition(late) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const ask = {
      ...snap,
      joinOffer: { kind: 'ask' as const, decks: [{ id: 'a', name: '덱', cards: [] }] },
    };
    rerender(<OverlayView snap={ask} clickThrough={false} onAction={() => {}} />);
    expect(titles()).toEqual(['덱으로\n이어 갈까요?']);
    // 더 급한 것이 위에 있으면 큰 제목은 그것 하나다
    rerender(
      <OverlayView
        snap={{ ...ask, trouble: 'stalled' }}
        clickThrough={false}
        onAction={() => {}}
      />,
    );
    expect(titles()).toEqual([m.trouble.stalled]);
    const card = screen.getByRole('region', { name: m.join.title });
    const advice = screen.getByText('스피드 훈련이 좋아요');
    expect(card.compareDocumentPosition(advice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // 묻는 카드를 보이지 못하는 곳이면 추천이 맨 위다
    rerender(view(ask));
    expect(titles()).toEqual(['스피드 훈련이 좋아요']);
  });

  it('묻는 카드의 단추를 두 번 눌러도 다른 것에 닿지 않는다(D382)', () => {
    vi.useFakeTimers();
    const onAction = vi.fn();
    const show = (joinOffer: OverlaySnapshot['joinOffer']) => (
      <OverlayView
        snap={{ ...snap, joinOffer } as never}
        clickThrough={false}
        onAction={onAction}
      />
    );
    const { rerender } = render(show({ kind: 'ask', decks: [{ id: 'a', name: '덱', cards: [] }] }));
    const use = head(m.join.go);
    fireEvent.click(use);
    rerender(show({ kind: 'linked', name: '덱' }));
    // 그 자리에 그대로 있고, 아래에 새 카드가 함께 나오지 않는다
    expect(use.isConnected).toBe(true);
    expect(screen.getAllByRole('region', { name: m.join.title })).toHaveLength(1);
    fireEvent.click(use);
    expect(onAction).toHaveBeenCalledTimes(1);
    act(() => void vi.advanceTimersByTime(700));
    expect(use.isConnected).toBe(false);
    expect(screen.getByText(m.join.linked('덱'))).toBeTruthy();
    vi.useRealTimers();
  });

  it('누르려는 사이에 권하던 덱이 빠져도 [묻지 않기]가 눌리지 않는다', () => {
    vi.useFakeTimers();
    const onAction = vi.fn();
    const show = (decks: { id: string; name: string; cards: [] }[]) => (
      <OverlayView
        snap={{ ...snap, joinOffer: { kind: 'ask', decks } } as never}
        clickThrough={false}
        onAction={onAction}
      />
    );
    const { rerender } = render(show([{ id: 'a', name: '덱', cards: [] }]));
    rerender(show([]));
    fireEvent.click(head(m.join.never));
    expect(onAction).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(700));
    fireEvent.click(head(m.join.never));
    expect(onAction.mock.calls).toEqual([['join-close']]);
    vi.useRealTimers();
  });

  it('추천이 아직 없으면 다음에 할 일을, 읽은 값이 없으면 그 사실을 말한다', () => {
    const none: OverlaySnapshot = { ...snap, advice: undefined, gains: undefined } as never;
    const { rerender } = render(view({ ...none, wait: 'press' }));
    expect(titles()).toEqual(['훈련을 눌러 보면 골라 드려요']);
    rerender(view({ ...none, turn: null }));
    expect(titles()).toEqual(['게임 화면을 아직 못 읽었어요']);
    rerender(view({ ...none, turn: null, live: 'off' }));
    expect(titles()).toEqual([m.panel.off]);
    // 가져오기가 화면을 읽는 중이거나 끝난 육성이면 연결하라고 하지 않는다
    rerender(view({ ...none, turn: null, live: 'off', idle: true }));
    expect(titles()).toEqual([]);
    // 추천을 껐으면 눌러 보라고 하지 않는다
    rerender(view(none));
    expect(titles()).toEqual([]);
  });
});

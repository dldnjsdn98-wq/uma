// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { ImportCard, isLiveStatus } from './ImportCard.tsx';
import type { OwnOutcome } from './protocol.ts';

afterEach(cleanup);

const status = {
  running: true,
  paused: false,
  screen: '보유 우마무스메 목록',
  counts: { cards: 3, supports: 1, factors: 2 },
  frames: 17,
  diag: '원본 720×1680 → 게임 0,40 720×1640(0.4390)',
};

function setup() {
  let push: (d: unknown) => void = () => {};
  let training: (d: unknown) => void = () => {};
  let expand: (on: boolean) => void = () => {};
  const onPause = vi.fn();
  const onApply = vi.fn();
  const onUndo = vi.fn();
  const onOpenApp = vi.fn();
  render(
    <ImportCard
      subscribe={(cb) => {
        push = cb;
        return () => {};
      }}
      subscribeTraining={(cb) => {
        training = cb;
        return () => {};
      }}
      subscribeExpanded={(cb) => {
        expand = cb;
        return () => {};
      }}
      onPause={onPause}
      onApply={onApply}
      onUndo={onUndo}
      onOpenApp={onOpenApp}
    />,
  );
  return {
    push: (d: unknown) => act(() => push(d)),
    training: (d: unknown) => act(() => training(d)),
    expand: (on: boolean) => act(() => expand(on)),
    onPause,
    onApply,
    onUndo,
    onOpenApp,
  };
}

describe('ImportCard', () => {
  it('인식 중이 아니면 그리지 않는다', () => {
    const { push } = setup();
    expect(screen.queryByText('가져오기')).toBeNull();
    push({ ...status, running: false });
    expect(screen.queryByText('가져오기')).toBeNull();
  });

  it('화면 종류·발견 수·진단을 보이고 [일시정지]를 넘긴다', () => {
    const { push, onPause } = setup();
    push(status);
    expect(screen.getByText('보유 우마무스메 목록')).toBeTruthy();
    expect(screen.getByText('우마무스메 3 · 서포트 1 · 인자 2')).toBeTruthy();
    expect(screen.queryByText(status.diag)).toBeNull(); // 진단은 접어 둔다
    fireEvent.click(screen.getByRole('button', { name: '인식 진단' }));
    expect(screen.getByText(status.diag)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '일시정지' }));
    expect(onPause).toHaveBeenCalledWith(true);
    expect(screen.queryByText(/재획득/)).toBeNull();
    push({ ...status, reroll: '재획득 인자 3 · 8/23줄' });
    expect(screen.getByText('재획득 인자 3 · 8/23줄')).toBeTruthy();
    push({ ...status, paused: true, diag: null });
    fireEvent.click(screen.getByRole('button', { name: '다시 시작' }));
    expect(onPause).toHaveBeenLastCalledWith(false);
    expect(screen.queryByText(status.diag)).toBeNull();
  });

  it('회차 추천: 제목·이유, 있으면 대안과 뺀 회차. 없으면 자리도 없다', () => {
    const { push } = setup();
    const rerollPick = {
      title: '추천: 재획득 3',
      text: '스피드 3★이 있어요',
      more: null,
      note: null,
    };
    push({ ...status, reroll: '재획득 3 · 다 읽음 23줄', rerollPick });
    const pick = screen.getByRole('group', { name: '회차 추천' });
    expect(pick.textContent).toBe('추천: 재획득 3스피드 3★이 있어요');
    push({
      ...status,
      rerollPick: { ...rerollPick, more: '대안: 재획득 1', note: '덜 읽은 회차' },
    });
    expect(screen.getByText('대안: 재획득 1')).toBeTruthy();
    expect(screen.getByText('덜 읽은 회차')).toBeTruthy();
    push(status);
    expect(screen.queryByRole('group', { name: '회차 추천' })).toBeNull();
  });

  it('패널이 인자를 가린 채 이어지면 알리고, 잠깐씩 바뀌어도 깜박이지 않는다(D369)', () => {
    vi.useFakeTimers();
    const { push } = setup();
    const waiting = { ...status, screen: '인식할 화면 대기 중' };
    const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
    const note = () => screen.queryByText('패널이 화면을 가려요. 패널을 옮기거나 접어 주세요');
    push({ ...waiting, covered: 'factor' });
    wait(500);
    push(waiting);
    wait(500);
    push({ ...waiting, covered: 'factor' });
    wait(500);
    expect(note()).toBeNull(); // 이어지지 않았다
    wait(200);
    expect(note()).toBeTruthy();
    expect(screen.queryByText('인식할 화면 대기 중')).toBeNull();
    push(status);
    wait(1000);
    push({ ...waiting, covered: 'factor' });
    wait(1000);
    expect(note()).toBeTruthy();
    push(status);
    wait(1500);
    expect(note()).toBeNull();
    expect(screen.getByText('보유 우마무스메 목록')).toBeTruthy();
    vi.useRealTimers();
  });

  it('누구의 인자인지 모르면 알리고, 초상을 읽으면 저절로 사라진다. 접혀 있어도 보인다(D492)', () => {
    vi.useFakeTimers();
    const { push } = setup();
    const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
    const text = '누구의 인자인지 몰라요. 패널을 접거나 옮겨 위쪽 초상을 보여 주세요';
    push({ ...status, training: true, ownerHidden: true });
    expect(screen.queryByText(text)).toBeNull();
    wait(700);
    expect(screen.getByText(text).closest('[hidden]')).toBeNull();
    // 목록까지 가렸으면 그 알림 하나만 보인다
    push({ ...status, training: true, ownerHidden: true, covered: 'factor' });
    wait(700);
    expect(screen.queryByText(text)).toBeNull();
    push(status);
    wait(1500);
    expect(screen.queryByText(text)).toBeNull();
    vi.useRealTimers();
  });

  it('모양이 다른 값은 무시한다', () => {
    expect(isLiveStatus(status)).toBe(true);
    expect(isLiveStatus({ running: true })).toBe(false);
    expect(isLiveStatus(null)).toBe(false);
  });
});

describe('본인 인자 저장(T19b)', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const own = { name: '스페셜 위크', ready: 7, check: 2 };
  const outcome = (over: Partial<OwnOutcome>): OwnOutcome => ({
    id: 1,
    did: 'apply',
    ok: true,
    count: 0,
    skipped: 0,
    partial: false,
    edited: false,
    kept: 0,
    left: 0,
    ...over,
  });
  const button = (name: string) => screen.queryByRole('button', { name });
  // 누른 뒤에는 이름에 '불러오는 중'이 붙을 수 있어 자리로 찾는다
  const save = () => [...screen.getByRole('group').querySelectorAll('button')].at(-1)!;

  it('저장할 것이 있을 때만 보이고, 누를 때 한 번만 저장을 부탁한다', () => {
    const { push, onApply } = setup();
    push(status);
    expect(screen.queryByRole('group')).toBeNull();
    push({ ...status, own: { ...own, ready: 0 } });
    expect(screen.queryByRole('group')).toBeNull();
    push({ ...status, own });
    expect(screen.getByText('스페셜 위크')).toBeTruthy();
    expect(screen.getByText('인자 7개')).toBeTruthy();
    expect(screen.getByText('확실하지 않은 2줄은 빼고 저장해요')).toBeTruthy();
    expect(onApply).not.toHaveBeenCalled(); // 저절로 저장하지 않는다
    fireEvent.click(save());
    fireEvent.click(save());
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it('저장한 수와 뺀 줄 수를 보이고, 다음 개체를 읽으면 다시 제안한다', () => {
    const { push } = setup();
    push({ ...status, own });
    fireEvent.click(save());
    push({ ...status, own: { ...own, ready: 0 }, outcome: outcome({ count: 7, skipped: 2 }) });
    expect(screen.getByRole('status').textContent).toBe('인자 7개를 저장했어요');
    expect(screen.getByText('확실하지 않은 2줄은 앱에 남겼어요')).toBeTruthy();
    wait(700);
    expect(button('본인 인자 저장')).toBeNull();
    expect(button('되돌리기')).toBeNull(); // 되돌릴 수 있을 때만
    push({ ...status, own: { name: null, ready: 5, check: 0 }, outcome: outcome({ count: 7 }) });
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByText('5개')).toBeTruthy(); // '본인 인자'와 겹치지 않게
    expect(button('본인 인자 저장')).toBeTruthy();
  });

  it('여러 개체를 함께 저장하면 그 수를 알리고, 이름을 모르면 지어내지 않는다(D467)', () => {
    const { push } = setup();
    const shown = () =>
      screen.getByRole('group').querySelector('.android-import__row')!.textContent;
    push({ ...status, own: { ...own, ready: 30, others: 1 } });
    expect(shown()).toBe('스페셜 위크외\u00a01명인자\u00a030개');
    push({ ...status, own: { name: null, ready: 30, check: 0, others: 1 } });
    expect(shown()).toBe('본인\u00a02명인자\u00a030개');
    push({ ...status, own: { name: null, ready: 15, check: 0 } });
    expect(shown()).toBe('본인 인자15개');
    // 닫은 뒤에는 다른 개체를 보는 것만으로 다시 나오지 않는다
    push({ ...status, own: { ...own, ready: 30, others: 1 } });
    fireEvent.click(button('닫기')!);
    push({ ...status, own: { ...own, name: '세이운 스카이', ready: 30, others: 1 } });
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('되돌릴 수 있으면 [되돌리기]가 있고, 이어서 읽은 줄이 있으면 두 단추가 함께 있다', () => {
    const { push, onApply, onUndo } = setup();
    push({ ...status, own: { ...own, ready: 0, saved: true }, outcome: outcome({ count: 7 }) });
    expect(button('본인 인자 저장')).toBeNull();
    expect(button('되돌리기')).toBeTruthy();
    push({ ...status, own: { ...own, ready: 2, saved: true }, outcome: outcome({ count: 7 }) });
    const apply = button('본인 인자 저장')!;
    fireEvent.click(button('되돌리기')!);
    fireEvent.click(apply); // 되돌리는 동안에는 저장하지 않는다
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onApply).not.toHaveBeenCalled();
  });

  it.each<[Partial<OwnOutcome>, string]>([
    [{ count: 3, partial: true }, '인자 3개만 저장했어요'],
    [{ ok: false }, '저장하지 못했어요'],
    [{ did: 'undo', ok: false }, '되돌리지 못했어요'],
    [{ did: 'undo', kept: 1 }, '고치셨거나 쓰고 있는 인자는 그대로 두었어요'],
  ])('알아야 할 결과는 저장할 것이 있어도 보이고 바로 다시 누를 수 있다: %o', (over, text) => {
    const { push, onApply } = setup();
    push({ ...status, own });
    fireEvent.click(save());
    push({ ...status, own, outcome: outcome(over) });
    expect(screen.getByRole('status').textContent).toBe(text);
    wait(700);
    fireEvent.click(button('본인 인자 저장')!);
    expect(onApply).toHaveBeenCalledTimes(2);
  });

  it('앞에 저장한 인자를 고쳤으면 앱에서 넣게 하고, 더 읽으면 다시 저장할 수 있다', () => {
    const { push, onOpenApp } = setup();
    const o = outcome({ edited: true, left: 3 });
    push({ ...status, own: { ...own, ready: 3 }, outcome: o });
    expect(screen.queryByText('저장할 인자가 없어요')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe(
      '앞에 저장한 인자를 고치셨어요. 새로 읽은 줄은 앱에서 넣어 주세요',
    );
    expect(button('본인 인자 저장')).toBeNull();
    fireEvent.click(button('앱 열기')!);
    expect(onOpenApp).toHaveBeenCalledTimes(1);
    push({ ...status, own: { ...own, ready: 9 }, outcome: o });
    expect(button('본인 인자 저장')).toBeTruthy();
  });

  it('되돌리고 나면 그렇게 알린다', () => {
    const { push } = setup();
    push({ ...status, own: null, outcome: outcome({ did: 'undo', count: 1 }) });
    expect(screen.getByRole('status').textContent).toBe('되돌림');
  });

  it('답이 오지 않으면 잠시 뒤 다시 누를 수 있다', () => {
    const { push, onApply } = setup();
    push({ ...status, own });
    fireEvent.click(save());
    wait(10_000);
    fireEvent.click(save());
    expect(onApply).toHaveBeenCalledTimes(2);
  });

  it('닫으면 값이 바뀔 때까지 나오지 않는다', () => {
    const { push } = setup();
    push({ ...status, own });
    fireEvent.click(button('닫기')!);
    push({ ...status, frames: 18, own: { ...own } });
    expect(button('본인 인자 저장')).toBeNull();
    push({ ...status, own: { ...own, ready: 8 } });
    expect(button('본인 인자 저장')).toBeTruthy();
  });

  it('빠르게 두 번 눌러도 저장이 취소되지 않는다: 저장 단추가 잠깐 남고, [되돌리기]는 다른 자리다(D368)', () => {
    const { push, onApply, onUndo } = setup();
    push({ ...status, own });
    const slot = save();
    fireEvent.click(slot);
    push({ ...status, own: { ...own, ready: 0, saved: true }, outcome: outcome({ count: 7 }) });
    expect(screen.getByRole('status').textContent).toBe('인자 7개를 저장했어요');
    expect(save()).toBe(slot); // 같은 자리에 같은 단추
    fireEvent.click(save());
    expect(button('되돌리기')).toBeNull();
    wait(700);
    expect(slot.isConnected).toBe(false);
    expect(button('되돌리기')!.closest('.android-import__head')).toBeTruthy();
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onUndo).not.toHaveBeenCalled();
  });

  it('닫은 결과는 이벤트를 지나거나 읽은 값이 바뀌어도 나오지 않고, 새로 저장하면 나온다(D374)', () => {
    const { push, training } = setup();
    const saved = { ...own, ready: 0, saved: true };
    push({ ...status, own: saved, outcome: outcome({ count: 21 }) });
    fireEvent.click(button('닫기')!);
    training({ v: 1, event: { title: '이벤트' } });
    training({ v: 1, event: null });
    push({ ...status, own: { ...saved, name: null, check: 5 }, outcome: outcome({ count: 21 }) });
    expect(screen.queryByRole('group')).toBeNull();
    push({ ...status, own: saved, outcome: outcome({ id: 2, count: 3 }) });
    expect(screen.getByRole('status').textContent).toBe('인자 3개를 저장했어요');
  });

  it('닫지 않은 결과는 다른 화면에서 1분이 지나면 접힌다. 그 화면에 있거나 돌아오면 남는다(D374)', () => {
    const { push } = setup();
    const at = (name: string) =>
      push({
        ...status,
        screen: name,
        own: { ...own, ready: 0, saved: true },
        outcome: outcome({ count: 21 }),
      });
    at('인자 상세');
    wait(120_000);
    at('인식할 화면 대기 중');
    wait(50_000);
    at('인자 상세');
    wait(50_000);
    expect(button('되돌리기')).toBeTruthy();
    at('인식할 화면 대기 중');
    wait(60_000);
    expect(screen.queryByRole('group')).toBeNull();
    at('인자 상세');
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('이벤트 화면에서는 접어 선택지를 밀어내지 않는다', () => {
    const { push, training } = setup();
    push({ ...status, own });
    training({ v: 1, event: { title: '이벤트' } });
    expect(button('본인 인자 저장')).toBeNull();
    training({ v: 1, event: null });
    expect(button('본인 인자 저장')).toBeTruthy();
  });
});

describe('육성 화면을 읽는 중에 편 패널(T28 G4)', () => {
  const low = () => document.body.classList.contains('imports-low');
  const training = { ...status, screen: '육성', training: true };
  const own = { name: null, ready: 7, check: 0 };

  it('아래에 한 줄로 접히고, 누르면 펴진다', () => {
    const { push, expand } = setup();
    push(training);
    expand(true);
    expect(low()).toBe(true);
    const fold = screen.getByRole('button', { name: /가져오기/ });
    expect(fold.getAttribute('aria-expanded')).toBe('false');
    expect(fold.textContent).toBe('가져오기6종');
    expect(screen.queryByRole('button', { name: '일시정지' })).toBeNull();
    fireEvent.click(fold);
    expect(screen.getByRole('button', { name: '일시정지' })).toBeTruthy();
    expect(screen.getByText('육성')).toBeTruthy();
    // 접었다 펴면 다시 한 줄이다
    expand(false);
    expand(true);
    expect(screen.queryByRole('button', { name: '일시정지' })).toBeNull();
  });

  it('차례는 펼 때 정하고, 펴 있는 동안에는 바뀌지 않는다', () => {
    const { push, expand } = setup();
    push(status);
    expand(true);
    push(training);
    expect(low()).toBe(false);
    expand(false);
    expect(low()).toBe(true);
    expand(true);
    push({ ...status, screen: '인자 상세', own });
    expect(low()).toBe(true);
    // 아래에 둔 채로도 저장할 것이 있다고 알린다
    expect(screen.getByRole('button', { name: /본인 인자/ })).toBeTruthy();
    expand(false);
    expect(low()).toBe(false);
    expect(screen.getByRole('button', { name: '본인 인자 저장' })).toBeTruthy();
    push({ ...status, running: false });
    expect(low()).toBe(false);
  });
});

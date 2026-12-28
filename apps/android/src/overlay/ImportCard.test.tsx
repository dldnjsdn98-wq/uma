// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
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
      onPause={onPause}
      onApply={onApply}
      onUndo={onUndo}
      onOpenApp={onOpenApp}
    />,
  );
  return {
    push: (d: unknown) => act(() => push(d)),
    training: (d: unknown) => act(() => training(d)),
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

  it('모양이 다른 값은 무시한다', () => {
    expect(isLiveStatus(status)).toBe(true);
    expect(isLiveStatus({ running: true })).toBe(false);
    expect(isLiveStatus(null)).toBe(false);
  });
});

describe('본인 인자 저장(T19b)', () => {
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
    expect(screen.getByRole('status').textContent).toBe('인자 7개 저장됨');
    expect(screen.getByText('확실하지 않은 2줄은 앱에 남겼어요')).toBeTruthy();
    expect(button('본인 인자 저장')).toBeNull();
    expect(button('되돌리기')).toBeNull(); // 되돌릴 수 있을 때만
    push({ ...status, own: { name: null, ready: 5, check: 0 }, outcome: outcome({ count: 7 }) });
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByText('인자 5개')).toBeTruthy();
    expect(button('본인 인자 저장')).toBeTruthy();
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
    [{ count: 3, partial: true }, '인자 3개만 저장됨'],
    [{ ok: false }, '저장하지 못했어요'],
    [{ did: 'undo', ok: false }, '되돌리지 못했어요'],
    [{ did: 'undo', kept: 1 }, '고치셨거나 쓰고 있는 인자는 그대로 두었어요'],
  ])('알아야 할 결과는 저장할 것이 있어도 보이고 바로 다시 누를 수 있다: %o', (over, text) => {
    const { push, onApply } = setup();
    push({ ...status, own });
    fireEvent.click(save());
    push({ ...status, own, outcome: outcome(over) });
    expect(screen.getByRole('status').textContent).toBe(text);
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
    vi.useFakeTimers();
    const { push, onApply } = setup();
    push({ ...status, own });
    fireEvent.click(save());
    act(() => void vi.advanceTimersByTime(10_000));
    fireEvent.click(save());
    expect(onApply).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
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

  it('이벤트 화면에서는 접어 선택지를 밀어내지 않는다', () => {
    const { push, training } = setup();
    push({ ...status, own });
    training({ v: 1, event: { title: '이벤트' } });
    expect(button('본인 인자 저장')).toBeNull();
    training({ v: 1, event: null });
    expect(button('본인 인자 저장')).toBeTruthy();
  });
});

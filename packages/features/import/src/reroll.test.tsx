// @vitest-environment jsdom
/** 재획득 회차 검토(FAC-11): 묶음·회차 모으기, 보내기, 화면 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { IntentError } from '@uma/core';
import type { FactorRerollRow } from '@uma/schema/capture';
import { initRuntime, intents } from '@uma/runtime';
import { createMemoryBackend, createStorage } from '@uma/storage';
import { m } from './messages.ts';

/** 추천 계산은 인자 평가의 몫이다: 여기서는 무엇을 넘기는지만 본다 */
const pickFor = vi.hoisted(() => vi.fn());
vi.mock('@uma/feature-factors/selectors', async (original) => ({
  ...(await original<object>()),
  rerollPickFor: pickFor,
}));
import { RerollPanel } from './RerollPanel.tsx';
import {
  chooseRound,
  editRow,
  factorsOf,
  freeRounds,
  isComplete,
  joinGroup,
  pickPage,
  roundOf,
  rowsOfPage,
  toSend,
  type RerollEvent,
} from './reroll-review.ts';
import {
  clearReroll,
  endRerollRun,
  leaveReroll,
  rerollPick,
  rerollPickLine,
  onReroll,
  reroll,
  rerollClears,
  rerollStatus,
  sendReroll,
  startRerollRun,
} from './reroll-state.ts';

const row = (index: number, o: Partial<FactorRerollRow> = {}): FactorRerollRow => ({
  index,
  name: `인자 ${index}`,
  stars: 2,
  color: 'white',
  sure: true,
  raw: [`인자 ${index}`],
  ...o,
});
const event = (round: number | null, o: Partial<RerollEvent> = {}): RerollEvent => {
  const page = o.page ?? { index: 4 - (round ?? 4), count: 5 };
  return {
    type: 'factor-reroll',
    at: 1,
    key: `reroll:s${o.set ?? 1}:p${page.index}`,
    set: 1,
    round,
    page,
    rows: [row(0, { color: 'blue' }), row(1), row(2)],
    total: 3,
    complete: true,
    ...o,
  };
};
const group = (i = 0) => reroll.value[i]!;
const sent: { rerollId?: string; round: number; factors: unknown[]; complete: boolean }[] = [];
let fail: Error | null = null;
let made = 0;

beforeAll(() => {
  const storage = createStorage(createMemoryBackend());
  const platform = { kind: 'web', has: () => false } as unknown as Parameters<
    typeof initRuntime
  >[0]['platform'];
  initRuntime({ storage, platform });
  intents.register('test', {
    'factors.addRerollRound': async (p) => {
      if (fail) throw fail;
      sent.push(p);
      return { rerollId: p.rerollId ?? `rr${++made}` };
    },
  });
});
beforeEach(() => {
  clearReroll();
  startRerollRun();
  sent.length = 0;
  fail = null;
  made = 0;
});
afterEach(cleanup);

describe('버블의 회차 추천(FAC-11, T27)', () => {
  const summary = { title: '추천: 재획득 4', text: '이유', more: null, note: null, kind: 'pick' };
  /** 마지막으로 견준 [회차, 다 읽음] 목록과 묶음 id */
  const asked = () => {
    pickFor.mockClear();
    const shown = rerollPick.value;
    const [rounds, id] = (pickFor.mock.lastCall ?? []) as [
      { round: number; complete: boolean }[]?,
      (string | null)?,
    ];
    return { shown, rounds: rounds?.map((r) => [r.round, r.complete]), id };
  };
  beforeEach(() => void pickFor.mockReset().mockReturnValue(summary));

  it('지금 읽는 재획득의 회차를 덜 읽은 것까지 표시해 넘긴다', () => {
    expect(asked().shown).toBeNull();
    onReroll(event(4));
    onReroll(event(3, { rows: [row(0), row(2)] }));
    expect(asked()).toEqual({
      shown: summary,
      rounds: [
        [3, false],
        [4, true],
      ],
      id: null,
    });
    expect(rerollPickLine()).toBe('UmaCapture reroll-pick rounds=3-,4 saved=0 kind=pick');
  });

  it('화면에 돌아와 같은 회차를 다시 받아도 두 번 쌓이지 않고, 보낸 것을 다시 보내지 않는다', async () => {
    onReroll(event(4));
    onReroll(event(3));
    await sendReroll();
    leaveReroll();
    onReroll(event(4));
    expect(reroll.value).toHaveLength(1);
    expect(group().pages.map(roundOf)).toEqual([4, 3]);
    expect(toSend(reroll.value, group())).toEqual([]);
    expect(asked().rounds).toEqual([
      [3, true],
      [4, true],
    ]);
  });

  it('회차를 모르거나 사용자가 뺀 회차는 견주지 않는다', () => {
    onReroll(event(4));
    onReroll(event(0));
    onReroll(event(null, { page: { index: 1, count: 5 } }));
    reroll.value = pickPage(reroll.value, group().id, 'reroll:s1:p4', false);
    expect(asked().rounds).toEqual([[4, true]]);
  });

  it('다른 육성으로 보이면 새로 읽은 것만, 이어서로 정하면 앞 묶음과 합쳐 견준다', async () => {
    onReroll(event(4));
    onReroll(event(3));
    await sendReroll();
    onReroll(event(3, { set: 2, rows: [row(0), row(1)], total: 2 }));
    onReroll(event(2, { set: 2 }));
    expect(asked()).toMatchObject({
      rounds: [
        [2, true],
        [3, true],
      ],
      id: null,
    });
    reroll.value = joinGroup(reroll.value, group(1).id, 'same');
    // 두 묶음에 다 있는 3은 한 번만 넘긴다
    expect(asked()).toMatchObject({
      rounds: [
        [2, true],
        [3, true],
        [4, true],
      ],
      id: 'rr1',
    });
    reroll.value = joinGroup(reroll.value, group(1).id, 'new');
    expect(asked().id).toBeNull();
  });

  it('비교로 보낸 회차도 묶음 id와 함께 넘긴다(비교 화면에서 묶음을 지웠을 수 있다)', async () => {
    onReroll(event(4));
    await sendReroll();
    onReroll(event(3));
    expect(asked()).toMatchObject({
      rounds: [
        [3, true],
        [4, true],
      ],
      id: 'rr1',
    });
  });

  it('화면을 떠나거나 끊기면 거두고, 돌아와 다시 읽으면 보인다', () => {
    onReroll(event(4));
    leaveReroll();
    expect(asked()).toMatchObject({ shown: null, rounds: undefined });
    expect(rerollPickLine()).toBeNull();
    // 앞서 읽은 줄이 안 보여 같은 육성인지 모르는 동안은 아직이다
    onReroll(event(4, { waiting: true }));
    expect(asked().shown).toBeNull();
    onReroll(event(4));
    expect(asked().shown).toEqual(summary);
    endRerollRun();
    expect(asked().shown).toBeNull();
    startRerollRun();
    onReroll(event(2));
    // 새 연결은 다른 육성일 수 있다
    expect(asked().rounds).toEqual([[2, true]]);
    clearReroll();
    expect(asked().shown).toBeNull();
  });
});

describe('재획득 회차 보내기', () => {
  it('첫 회차로 묶음을 만들고 다음 회차는 돌려받은 id로 보낸다. 다 읽은 회차만 기본으로 고른다', async () => {
    onReroll(event(4));
    onReroll(event(3, { rows: [row(0), row(2)] }));
    onReroll(event(0));
    expect(toSend(reroll.value, group()).map((p) => p.round)).toEqual([4, 0]);
    expect(await sendReroll()).toEqual({ ok: true, text: m.reroll.sent(2) });
    expect(sent.map((p) => [p.rerollId, p.round, p.complete])).toEqual([
      [undefined, 4, true],
      ['rr1', 0, true],
    ]);
    expect(sent[0]!.factors[0]).toEqual({
      name: '인자 0',
      stars: 2,
      colorCategory: 'stat',
      raw: '인자 0',
      position: { image: 0, column: 0, row: 0 },
    });
    // 보낸 것은 다시 보내지 않는다. 더 읽으면 다시 보낼 수 있다
    expect(toSend(reroll.value, group())).toEqual([]);
    onReroll(event(4, { rows: [row(0), row(1), row(2), row(3)], total: 4 }));
    expect(toSend(reroll.value, group()).map((p) => p.round)).toEqual([4]);
    // 덜 읽은 회차도 직접 고르면 덜 읽음으로 보낸다
    reroll.value = pickPage(reroll.value, group().id, 'reroll:s1:p1', true);
    await sendReroll();
    expect(sent.slice(2).map((p) => [p.rerollId, p.round, p.complete])).toEqual([
      ['rr1', 4, true],
      ['rr1', 3, false],
    ]);
  });

  it('회차를 모르면 고를 때까지 보내지 않는다', () => {
    onReroll(event(4));
    onReroll(event(null, { page: { index: 1, count: 5 } }));
    expect(toSend(reroll.value, group()).map((p) => p.round)).toEqual([4]);
    reroll.value = chooseRound(reroll.value, group().id, 'reroll:s1:p1', 3);
    expect(toSend(reroll.value, group())).toHaveLength(2);
  });

  it('다른 묶음으로 보이면 물어본 뒤에 보낸다: 새 묶음은 새 id, 이어서는 앞 묶음의 id', async () => {
    onReroll(event(4));
    await sendReroll();
    onReroll(event(4, { set: 2 }));
    expect(group(1).join).toBe('ask');
    expect(toSend(reroll.value, group(1))).toEqual([]);
    reroll.value = joinGroup(reroll.value, group(1).id, 'same');
    await sendReroll();
    expect(sent.at(-1)!.rerollId).toBe('rr1');

    // 다시 연결하면 인식기의 묶음 번호가 1부터 다시 시작한다: 앞의 것과 섞지 않고 묻는다
    startRerollRun();
    onReroll(event(3));
    expect(reroll.value).toHaveLength(3);
    reroll.value = joinGroup(reroll.value, group(2).id, 'new');
    await sendReroll();
    expect(sent.at(-1)!.rerollId).toBeUndefined();
    expect(group(2).rerollId).toBe('rr2');
  });

  it('회차를 직접 고른 뒤 다른 쪽이 그 회차로 읽히면 고른 것을 풀어 섞지 않는다(D272)', async () => {
    onReroll(event(null, { page: { index: 0, count: 2 } }));
    const g = group().id;
    reroll.value = chooseRound(reroll.value, g, 'reroll:s1:p0', 0);
    expect(toSend(reroll.value, group())).toHaveLength(1);
    onReroll(event(0, { page: { index: 1, count: 2 } }));
    expect(group().pages.map((p) => roundOf(p))).toEqual([null, 0]);
    await sendReroll();
    expect(sent.map((p) => p.round)).toEqual([0]);
  });

  it('앞 묶음에 이어도 앞에서 쓴 회차와 겹치지 않는다. 같은 자리의 쪽은 같은 회차일 수 있다(D272)', () => {
    onReroll(event(4));
    onReroll(event(null, { set: 2, page: { index: 1, count: 5 } }));
    onReroll(event(null, { set: 2, page: { index: 0, count: 5 } }));
    const g = group(1).id;
    reroll.value = chooseRound(reroll.value, g, 'reroll:s2:p1', 4);
    reroll.value = joinGroup(reroll.value, g, 'same');
    const [same, other] = group(1).pages;
    expect(other!.chosen).toBeNull();
    expect(freeRounds(reroll.value, group(1), other!)).not.toContain(4);
    expect(freeRounds(reroll.value, group(1), same!)).toContain(4);
  });

  it('앞 묶음을 정하기 전에는 이어서로 고른 뒤 묶음도 보내지 않아 한 묶음으로 모인다(D274)', async () => {
    onReroll(event(4));
    await sendReroll();
    onReroll(event(3, { set: 2 }));
    onReroll(event(2, { set: 3 }));
    reroll.value = joinGroup(reroll.value, group(2).id, 'same');
    expect(toSend(reroll.value, group(2))).toEqual([]);
    await sendReroll();
    expect(made).toBe(1);
    reroll.value = joinGroup(reroll.value, group(1).id, 'same');
    await sendReroll();
    expect(sent.slice(1).map((p) => [p.rerollId, p.round])).toEqual([
      ['rr1', 3],
      ['rr1', 2],
    ]);
  });

  it('비교 화면에서 묶음을 지웠으면 알리고, 다시 보내면 새로 만든다', async () => {
    onReroll(event(4));
    onReroll(event(3));
    await sendReroll();
    onReroll(event(2));
    fail = new IntentError('없음', 'factors.addRerollRound');
    expect(await sendReroll()).toEqual({ ok: false, text: m.reroll.gone });
    fail = null;
    await sendReroll();
    expect(sent.slice(2).map((p) => [p.rerollId, p.round])).toEqual([
      [undefined, 4],
      ['rr2', 3],
      ['rr2', 2],
    ]);
  });

  it('덜 읽은 채 보냈던 회차를 다 읽어 보내면, 그때 잘못 읽은 줄이 바뀌도록 두 번 보낸다', async () => {
    onReroll(event(4, { rows: [row(0, { name: '잘못' })] }));
    reroll.value = pickPage(reroll.value, group().id, 'reroll:s1:p0', true);
    await sendReroll();
    onReroll(event(4));
    await sendReroll();
    expect(sent.map((p) => [p.rerollId, p.complete])).toEqual([
      [undefined, false],
      ['rr1', true],
      ['rr1', true],
    ]);
  });

  it('비우면 인식기에 알리고, 이름은 쓰는 동안 띄어쓰기를 지키되 보낼 때 다듬는다', () => {
    const before = rerollClears();
    clearReroll();
    expect(rerollClears()).toBe(before + 1);
    onReroll(event(4));
    reroll.value = editRow(reroll.value, group().id, 'reroll:s1:p0', 1, { name: '활로를 ' });
    expect(rowsOfPage(group().pages[0]!)[1]!.name).toBe('활로를 ');
    expect(factorsOf(group().pages[0]!)[1]!.name).toBe('활로를');
    reroll.value = editRow(reroll.value, group().id, 'reroll:s1:p0', 1, { name: ' ' });
    expect(isComplete(group().pages[0]!)).toBe(false);
  });

  it('못 읽은 이름은 빼고, 못 읽은 별은 모름으로 보낸다. 고치면 다 읽음이 된다', () => {
    onReroll(
      event(4, {
        rows: [
          row(0),
          row(1, { name: null, raw: [], sure: false }),
          row(2, { stars: null, sure: false }),
        ],
        complete: false,
      }),
    );
    const page = () => group().pages[0]!;
    expect(factorsOf(page()).map((f) => [f.name, f.stars])).toEqual([
      ['인자 0', 2],
      ['인자 2', null],
    ]);
    expect(isComplete(page())).toBe(false);
    reroll.value = editRow(reroll.value, group().id, page().key, 1, { name: '재팬컵' });
    reroll.value = editRow(reroll.value, group().id, page().key, 1, { stars: 2 });
    reroll.value = editRow(reroll.value, group().id, page().key, 2, { stars: 3 });
    expect(isComplete(page())).toBe(true);
    // 더 읽어도 고친 값은 남는다
    onReroll(event(4));
    expect(factorsOf(page()).map((f) => [f.name, f.stars])).toEqual([
      ['인자 0', 2],
      ['재팬컵', 2],
      ['인자 2', 3],
    ]);
  });
});

describe('재획득 회차 화면', () => {
  it('회차마다 읽은 줄 수를 보이고, 보낸 뒤 비교 화면으로 가는 단추를 준다', async () => {
    onReroll(event(4));
    onReroll(event(3, { rows: [row(0), row(1, { sure: false })] }));
    render(<RerollPanel />);
    expect(screen.getByText('재획득 4')).toBeTruthy();
    expect(screen.getByText(m.reroll.complete(3))).toBeTruthy();
    expect(screen.getByText(m.reroll.partial(2, 3))).toBeTruthy();
    expect(screen.getByText(m.reroll.checkN(1))).toBeTruthy();
    expect(rerollStatus.value).toBe('재획득 3 · 2/3줄');

    await act(
      async () => void fireEvent.click(screen.getByRole('button', { name: m.reroll.send(1) })),
    );
    await vi.waitFor(() => expect(screen.getByText(m.reroll.sentBadge)).toBeTruthy());
    await act(
      async () => void fireEvent.click(screen.getByRole('button', { name: m.reroll.compare })),
    );
    expect(location.hash).toBe('#/factors/reroll/rr1');
  });

  it('못 본 줄과 못 읽은 줄 번호, 기다리는 중임을 보인다. 다시 읽히면 사라진다', async () => {
    onReroll(
      event(3, { rows: [row(0), row(1, { stars: null }), row(5)], total: 7, waiting: true }),
    );
    render(<RerollPanel />);
    expect(screen.getByText(m.reroll.missing('3~5, 7'))).toBeTruthy();
    expect(screen.getByText(m.reroll.unread('2'))).toBeTruthy();
    expect(screen.getByText(m.reroll.waiting)).toBeTruthy();
    expect(rerollStatus.value).toBe('재획득 3 · 3/7줄 · 위로 올려 주세요');
    await act(async () => onReroll(event(3)));
    expect(screen.queryByText(/못 본 줄|못 읽은 줄/)).toBeNull();
    expect(screen.queryByText(m.reroll.waiting)).toBeNull();
  });

  it('기다리라는 안내는 다른 회차로 넘어가거나 연결이 끊기면 사라진다', async () => {
    onReroll(event(3, { waiting: true }));
    render(<RerollPanel />);
    expect(screen.getByText(m.reroll.waiting)).toBeTruthy();
    await act(async () => onReroll(event(2)));
    expect(screen.queryByText(m.reroll.waiting)).toBeNull();
    await act(async () => onReroll(event(2, { waiting: true })));
    expect(screen.getByText(m.reroll.waiting)).toBeTruthy();
    await act(async () => endRerollRun());
    expect(screen.queryByText(m.reroll.waiting)).toBeNull();
    expect(rerollStatus.value).toBeNull();
  });

  it('보내면 줄 그림을 비운다', async () => {
    const thumb = { width: 1, height: 1, data: new Uint8ClampedArray(4) };
    onReroll(event(4, { rows: [row(0, { thumb })], total: 1 }));
    await sendReroll();
    expect(group().pages[0]!.rows[0]).not.toHaveProperty('thumb');
    expect(toSend(reroll.value, group())).toEqual([]);
  });

  it('다른 묶음이면 묻고, 답하기 전에는 보낼 수 없다', async () => {
    onReroll(event(4));
    await sendReroll();
    onReroll(event(4, { set: 2 }));
    render(<RerollPanel />);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: m.reroll.send(0) }).disabled).toBe(
      true,
    );
    await act(
      async () => void fireEvent.click(screen.getByRole('button', { name: m.reroll.newSet })),
    );
    expect(screen.getByRole<HTMLButtonElement>('button', { name: m.reroll.send(1) }).disabled).toBe(
      false,
    );
  });
});

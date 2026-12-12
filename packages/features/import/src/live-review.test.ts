import { describe, expect, it } from 'vitest';
import type { RecognitionEvent } from '@uma/schema/capture';
import {
  applyEvent,
  changeSummary,
  chooseCandidate,
  clearApplied,
  dismissListEnd,
  editFactor,
  editLimitBreak,
  emptyLive,
  factorRows,
  isPicked,
  newKindsOf,
  payloadOf,
  pickAll,
  rowsOf,
  setThreshold,
  summaryOf,
  toFactorEntryInput,
  togglePick,
} from './live-review.ts';

const cand = (
  key: string,
  target: 'cards' | 'supports',
  ids: [string, number][],
  lb?: 0 | 1 | 2 | 3 | 4 | null,
  at = 0,
): RecognitionEvent => ({
  type: 'candidate',
  at,
  target,
  key,
  alternatives: ids.map(([id, score]) => ({ id, score, count: Math.round(score * 40) })),
  ...(target === 'supports' ? { limitBreak: lb ?? null } : {}),
  seen: 1,
});
const fac = (
  key: string,
  name: string | null,
  stars: 1 | 2 | 3 | null,
  conflict = false,
  votes = 3,
): RecognitionEvent => ({
  type: 'factor',
  at: 0,
  key,
  name,
  stars,
  color: 'blue',
  votes: { name: votes, stars: votes, total: votes },
  conflict,
  raw: name ? [name] : [],
});

const run = (events: RecognitionEvent[], s = emptyLive()) => events.reduce(applyEvent, s);

describe('live review', () => {
  it('일치도 기준으로 자동 선택하고, 기준을 바꾸면 따라간다', () => {
    let s = run([
      cand('a', 'cards', [['1001', 0.9]]),
      cand(
        'b',
        'cards',
        [
          ['1002', 0.3],
          ['1003', 0.2],
        ],
        undefined,
        1,
      ),
    ]);
    expect(rowsOf(s, 'cards').map((r) => isPicked(s, r))).toEqual([true, false]);
    s = setThreshold(s, 0.2);
    expect(rowsOf(s, 'cards').map((r) => isPicked(s, r))).toEqual([true, true]);
    s = togglePick(s, 'a', false);
    s = setThreshold(s, 0);
    expect(isPicked(s, s.own.get('a')!)).toBe(false); // 사용자가 끈 것은 그대로
  });

  it('갱신 사건이 와도 사용자가 고친 후보·돌파는 유지한다', () => {
    let s = run([
      cand(
        'a',
        'supports',
        [
          ['30001', 0.4],
          ['30002', 0.3],
        ],
        2,
      ),
    ]);
    s = chooseCandidate(s, 'a', '30002');
    s = editLimitBreak(s, 'a', 4);
    s = applyEvent(
      s,
      cand(
        'a',
        'supports',
        [
          ['30001', 0.6],
          ['30002', 0.35],
        ],
        3,
      ),
    );
    expect(payloadOf(s)).toMatchObject({
      cards: [],
      supports: [{ id: '30002', limitBreak: 4 }],
      factors: [],
    });
    // 고른 후보가 대안에서 빠지면 대표로
    s = applyEvent(s, cand('a', 'supports', [['30001', 0.7]], 3));
    expect(payloadOf(s).supports[0]!.id).toBe('30001');
  });

  it('같은 서포트가 두 행이면 돌파는 큰 값, 모르면 아는 값', () => {
    const s = run([
      cand('a', 'supports', [['30001', 0.9]], null),
      cand('b', 'supports', [['30001', 0.9]], 2),
      cand('c', 'supports', [['30001', 0.9]], 1),
      cand('d', 'supports', [['30005', 0.9]], null),
    ]);
    expect(payloadOf(s).supports).toEqual([
      { id: '30001', limitBreak: 2 },
      { id: '30005', limitBreak: null },
    ]);
    expect(summaryOf(s)).toEqual({ cards: 0, supports: 2, limitBreaks: 1, factors: 0 });
  });

  it('이름 없는 인자는 보내지도 지우지도 않고, 긴 원문은 저장 상한으로 자른다', () => {
    let s = run([fac('a', '스피드', 3), fac('b', null, 2)]);
    s = pickAll(s, 'factors', true);
    s = applyEvent(s, {
      ...(fac('a', '스피드', 3) as Extract<RecognitionEvent, { type: 'factor' }>),
      raw: ['x'.repeat(300)],
    });
    const p = payloadOf(s);
    expect(p.keys.factors).toEqual(['a']);
    expect(p.factors[0]).toMatchObject({
      name: '스피드',
      stars: 3,
      colorCategory: 'blue',
      confidence: 1,
    });
    expect(p.factors[0]!.raw).toHaveLength(200);
    expect(factorRows(clearApplied(s, p.keys.factors)).map((r) => r.key)).toEqual(['b']);
  });

  it('인자: 충돌·표 부족은 자동 선택 안 함, 고치면 선택되고 중복은 합친다', () => {
    let s = run([
      fac('f1', '스피드', 3),
      fac('f2', '근성', 2, true),
      fac('f3', '파워', 1, false, 1),
      fac('f4', '스피드', 3),
      fac('f5', null, 2),
    ]);
    expect(factorRows(s).map((r) => isPicked(s, r))).toEqual([true, false, false, true, false]);
    s = editFactor(s, 'f2', { stars: 3 });
    s = editFactor(s, 'f5', { name: '지능' });
    expect(payloadOf(s).factors.map((f) => [f.name, f.stars])).toEqual([
      ['스피드', 3],
      ['근성', 3],
      ['지능', 2],
    ]);
  });

  it('전체 선택·반영 후 정리·개체 변화 알림', () => {
    let s = run([
      cand('a', 'cards', [['1', 0.1]]),
      cand('b', 'supports', [['2', 0.1]], 1),
      fac('f', '스피드', 1),
    ]);
    s = pickAll(s, 'cards', true);
    expect(summaryOf(s)).toMatchObject({ cards: 1, supports: 0, factors: 1 });
    const p = payloadOf(s);
    // 반영하는 동안 새 후보가 들어온다
    s = applyEvent(s, cand('c', 'cards', [['3', 0.9]]));
    s = clearApplied(s, [...p.keys.cards, ...p.keys.supports]);
    expect(rowsOf(s, 'cards').map((r) => r.key)).toEqual(['c']);
    expect(rowsOf(s, 'supports')).toHaveLength(1);
    expect(factorRows(s)).toHaveLength(1);
    s = applyEvent(s, { type: 'individual-change', at: 3 });
    expect(s.individualChange).toBe(true);
  });

  it('반영 전 변경 요약: 새 보유와 돌파 변경(큰 값·미입력 채움)', () => {
    const s = run([
      cand('a', 'cards', [['1001', 0.9]]),
      cand('b', 'cards', [['1002', 0.9]]),
      cand('c', 'supports', [['30001', 0.9]], 3),
      cand('d', 'supports', [['30002', 0.9]], 1),
      cand('e', 'supports', [['30003', 0.9]], 2),
      cand('f', 'supports', [['30004', 0.9]], null),
      fac('g', '스피드', 3),
    ]);
    const owned = {
      cards: new Set(['1001']),
      ssr: new Map<string, 0 | 1 | 2 | 3 | 4 | null>([
        ['30001', 1],
        ['30002', 2],
        ['30003', null],
      ]),
    };
    expect(changeSummary(payloadOf(s), owned)).toEqual({ added: 2, limitBreaks: 2, factors: 1 });
  });
});

describe('인자 평가로 보내는 형식(T12 공유 타입)', () => {
  it('캡처 색은 인자 분류 후보로, 흰색은 빼고, 일치도는 0~100', () => {
    expect(
      toFactorEntryInput({
        name: '스피드',
        stars: 3,
        colorCategory: 'blue',
        confidence: 0.756,
        raw: 'x',
      }),
    ).toEqual({
      name: '스피드',
      stars: 3,
      colorCategory: 'stat',
      raw: 'x',
      confidence: 76,
    });
    expect(toFactorEntryInput({ name: '코너 회복○', stars: 1, colorCategory: 'white' })).toEqual({
      name: '코너 회복○',
      stars: 1,
    });
  });
});

describe('목록 끝 요약(CAP-03)', () => {
  const end = (target: 'cards' | 'supports' | 'factors'): RecognitionEvent => ({
    type: 'list-end',
    at: 9,
    target,
  });
  const owned = {
    cards: new Set(['100101']),
    ssr: new Map<string, 0 | 1 | 2 | 3 | 4 | null>([['30001', 2]]),
  };

  it('list-end가 오면 그 대상만 표시하고, 인자 목록 끝과 후보 없는 대상은 무시한다', () => {
    let s = applyEvent(emptyLive(), cand('a', 'cards', [['100101', 0.9]]));
    s = applyEvent(s, fac('f', '스피드', 3));
    s = applyEvent(s, end('cards'));
    s = applyEvent(s, end('factors'));
    s = applyEvent(s, end('supports'));
    expect([...s.listEnd]).toEqual(['cards']);
    expect(applyEvent(s, end('cards'))).toBe(s);
  });

  it('선택한 후보 중 보유에 없던 종류만 센다(같은 id는 하나)', () => {
    let s = emptyLive();
    s = applyEvent(s, cand('a', 'cards', [['100101', 0.9]]));
    s = applyEvent(s, cand('b', 'cards', [['100201', 0.9]]));
    s = applyEvent(s, cand('c', 'cards', [['100201', 0.8]]));
    s = applyEvent(s, cand('d', 'cards', [['100301', 0.2]])); // 기준 미만, 선택 안 됨
    s = applyEvent(s, cand('e', 'supports', [['30001', 0.9]], 3));
    s = applyEvent(s, cand('f', 'supports', [['30002', 0.9]], 0));
    expect(newKindsOf(s, 'cards', owned)).toBe(1);
    expect(newKindsOf(s, 'supports', owned)).toBe(1);
  });

  it('닫으면 그 대상만 사라지고, 목록을 비우면 모두 사라진다', () => {
    let s = applyEvent(emptyLive(), cand('a', 'cards', [['100101', 0.9]]));
    s = applyEvent(s, cand('b', 'supports', [['30001', 0.9]], 1));
    s = applyEvent(applyEvent(s, end('cards')), end('supports'));
    s = dismissListEnd(s, 'cards');
    expect([...s.listEnd]).toEqual(['supports']);
    expect(dismissListEnd(s, 'cards')).toBe(s);
    expect(emptyLive(s.threshold).listEnd.size).toBe(0);
  });
});

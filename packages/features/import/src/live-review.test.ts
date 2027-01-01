import { describe, expect, it } from 'vitest';
import type { RecognitionEvent } from '@uma/schema/capture';
import {
  applyEvent,
  changeSummary,
  chooseCandidate,
  clearApplied,
  editFactor,
  editLimitBreak,
  emptyLive,
  factorName,
  factorGroups,
  factorRows,
  includePerson,
  isNewRow,
  isPicked,
  newSummary,
  payloadOf,
  ownFactors,
  pickAll,
  rowsOf,
  setThreshold,
  summaryOf,
  toFactorEntryInput,
  togglePick,
  typedName,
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
      individuals: [],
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
    expect(p.individuals[0]!.keys).toEqual(['a']);
    expect(p.individuals[0]!.factors[0]).toMatchObject({
      name: '스피드',
      stars: 3,
      colorCategory: 'blue',
      confidence: 1,
    });
    expect(p.individuals[0]!.factors[0]!.raw).toHaveLength(200);
    expect(factorRows(clearApplied(s, p.individuals[0]!.keys)).map((r) => r.key)).toEqual(['b']);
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
    expect(payloadOf(s).individuals[0]!.factors.map((f) => [f.name, f.stars])).toEqual([
      ['스피드', 3],
      ['근성', 3],
      ['지능', 2],
    ]);
  });

  it('전체 선택·반영 후 정리', () => {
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

describe('보유에 없던 N종(CAP-03)', () => {
  const owned = { cards: new Set(['100101']), ssr: new Map([['30001', 2 as const]]) };
  const s0 = [
    cand('a', 'cards', [['100101', 0.9]], undefined, 1),
    cand('b', 'cards', [['100201', 0.9]], undefined, 2),
    cand('c', 'cards', [['100301', 0.3]], undefined, 3),
    // 추적이 끊겨 같은 카드가 두 행
    cand('d', 'cards', [['100201', 0.8]], undefined, 4),
    cand('e', 'supports', [['30001', 0.9]], 3, 5),
    cand('f', 'supports', [['30002', 0.9]], null, 6),
  ].reduce(applyEvent, emptyLive(0.5));

  it('대표(또는 고른) 후보가 보유에 없으면 새 행이다', () => {
    const rows = rowsOf(s0, 'cards');
    expect(rows.map((r) => isNewRow(r, owned))).toEqual([false, true, true, true]);
    // 다른 후보를 고르면 그 id 기준
    const s1 = applyEvent(
      s0,
      cand(
        'a',
        'cards',
        [
          ['100101', 0.9],
          ['100401', 0.5],
        ],
        undefined,
        1,
      ),
    );
    const r = rowsOf(chooseCandidate(s1, 'a', '100401'), 'cards')[0]!;
    expect(isNewRow(r, owned)).toBe(true);
  });

  it('같은 id는 한 번 세고, 선택된 것과 숨은(미출시) 것을 따로 센다', () => {
    expect(newSummary(s0, 'cards', owned, (id) => id === '100301')).toEqual({
      kinds: 2,
      picked: 1,
      hidden: 1,
    });
    expect(newSummary(s0, 'supports', owned)).toEqual({ kinds: 1, picked: 1, hidden: 0 });
    // 사용자가 끈 행은 picked에서 빠진다
    const off = togglePick(togglePick(s0, 'b', false), 'd', false);
    expect(newSummary(off, 'cards', owned).picked).toBe(0);
  });

  it('이름을 쓰는 동안 띄어쓰기와 빈 칸을 지키고, 보낼 때 다듬는다(D275)', () => {
    let s = run([fac('f1', '엉뚱', 2)]);
    s = editFactor(s, 'f1', { name: '가을 ' });
    expect(typedName(s.factors.get('f1')!)).toBe('가을 ');
    expect(factorName(s.factors.get('f1')!)).toBe('가을');
    expect(payloadOf(s).individuals[0]!.factors.map((f) => f.name)).toEqual(['가을']);
    s = editFactor(s, 'f1', { name: ' ' });
    expect(typedName(s.factors.get('f1')!)).toBe(' ');
    expect(factorName(s.factors.get('f1')!)).toBeNull();
    expect(payloadOf(s).individuals).toEqual([]);
  });
});

describe('인자를 사람마다 묶기', () => {
  type Owner = NonNullable<Extract<RecognitionEvent, { type: 'factor' }>['owner']>;
  /** 사람 id의 몇 번째 줄 */
  const of = (id: string, role: Owner['role'], row: number, column: 0 | 1 = 0): Owner => ({
    id,
    role,
    cardId: role === 'self' ? '111601' : null,
    ...(role === 'unknown' && { self: '1.0' }),
    row,
    column,
  });
  const owned = (key: string, name: string | null, stars: 1 | 2 | 3, owner: Owner, votes = 3) => ({
    ...(fac(key, name, stars, false, votes) as Extract<RecognitionEvent, { type: 'factor' }>),
    owner,
  });
  const list = () =>
    run([
      owned('b', '마일', 2, of('1.0', 'self', 0, 1)),
      owned('p', '스피드', 3, of('1.1', 'ancestor', 0)),
      owned('a', '스태미나', 3, of('1.0', 'self', 0)),
      owned('u', '터 다지기', 1, of('2.u', 'unknown', 0)),
    ]);
  const sent = (s: ReturnType<typeof list>) =>
    payloadOf(s).individuals.map((x) => [x.cardId, x.factors.map((f) => f.name)]);

  it('화면의 줄 순서로 묶고, 저절로 고르는 것은 본인뿐이다', () => {
    const s = list();
    expect(factorGroups(s).map((g) => [g.role, g.rows.map((r) => r.key)])).toEqual([
      ['self', ['a', 'b']],
      ['ancestor', ['p']],
      ['unknown', ['u']],
    ]);
    expect(sent(s)).toEqual([['111601', ['스태미나', '마일']]]);
    // 전체 선택도 담지 않은 사람은 건드리지 않는다
    expect(sent(pickAll(s, 'factors', true))).toEqual(sent(s));
  });

  it('담겠다고 한 계승 근원은 다른 개체로, 본인 것이라고 한 줄은 본인에 넣는다', () => {
    let s = includePerson(list(), '1.1', true);
    expect(sent(s)).toEqual([
      ['111601', ['스태미나', '마일']],
      [null, ['스피드']],
    ]);
    s = includePerson(includePerson(s, '1.1', false), '2.u', true);
    expect(sent(s)).toEqual([['111601', ['스태미나', '마일', '터 다지기']]]);
  });

  it('버블에는 저장할 본인 인자와, 확실하지 않아 빠지는 줄을 센다', () => {
    expect(ownFactors(emptyLive())).toBeNull();
    // 본인 둘은 저장되고, 누구 것인지 모르는 줄은 확인할 것이다
    expect(ownFactors(list())).toEqual({
      people: [{ person: '1.0', cardId: '111601' }],
      ready: 2,
      check: 1,
    });
    // 담은 계승 근원은 세지 않는다
    expect(ownFactors(includePerson(list(), '1.1', true))!.ready).toBe(2);
    expect(ownFactors(includePerson(list(), '2.u', true))).toMatchObject({ ready: 3, check: 0 });
    expect(ownFactors(includePerson(list(), '2.u', false))).toMatchObject({ ready: 2, check: 0 });
    // 이름을 못 읽은 줄은 세고, 사용자가 뺀 줄은 세지 않는다
    let s = applyEvent(list(), owned('n', null, 2, of('1.0', 'self', 1)));
    expect(ownFactors(s)!.check).toBe(2);
    s = togglePick(s, 'n', true);
    expect(ownFactors(s)).toMatchObject({ ready: 2, check: 2 });
    expect(ownFactors(togglePick(s, 'n', false))!.check).toBe(1);
  });

  it('누구의 것인지도 이름도 모르는 줄은, 이름을 읽거나 적을 때까지 세지 않는다(D494)', () => {
    const blank = owned('n', null, 2, of('3.u', 'unknown', 0));
    let s = applyEvent(list(), blank);
    expect(ownFactors(s)).toMatchObject({ ready: 2, check: 1 });
    expect(ownFactors(applyEvent(emptyLive(), blank))).toBeNull();
    // 가져오기 화면에는 그대로 보인다
    expect(
      factorGroups(s)
        .at(-1)!
        .rows.map((r) => r.key),
    ).toEqual(['n']);
    s = applyEvent(s, owned('n', '직선 달인', 2, of('3.u', 'unknown', 0)));
    expect(ownFactors(s)).toMatchObject({ ready: 2, check: 2 });
  });

  it('이름 없이 반영한 칸에 온 줄은 받지 않되, 뒤에 읽힌 다른 사람의 이름은 버리지 않는다(D494)', () => {
    let s = list();
    s = clearApplied(s, payloadOf(s).individuals[0]!.keys);
    s = applyEvent(s, owned('새', null, 2, of('1.0', 'self', 0, 1)));
    expect(factorRows(s).map((r) => r.key)).toEqual(['p', 'u']);
    // 이름이 읽히며 다른 사람의 줄로 밝혀졌다
    const b = { ...of('2.0', 'self', 8), cardId: '110501' };
    expect(sent(applyEvent(s, owned('새', '근성', 2, b)))).toEqual([['110501', ['근성']]]);
    // 같은 칸을 다시 읽은 것이면 여전히 받지 않는다
    const again = applyEvent(s, owned('새', '마일', 2, of('1.0', 'self', 0, 1)));
    expect(factorRows(again).map((r) => r.key)).toEqual(['p', 'u']);
  });

  it('반영할 때 함께 지운 이름 없는 줄에서, 뒤에 읽힌 다른 사람의 이름을 버리지 않는다(D494)', () => {
    const b = { ...of('2.0', 'self', 8), cardId: '110501' };
    const named = owned('n', '근성', 2, b);
    for (const at of [of('1.0', 'self', 0), of('2.u', 'unknown', 0)]) {
      const was = applyEvent(includePerson(list(), '2.u', true), owned('n', null, 3, at));
      const { keys } = payloadOf(was).individuals[0]!;
      expect(keys).toContain('n');
      const s = clearApplied(was, keys);
      expect(factorRows(s).map((r) => r.key)).toEqual(['p']);
      expect(sent(applyEvent(s, named))).toEqual([['110501', ['근성']]]);
      // 저장을 기다리는 사이에 읽혔어도 남긴다
      expect(sent(clearApplied(applyEvent(was, named), keys, was))).toEqual([['110501', ['근성']]]);
    }
  });

  it('반영할 때 함께 지운 이름 없는 줄을 같은 칸에서 다시 읽으면 받지 않는다(D494)', () => {
    let s = applyEvent(list(), owned('n', null, 3, of('1.0', 'self', 0)));
    s = clearApplied(s, payloadOf(s).individuals[0]!.keys);
    for (const name of [null, '스태미나'])
      s = applyEvent(s, owned('n', name, 3, of('1.0', 'self', 0)));
    expect(factorRows(s).map((r) => r.key)).toEqual(['p', 'u']);
  });

  it('더 보고 본인의 줄로 밝혀지면 묻지 않고 옮긴다', () => {
    const s = applyEvent(list(), owned('u', '터 다지기', 1, of('1.0', 'self', 1)));
    expect(factorGroups(s).map((g) => g.role)).toEqual(['self', 'ancestor']);
    expect(sent(s)).toEqual([['111601', ['스태미나', '마일', '터 다지기']]]);
  });

  it('같은 칸을 두 번 읽었으면 더 믿을 만한 줄 하나만 보이고, 반영하면 둘 다 지운다', () => {
    const s = applyEvent(list(), owned('a2', '스태미너', 2, of('1.0', 'self', 0), 1));
    const [self] = factorGroups(s);
    expect(self!.rows.map((r) => r.key)).toEqual(['a', 'b']);
    const { keys } = payloadOf(s).individuals[0]!;
    expect(factorRows(clearApplied(s, keys)).map((r) => r.key)).toEqual(['p', 'u']);
  });

  it('고른 줄이 담지 않은 계승 근원의 것으로 밝혀지면 보내지 않는다', () => {
    let s = togglePick(list(), 'u', true);
    expect(sent(s)[0]![1]).toContain('터 다지기');
    s = applyEvent(s, owned('u', '터 다지기', 1, of('1.1', 'ancestor', 3)));
    expect(sent(s)).toEqual([['111601', ['스태미나', '마일']]]);
    // 빼기로 한 모르는 줄도
    s = includePerson(togglePick(list(), 'u', true), '2.u', false);
    expect(sent(togglePick(s, 'u', true))).toEqual([['111601', ['스태미나', '마일']]]);
  });

  it('반영한 줄은 주인이 바뀌거나 같은 칸을 다시 읽어도 돌아오지 않는다', () => {
    let s = includePerson(list(), '2.u', true);
    s = clearApplied(s, payloadOf(s).individuals[0]!.keys);
    s = applyEvent(s, owned('u', '터 다지기', 1, of('1.0', 'self', 1)));
    s = applyEvent(s, owned('다시', '스태미나', 3, of('1.0', 'self', 0)));
    expect(sent(s)).toEqual([]);
    // 아직 반영하지 않은 칸은 받는다
    s = applyEvent(s, owned('새', '직선 달인', 2, of('1.0', 'self', 5)));
    expect(sent(s)).toEqual([['111601', ['직선 달인']]]);
  });

  it('고친 줄은 전체 선택 뒤에 같은 칸을 더 많이 읽어도 밀리지 않는다', () => {
    let s = applyEvent(list(), owned('a2', '스태미너', 3, of('1.0', 'self', 0), 2));
    s = editFactor(pickAll(s, 'factors', true), 'a', { name: '근성' });
    s = applyEvent(s, owned('a2', '스태미너', 3, of('1.0', 'self', 0), 9));
    expect(sent(s)).toEqual([['111601', ['근성', '마일']]]);
  });

  it('본인 것이라고 한 줄은 뒤에 연 다른 개체가 아니라, 그때 열려 있던 본인에 넣는다', () => {
    const b = owned('z', '파워', 3, { ...of('9.0', 'self', 0), cardId: '110501' });
    const s = includePerson(applyEvent(list(), b), '2.u', true);
    expect(sent(s)).toEqual([
      ['111601', ['스태미나', '마일', '터 다지기']],
      ['110501', ['파워']],
    ]);
  });

  it('반영한 모르는 줄의 자리에 새로 읽은 줄이 와도 받는다', () => {
    let s = includePerson(list(), '2.u', true);
    s = clearApplied(s, payloadOf(s).individuals[0]!.keys);
    s = applyEvent(s, owned('새', '직선 달인', 2, of('2.u', 'unknown', 0)));
    expect(sent(s)).toEqual([[null, ['직선 달인']]]);
  });

  it('반영한 모르는 줄이 본인의 칸으로 밝혀지면 그 칸을 새 줄로 다시 읽어도 받지 않는다', () => {
    let s = includePerson(list(), '2.u', true);
    s = clearApplied(s, payloadOf(s).individuals[0]!.keys);
    // 밝혀지기 전에 새 줄로 먼저 읽어 두었어도 뺀다
    s = applyEvent(s, owned('먼저', '터 다지기', 1, of('1.0', 'self', 1)));
    s = applyEvent(s, owned('u', '터 다지기', 1, of('1.0', 'self', 1)));
    expect(sent(s)).toEqual([]);
    s = applyEvent(s, owned('다시', '터 다지기', 1, of('1.0', 'self', 1)));
    expect(sent(s)).toEqual([]);
  });

  it('전체 해제는 아직 답하지 않은 줄에서 고른 것도 끈다', () => {
    const s = togglePick(list(), 'u', true);
    expect(sent(s)[0]![1]).toContain('터 다지기');
    expect(sent(pickAll(s, 'factors', false))).toEqual([]);
  });
});

describe('사용자가 보고 고른 줄(확인함)', () => {
  const confirmed = (s: ReturnType<typeof run>) =>
    payloadOf(s).individuals.flatMap((x) =>
      x.factors.filter((f) => f.confirmed).map((f) => f.name),
    );
  const s0 = run([fac('a', '스피드', 3), fac('b', '마일', 2)]);

  it('저절로 골라졌거나 한꺼번에 고른 줄은 확인으로 넘기지 않는다', () => {
    expect(payloadOf(s0).individuals[0]!.factors).toHaveLength(2);
    expect(confirmed(s0)).toEqual([]);
    expect(confirmed(pickAll(s0, 'factors', true))).toEqual([]);
  });

  it('직접 고르거나 고친 줄만 확인으로 넘긴다. 뒤의 전체 선택은 그대로 둔다', () => {
    let s = togglePick(togglePick(s0, 'a', false), 'a', true);
    s = editFactor(s, 'b', { stars: 1 });
    expect(confirmed(s)).toEqual(['스피드', '마일']);
    expect(confirmed(pickAll(s, 'factors', true))).toEqual(['스피드', '마일']);
    expect(toFactorEntryInput(payloadOf(s).individuals[0]!.factors[0]!).confirmed).toBe(true);
    // 껐다가 전체 선택으로 켜진 줄은 다시 본 것이 아니다
    s = pickAll(pickAll(s, 'factors', false), 'factors', true);
    expect(confirmed(s)).toEqual([]);
  });

  it('고른 뒤에 다르게 읽히면 확인이 아니고, 다시 고르면 확인이다', () => {
    let s = applyEvent(togglePick(s0, 'a', true), fac('a', '스피드', 2));
    expect(confirmed(s)).toEqual([]);
    s = togglePick(s, 'a', true);
    expect(confirmed(s)).toEqual(['스피드']);
  });
});

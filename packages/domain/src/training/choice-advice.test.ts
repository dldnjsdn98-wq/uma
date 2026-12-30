import { describe, expect, it } from 'vitest';
import type { EventReward, TrainingEvent, TrainingEventsFile } from '@uma/schema/data';
import {
  buildEventIndex,
  choiceAdvice,
  choiceOutcome,
  replay,
  type ChoiceAdviceInput,
  type TrainingEntry,
} from './index.ts';

type Outcome = [when: string | null, ...rewards: EventReward[]];
const hint = (skillId: string, more: object = {}): EventReward => ({
  type: 'skillHint',
  skillId,
  nameKo: `스킬${skillId}`,
  hintLv: 1,
  ...more,
});
const energy = (value: number, max?: number): EventReward => ({
  type: 'energy',
  value,
  ...(max != null ? { max } : {}),
});
const stat = (s: 'speed' | 'power' | 'all', value: number): EventReward => ({
  type: 'stat',
  stat: s,
  value,
});
const bad = { type: 'status', nameKo: '살찜 주의', gain: true, random: true } as EventReward;
const END: EventReward = { type: 'chainEnd' };
const nothing: EventReward = { type: 'bond', target: null, value: 5 };

const event = (choices: Outcome[][], over: Partial<TrainingEvent> = {}): TrainingEvent => ({
  id: 'e1',
  nameKo: '첫 번째 이야기의 시작',
  step: null,
  condition: null,
  jpRef: null,
  choices: choices.map((outcomes, index) => ({
    index,
    label: `${index + 1}번 문구를 고른다`,
    kind: 'choice',
    outcomes: outcomes.map(([when, ...rewards]) => ({ when, rewards, raw: [] })),
  })),
  ...over,
});
const later = (...skills: string[]) =>
  event([[[null, ...skills.map((s) => hint(s))]]], { id: 'e2', nameKo: '두 번째 이야기', step: 2 });

/** 필수 = r로 시작, 핵심 = k로 시작 */
const gradeOf = (id: string) => (id[0] === 'r' ? 'required' : id[0] === 'k' ? 'core' : 'support');
function inputOf(
  events: TrainingEvent[],
  over: Partial<Omit<ChoiceAdviceInput, 'state'>> = {},
  log: object[] = [],
) {
  const index = buildEventIndex({
    supports: [{ id: '30001', file: { items: events } as unknown as TrainingEventsFile }],
  });
  const base = [
    { kind: 'deck', deck: { supports: ['30001'] } },
    ...log,
    { kind: 'event', title: events[0]!.nameKo, choices: [], key: 'c:event:e1' },
  ].map((b, i) => ({ key: `m${i}`, at: i * 100, ...b, seq: i + 1 }) as unknown as TrainingEntry);
  return {
    state: replay(base, { events: index }),
    events: index,
    tiers: null,
    gradeOf: gradeOf as ChoiceAdviceInput['gradeOf'],
    energy: null,
    mood: null,
    gaps: null,
    ...over,
  };
}
const advise = (...a: Parameters<typeof inputOf>) => choiceAdvice(inputOf(...a));
const outcome = (...a: Parameters<typeof inputOf>) => choiceOutcome(inputOf(...a));
const picked = (...a: Parameters<typeof advise>) => {
  const x = advise(...a);
  return x && [x.choiceIndex, x.reason.kind];
};

describe('선택지 추천(TRN-15): 못 받은 힌트', () => {
  it('필수가 핵심보다 먼저고, 그다음은 핵심이 많은 쪽, 갈리지 않는 쪽이다', () => {
    expect(advise([event([[[null, hint('k1'), hint('k2')]], [[null, hint('r1')]]])])).toMatchObject(
      {
        choiceIndex: 1,
        reason: { kind: 'hint', grade: 'required', names: ['스킬r1'] },
      },
    );
    const more = [event([[[null, hint('k1')]], [[null, hint('k1'), hint('k2')]]])];
    expect(picked(more)).toEqual([1, 'hint']);
    const split: Outcome[] = [
      ['성공 시', hint('k1')],
      ['실패 시', nothing],
    ];
    expect(picked([event([split, [[null, hint('k2')]]])])).toEqual([1, 'hint']);
    expect(advise([event([split, [[null, nothing]]])])).toMatchObject({
      choiceIndex: 0,
      branched: true,
    });
  });

  it('확률로 받는 힌트는 갈린다고 적고, 앱이 모르는 조건에 달린 힌트는 세지 않는다', () => {
    const extra: Outcome[] = [
      [null, nothing],
      ['정열 존 상태일 때', hint('k1')],
    ];
    const chance: Outcome[] = [[null, hint('k1', { random: true })]];
    expect(advise([event([chance, [[null, nothing]]])])).toMatchObject({
      choiceIndex: 0,
      branched: true,
    });
    expect(advise([event([extra, [[null, nothing]]])])).toBeNull();
    const byDeck: Outcome[] = [
      ['스마트 팔콘 편성 시', hint('r1'), hint('k1')],
      ['스마트 팔콘 미편성 시', hint('k1')],
    ];
    expect(advise([event([byDeck, [[null, nothing]]])])).toMatchObject({
      reason: { names: ['스킬k1'] },
      branched: false,
    });
    expect(
      picked([
        event([
          byDeck.slice(0, 1).concat([['스마트 팔콘 미편성 시', nothing]]),
          [[null, hint('k2')]],
        ]),
      ]),
    ).toEqual([1, 'hint']);
  });

  it('갈리는 결과의 힌트는 함께 세지 않는다', () => {
    const either: Outcome[] = [
      ['성공 시', hint('k1')],
      ['실패 시', hint('k2')],
    ];
    // 하나만 받는 것끼리는 확실한 쪽
    expect(picked([event([either, [[null, hint('k3')]]])])).toEqual([1, 'hint']);
  });

  it('이미 받은 힌트와 배운 스킬, 목표가 아닌 스킬로는 권하지 않는다', () => {
    const e = [event([[[null, hint('k1')]], [[null, hint('x1')]]])];
    expect(picked(e)).toEqual([0, 'hint']);
    expect(picked(e, {}, [{ kind: 'set-hint', skillId: 'k1', hintLv: 1 }])).toBeNull();
    expect(picked(e, {}, [{ kind: 'set-acquired', skillId: 'k1', acquired: true }])).toBeNull();
    expect(picked(e, { gradeOf: () => null })).toBeNull();
    expect(picked(e, { excluded: new Set(['k1']) })).toBeNull();
  });

  it('해로운 효과가 있어도 힌트가 이유이면 권하고, 무엇이 해로운지 함께 준다', () => {
    const e = [event([[[null, hint('k1'), bad]], [[null, nothing]]])];
    expect(advise(e)).toMatchObject({ choiceIndex: 0, harm: { statuses: ['살찜 주의'] } });
    const weak = { type: 'skill', skillId: null, nameKo: '코너 회복×' } as EventReward;
    const s = [event([[[null, hint('k1'), weak]], [[null, nothing]]])];
    expect(advise(s)!.harm.statuses).toEqual(['코너 회복×']);
  });

  it('똑같이 앞서면 그것들만 다음 이유로 견준다', () => {
    const three = [
      event([[[null, hint('k1')]], [[null, hint('k1'), energy(20)]], [[null, energy(30)]]]),
    ];
    expect(picked(three)).toBeNull();
    expect(picked(three, { energy: 30 })).toEqual([1, 'energy']);
  });
});

describe('선택지 추천(TRN-15): 연속 이벤트', () => {
  const chain = (ends: Outcome[], goes: Outcome[]) => event([ends, goes], { step: 1 });

  it('뒤 단계에 핵심 스킬이 남았으면 끊지 않는 쪽이다', () => {
    const now = chain([[null, energy(20), END]], [[null, nothing]]);
    expect(advise([now, later('k1')])).toMatchObject({
      choiceIndex: 1,
      reason: { kind: 'chain', grade: 'core', names: ['스킬k1'] },
      branched: false,
    });
    expect(advise([now, later('x1')])).toBeNull();
    const gotIt = [{ kind: 'set-hint', skillId: 'k1', hintLv: 1 }];
    expect(advise([now, later('k1')], {}, gotIt)).toBeNull();
  });

  it('끊어야 받는 힌트가 뒤 단계에도 있으면 끊지 않는다. 없으면 끊긴다고 알리고 권한다', () => {
    const now = chain([[null, hint('k1'), END]], [[null, nothing]]);
    expect(picked([now, later('k1')])).toEqual([1, 'chain']);
    expect(advise([now, later('k2')])).toMatchObject({
      choiceIndex: 0,
      reason: { kind: 'hint' },
      harm: { chainEnds: 'sure' },
    });
    // 핵심을 받으려고 뒤 단계의 필수를 버리지 않는다
    expect(advise([now, later('r1')])).toMatchObject({
      choiceIndex: 1,
      reason: { kind: 'chain', grade: 'required' },
    });
    const risky = chain([[null, END]], [[null, bad]]);
    expect(advise([risky, later('k1')])).toBeNull();
  });
});

describe('선택지 추천(TRN-15): 체력, 의욕, 모자란 스탯', () => {
  const rest = [event([[[null, energy(30)]], [[null, stat('speed', 20)]]])];

  it('체력이 50 이하일 때만 회복하는 쪽이다. 모르면 권하지 않는다', () => {
    expect(advise(rest, { energy: 50 })).toMatchObject({
      choiceIndex: 0,
      reason: { kind: 'energy', energy: 50, gain: 30 },
    });
    expect(advise(rest, { energy: 51 })).toBeNull();
    expect(advise(rest)).toBeNull();
  });

  it('적어도 회복하는 양으로 견준다. 차이가 작거나 나쁜 상태가 붙으면 권하지 않는다', () => {
    const range = [event([[[null, energy(-5, 30)]], [[null, energy(10)]]])];
    expect(picked(range, { energy: 20 })).toEqual([1, 'energy']);
    expect(
      picked([event([[[null, energy(10)]], [[null, energy(13)]]])], { energy: 20 }),
    ).toBeNull();
    const eat = [event([[[null, energy(30), bad]], [[null, energy(10)]]])];
    expect(picked(eat, { energy: 20 })).toBeNull();
  });

  it('의욕이 부조 이하이면 올려 주는 쪽이다', () => {
    const up = [event([[[null, nothing]], [[null, { type: 'mood', value: 1 }]]])];
    expect(picked(up, { mood: 'bad' })).toEqual([1, 'mood']);
    expect(picked(up, { mood: 'normal' })).toBeNull();
  });

  it('목표에 모자란 스탯을 10 이상 더 채우는 쪽이다. 남은 만큼만 센다', () => {
    const two = [event([[[null, stat('speed', 20)]], [[null, stat('power', 20)]]])];
    expect(advise(two, { gaps: [{ stat: 'power', gap: 300 }] })).toMatchObject({
      choiceIndex: 1,
      reason: { kind: 'stat', fills: [{ stat: 'power', gain: 20 }] },
    });
    const both = [
      { stat: 'power' as const, gap: 300 },
      { stat: 'speed' as const, gap: 200 },
    ];
    expect(advise(two, { gaps: both })).toBeNull();
    expect(advise(two, { gaps: [{ stat: 'power', gap: 5 }] })).toBeNull();
    const all = [event([[[null, stat('all', 8)]], [[null, stat('power', 5)]]])];
    expect(picked(all, { gaps: both })).toEqual([0, 'stat']);
  });

  it('신년 이벤트는 체력이 넉넉하면 Pt나 모자란 스탯이다', () => {
    const pt: EventReward = { type: 'skillPt', value: 35 };
    const visit = (nameKo: string) => [
      event([[[null, energy(30)]], [[null, stat('all', 8)]], [[null, pt]]], { nameKo }),
    ];
    const of = (over: object, nameKo = '새해 첫 참배') => picked(visit(nameKo), over);
    const gaps = [
      { stat: 'speed', gap: 300 },
      { stat: 'power', gap: 300 },
    ];
    expect(of({ energy: 50 })).toEqual([0, 'energy']);
    expect(of({ energy: 51 })).toEqual([2, 'skillPt']);
    expect(of({ energy: 80, gaps })).toEqual([1, 'stat']);
    expect(of({ energy: 80, gaps, ptGap: 100 })).toEqual([2, 'skillPt']);
    expect(of({ energy: 80, gaps, factorRun: true })).toEqual([2, 'skillPt']);
    expect(of({ energy: 80, gaps: [{ stat: 'speed', gap: 5 }] })).toEqual([2, 'skillPt']);
    expect(of({ energy: 80, gaps: [{ stat: 'speed', gap: 300 }], ptGap: 0 })).toEqual([1, 'stat']);
    expect(of({ energy: 80, gapsUnread: true })).toBeNull();
    // 체력을 모르거나 다른 이벤트면 전과 같다
    expect(of({ gaps })).toBeNull();
    expect(of({ energy: 80, gaps }, '첫 번째 이야기의 시작')).toBeNull();
  });

  it('체력을 10 이상 덜 받는 선택지는 스탯만으로 권하지 않는다', () => {
    const cost = [event([[[null, stat('speed', 20), energy(-10)]], [[null, nothing]]])];
    expect(picked(cost, { gaps: [{ stat: 'speed', gap: 300 }] })).toBeNull();
    const mood = [
      event([[[null, stat('speed', 20), { type: 'mood', value: -1 }]], [[null, nothing]]]),
    ];
    expect(picked(mood, { gaps: [{ stat: 'speed', gap: 300 }] })).toBeNull();
    // 힌트가 먼저다
    const mixed = [event([[[null, stat('speed', 20)]], [[null, hint('k1')]]])];
    expect(picked(mixed, { gaps: [{ stat: 'speed', gap: 300 }] })).toEqual([1, 'hint']);
  });
});

describe('선택지 추천(TRN-15): 권하지 않는 때', () => {
  const e = [event([[[null, hint('k1')]], [[null, nothing]]])];
  const planned = (auto?: true) => ({
    kind: 'plan-choices',
    choices: [
      { cardId: '30001', eventId: 'e1', choiceIndex: 1, skillIds: [], ...(auto ? { auto } : {}) },
    ],
  });

  it('덱에서 정한 선택지가 있으면 내지 않는다. 자동 단계는 사용자가 정한 것이 아니다', () => {
    expect(advise(e, {}, [planned()])).toBeNull();
    expect(picked(e, {}, [planned(true)])).toEqual([0, 'hint']);
  });

  it('시나리오 공략의 추천 선택과 문구가 맞으면 그것을 따른다. 맞지 않으면 없는 것과 같다', () => {
    const guide = (...choices: string[]) => ({ gimmicks: [{ name: 'With 이벤트', choices }] });
    const [first] = e;
    const named = [
      {
        ...first!,
        choices: first!.choices.map((c, k) => ({
          ...c,
          label: ['그래스 원더', '엘 콘도르 파사'][k]!,
        })),
      },
    ];
    expect(advise(named, guide('엘 콘도르 파사'))).toMatchObject({
      choiceIndex: 1,
      reason: { kind: 'guide', name: 'With 이벤트' },
    });
    expect(picked(named, guide('휴식'))).toEqual([0, 'hint']);
    const other = [
      {
        ...named[0]!,
        choices: named[0]!.choices.map((c) => ({ ...c, label: `${c.label}를 믿어보자` })),
      },
    ];
    expect(picked(other, guide('엘 콘도르 파사'))).toEqual([0, 'hint']);
  });

  it('이미 골라 결과를 읽었거나, 제목이 확실하지 않거나, 결과를 모르는 선택지가 있으면 내지 않는다', () => {
    const index = buildEventIndex({
      supports: [{ id: '30001', file: { items: e } as unknown as TrainingEventsFile }],
    });
    const run = (title: string, ...more: object[]) => {
      const log = [{ kind: 'event', title, choices: [], key: 'c:event:e1' }, ...more];
      const state = replay(
        log.map((b, i) => ({ at: i, key: `x${i}`, ...b, seq: i + 1 }) as unknown as TrainingEntry),
        { events: index },
      );
      const none = { tiers: null, energy: null, mood: null, gaps: null };
      return choiceAdvice({ state, events: index, gradeOf: () => 'core', ...none });
    };
    expect(run('첫 번째 이야기의 시작')).not.toBeNull();
    expect(run('첫 번재 이야가의 시작')).toBeNull();
    const result = { kind: 'hint', text: '아무 스킬의 힌트 Lv이 1 올랐다', key: 'c:hint:e1:1' };
    expect(run('첫 번째 이야기의 시작', result)).toBeNull();
    // 같은 화면을 새 기록으로 다시 읽어도 이미 고른 것이다
    const hud = {
      kind: 'hud',
      dateText: '클래식급 4월 후반',
      turnsLeft: null,
      stats: [300, 300, 300, 300, 300],
      skillPt: 1,
    };
    const again = { kind: 'event', title: '첫 번째 이야기의 시작', choices: [], key: 'c:event:e2' };
    expect(
      run('첫 번째 이야기의 시작', hud, { ...again, key: 'c:event:e3' }, result, again),
    ).toBeNull();
    const raw = event([[[null, hint('k1')]], [[null, nothing]]]);
    raw.choices[0]!.outcomes[0]!.raw = ['『공회전』 스킬 획득'];
    expect(advise([raw])).toBeNull();
    expect(advise([event([[[null, hint('k1')]], [[null]]])])).toBeNull();
    expect(advise([event([[[null, hint('k1')]]])])).toBeNull();
  });
});

describe('선택지 추천(TRN-15): 인자작', () => {
  const run = (events: TrainingEvent[], over: Parameters<typeof advise>[1] = {}) =>
    advise(events, { factorRun: true, ...over });
  it('필수·핵심이 아닌 힌트도 센다. 필수·핵심을 더 받는 쪽이 먼저고, 같으면 더 많이 받는 쪽이다', () => {
    const one = [event([[[null, nothing]], [[null, hint('a')]]])];
    expect(run(one)).toMatchObject({ choiceIndex: 1, reason: { grade: 'any', names: ['스킬a'] } });
    expect(advise(one)).toBeNull();
    const key = [event([[[null, hint('a'), hint('b'), hint('c')]], [[null, hint('k1')]]])];
    expect(run(key)).toMatchObject({ choiceIndex: 1, reason: { grade: 'core' } });
    const more = [event([[[null, hint('k1')]], [[null, hint('a'), hint('k2')]]])];
    expect(run(more)).toMatchObject({ choiceIndex: 1, reason: { names: ['스킬k2', '스킬a'] } });
    expect(advise(more)).toBeNull();
  });
  it('뺀 스킬과 불리한 스킬은 세지 않는다', () => {
    const e = [event([[[null, hint('a')]], [[null, nothing]]])];
    expect(run(e, { excluded: new Set(['a']) })).toBeNull();
    const weak = [event([[[null, hint('a', { nameKo: '코너 회복×' })]], [[null, nothing]]])];
    expect(run(weak)).toBeNull();
  });
  it('뒤 단계에 못 받은 힌트가 더 많으면 연속 이벤트를 끊지 않는다', () => {
    const chain = (now: string[], ...next: string[]) => [
      event([[[null, ...now.map((x) => hint(x)), END]], [[null, nothing]]], { step: 1 }),
      later(...next),
    ];
    expect(run(chain(['a'], 'b', 'c'))).toMatchObject({
      choiceIndex: 1,
      reason: { kind: 'chain', grade: 'any', names: ['스킬b', '스킬c'] },
    });
    // 뒤 단계의 선택지는 하나만 고를 수 있어, 갈리는 것을 모두 세지 않는다
    const either = [
      event([[[null, hint('a'), END]], [[null, nothing]]], { step: 1 }),
      event([[[null, hint('b')]], [[null, hint('c')]]], { id: 'e2', nameKo: '두 번째', step: 2 }),
    ];
    expect(run(either)).toMatchObject({ choiceIndex: 0, reason: { kind: 'hint' } });
    // 뒤에서 고르기에 따라 받을 수 있는 것은 모두 세고, 거기서 끊기면 그 뒤는 세지 않는다
    const step = (n: number, ...choices: Outcome[][]) =>
      event(choices, { id: `e${n}`, nameKo: `${n}번째 이야기`, step: n });
    const start = (...now: string[]) =>
      step(1, [[null, ...now.map((x) => hint(x)), END]], [[null, nothing]]);
    const first = (e: TrainingEvent) => ({ ...e, nameKo: '첫 번째 이야기의 시작' });
    const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((x): Outcome[] => [[null, hint(x)]]);
    expect(run([first(start('x')), step(2, a!, b!), step(3, a!, c!)])).toMatchObject({
      choiceIndex: 1,
    });
    const cut = (x: string): Outcome[] => [[null, hint(x), END]];
    const none: Outcome[] = [[null, nothing]];
    expect(
      run([
        first(start('x', 'y', 'z')),
        step(2, cut('b'), none),
        step(3, cut('c'), none),
        step(4, d!),
      ]),
    ).toMatchObject({ choiceIndex: 0 });
    // 끊길 수도 있는 선택지는 이어질 때 뒤에서 받을 것까지 센다
    const maybe: Outcome[] = [
      ['성공 시', hint('a')],
      ['실패 시', END],
    ];
    const sure: Outcome[] = [[null, hint('a'), hint('d'), END]];
    expect(run([first(step(1, maybe, sure)), step(2, b!), step(3, c!)])).toMatchObject({
      choiceIndex: 0,
      branched: true,
    });
    // 조건이 붙은 필수 힌트가 뒤에 남아도 끊지 않는다
    const extra: Outcome[] = [
      [null, nothing],
      ['정열 존 상태일 때', hint('r1')],
    ];
    expect(run([first(start('k1')), step(2, extra, none)])).toMatchObject({ choiceIndex: 1 });
    // 이어 가는 쪽은 지금 받는 것과 뒤에서 받을 것을 더한다
    const sum = [
      event([[[null, hint('a'), hint('b'), END]], [[null, hint('c')]]], { step: 1 }),
      later('d', 'e'),
    ];
    expect(run(sum)).toMatchObject({ choiceIndex: 1, reason: { names: ['스킬c'] } });
    // 끊지 않아도 뒤에서 받는 힌트는 끊을 이유가 아니다
    expect(run(chain(['a'], 'a'))).toMatchObject({ choiceIndex: 1, reason: { kind: 'chain' } });
    expect(run(chain(['a', 'b'], 'c'))).toMatchObject({ choiceIndex: 0, reason: { kind: 'hint' } });
  });
  it('목표에 모자란 스탯은 이유가 되지 않는다', () => {
    const two = [event([[[null, stat('speed', 20)]], [[null, nothing]]])];
    const gaps = [{ stat: 'speed' as const, gap: 300 }];
    expect(picked(two, { gaps })).toEqual([0, 'stat']);
    expect(run(two, { gaps })).toBeNull();
  });
});

describe('선택지 추천(TRN-15): 스킬 Pt', () => {
  const pt = (value: number, more: object = {}): EventReward =>
    ({ type: 'skillPt', value, ...more }) as EventReward;
  const two = (a: Outcome[], b: Outcome[]) => [event([a, b])];
  const plain: Outcome[] = [[null, nothing]];
  const short = { ptGap: 100 };

  it('Pt가 모자랄 때만 10 이상 더 받는 쪽이다. 인자작이면 모자란지 몰라도 본다', () => {
    const e = two([[null, pt(10)]], [[null, pt(20)]]);
    expect(advise(e, short)).toMatchObject({
      choiceIndex: 1,
      reason: { kind: 'skillPt', gain: 20, short: true },
    });
    for (const ptGap of [0, null, undefined])
      expect(advise(e, ptGap === undefined ? {} : { ptGap })).toBeNull();
    expect(advise(e, { factorRun: true })).toMatchObject({
      choiceIndex: 1,
      reason: { short: false },
    });
    expect(advise(two([[null, pt(11)]], [[null, pt(20)]]), short)).toBeNull();
  });
  it('결과가 갈리면 가장 적게 받는 값으로, 확률로 받는 것은 빼고 견준다', () => {
    const split: Outcome[] = [
      ['성공 시', pt(45)],
      ['실패 시', pt(5)],
    ];
    expect(picked(two(split, [[null, pt(15)]]), short)).toEqual([1, 'skillPt']);
    expect(picked(two([[null, pt(30, { random: true })]], [[null, pt(10)]]), short)).toEqual([
      1,
      'skillPt',
    ]);
  });
  it('힌트·체력·의욕·모자란 스탯이 먼저다', () => {
    const gaps = [{ stat: 'speed' as const, gap: 300 }];
    const rival = (r: EventReward) => two([[null, pt(30)]], [[null, r]]);
    expect(picked(rival(hint('k1')), short)).toEqual([1, 'hint']);
    expect(picked(rival(energy(10)), { ...short, energy: 40 })).toEqual([1, 'energy']);
    expect(picked(rival({ type: 'mood', value: 1 }), { ...short, mood: 'bad' })).toEqual([
      1,
      'mood',
    ]);
    expect(picked(rival(stat('speed', 20)), { ...short, gaps })).toEqual([1, 'stat']);
    // 목표에 필요 없는 스탯이면 Pt다
    expect(picked(rival(stat('power', 20)), { ...short, gaps })).toEqual([0, 'skillPt']);
  });
  it('다른 선택지가 스탯이나 체력을 많이 주거나 의욕을 지키면 분명히 낫다고 하지 않는다', () => {
    const rival = (r: EventReward) => two([[null, pt(30)]], [[null, r]]);
    // 목표 스탯을 모르면 어느 스탯이든 쓸모가 있을 수 있다
    expect(picked(rival(stat('power', 10)), short)).toBeNull();
    expect(picked(rival(stat('power', 9)), short)).toEqual([0, 'skillPt']);
    expect(picked(rival(stat('power', 10)), { factorRun: true })).toEqual([0, 'skillPt']);
    expect(picked(rival(energy(10)), short)).toBeNull();
    expect(picked(two([[null, pt(30), { type: 'mood', value: -1 }]], plain), short)).toBeNull();
    expect(picked(two([[null, pt(30), bad]], plain), short)).toBeNull();
    expect(picked(two([[null, pt(30), END]], plain), short)).toBeNull();
    // 어느 스탯이 오를지 몰라도, 좋은 상태를 받아도 그렇다
    const random = { type: 'stat', stat: 'random', count: 2, value: 5 } as EventReward;
    const status = { type: 'status', nameKo: '훈련 능숙○', gain: true } as EventReward;
    expect(picked(rival(random), { ...short, gaps: [] })).toBeNull();
    for (const x of [short, { factorRun: true }]) expect(picked(rival(status), x)).toBeNull();
  });
  it('앞의 기준에서 빠진 선택지와도 견준다', () => {
    const cost = energy(-20);
    const three = event([
      [[null, stat('speed', 20), pt(30), cost]],
      [[null, stat('speed', 20), pt(10), cost]],
      [[null, energy(10)]],
    ]);
    expect(picked([three], { ...short, gaps: [{ stat: 'speed', gap: 300 }] })).toBeNull();
  });
  it('살 스킬의 힌트 Lv을 올리는 선택지가 있으면 Pt로 고르지 않는다', () => {
    const e = two([[null, pt(30)]], [[null, hint('k1')]]);
    const held = [{ kind: 'set-hint', skillId: 'k1', hintLv: 1 }];
    expect(advise(e, short, held)).toBeNull();
    expect(picked(two([[null, pt(30)]], [[null, hint('s1')]]), short, held)).toEqual([
      0,
      'skillPt',
    ]);
  });
});

describe('선택지 추천(TRN-15): 추천이 없는 까닭', () => {
  const why = (events: TrainingEvent[], over: Parameters<typeof advise>[1] = {}, log?: object[]) =>
    outcome(events, over, log)?.none;
  const known = { energy: 80, mood: 'good' as const, gaps: [] };
  const speed = [event([[[null, stat('speed', 20)]], [[null, nothing]]])];

  it('못 읽은 값은 읽었다면 갈렸을 때만 말한다', () => {
    const rest = [event([[[null, energy(30)]], [[null, nothing]]])];
    expect(why(rest)).toEqual({ why: 'unread', what: 'energy' });
    expect(why(rest, known)).toEqual({ why: 'unclear' });
    const cheer = [event([[[null, { type: 'mood', value: 1 }]], [[null, nothing]]])];
    expect(why(cheer)).toEqual({ why: 'unread', what: 'mood' });
    expect(why(speed, { ...known, gaps: null, gapsUnread: true })).toEqual({
      why: 'unread',
      what: 'stat',
    });
    expect(why(speed, { ...known, gaps: null })).toEqual({ why: 'noTarget' });
    // 체력을 몰라도 체력이 같으면 체력 탓이 아니다
    expect(why([event([[[null, stat('speed', 5)]], [[null, energy(0)]]])])).toEqual({
      why: 'same',
    });
  });

  it('앞서지만 해롭거나 다른 것을 잃으면 무엇인지 적는다', () => {
    const eat = [event([[[null, energy(30), END]], [[null, energy(10)]]])];
    expect(why(eat, { ...known, energy: 20 })).toEqual({
      why: 'harm',
      of: 'energy',
      harm: { chainEnds: 'sure', statuses: [] },
    });
    const cost = [event([[[null, stat('speed', 20), energy(-10)]], [[null, nothing]]])];
    expect(why(cost, { ...known, gaps: [{ stat: 'speed', gap: 300 }] })).toEqual({
      why: 'trade',
      of: 'stat',
      lose: 'energy',
    });
  });

  it('거의 같으면 same, 다르지만 분명하지 않으면 unclear, 결과를 모르면 unknown', () => {
    expect(why([event([[[null, stat('speed', 5)]], [[null, stat('power', 5)]]])], known)).toEqual({
      why: 'same',
    });
    expect(why([event([[[null, hint('x1')]], [[null, hint('x2')]]])], known)).toEqual({
      why: 'unclear',
    });
    expect(why([event([[[null, hint('k1')]], [[null]]])], known)).toEqual({ why: 'unknown' });
  });

  it('추천이 있거나, 덱에서 정했거나, 이미 골랐거나, 선택지가 하나면 까닭이 없다', () => {
    expect(why([event([[[null, hint('k1')]], [[null, nothing]]])])).toBeNull();
    expect(outcome([event([[[null, nothing]]])])).toBeNull();
    const choices = [{ cardId: '30001', eventId: 'e1', choiceIndex: 1, skillIds: [] }];
    expect(outcome(speed, known, [{ kind: 'plan-choices', choices }])).toBeNull();
    expect(outcome(speed, known, [{ kind: 'end' }])).toBeNull();
  });
});

describe('선택지 추천(TRN-15): 우정도', () => {
  const bond = (target: string, value: number, more: object = {}): EventReward =>
    ({ type: 'bond', target, value, ...more }) as EventReward;
  const known = { energy: 80, mood: 'good' as const, gaps: [] };
  const run = (choices: Outcome[][], over: Parameters<typeof advise>[1] = {}) =>
    outcome([event(choices)], { ...known, bonds: new Set(['다이와 스칼렛', '보드카']), ...over })!;
  const ten: Outcome[] = [[null, bond('다이와 스칼렛', 10)]];
  const five: Outcome[] = [[null, bond('다이와 스칼렛', 5)]];

  it('맨 마지막에, 더 받는 쪽과 덜 깎이는 쪽', () => {
    expect(run([five, ten]).pick).toMatchObject({
      choiceIndex: 1,
      reason: { kind: 'bond', names: ['다이와 스칼렛'], gain: 10, more: 5 },
    });
    expect(run([[[null, bond('보드카', -10)]], [[null, energy(0)]]]).pick).toMatchObject({
      choiceIndex: 1,
      reason: { kind: 'bond', names: ['보드카'], gain: 0, more: 10 },
    });
    const rich: Outcome[] = [[null, hint('k1')]];
    expect(run([ten, rich]).pick).toMatchObject({ choiceIndex: 1, reason: { kind: 'hint' } });
  });

  it('쌓을 때가 아니거나, 이미 찼거나, 덱의 서포트가 아니면 세지 않는다', () => {
    expect(run([five, ten], { bonds: null }).pick).toBeNull();
    expect(run([five, ten], { bonds: new Set(['보드카']) }).pick).toBeNull();
    expect(run([[[null, bond('오토나시 기자', 15)]], [[null, energy(0)]]]).pick).toBeNull();
    // 누구인지 모르는 서포트가 섞이면 견주지 않는다
    const lowest: Outcome[] = [[null, bond('가장 낮은 우정도를 지닌 서포트 카드', 5)]];
    expect(run([ten, lowest]).pick).toBeNull();
  });

  it('갈리거나 확률인 것은 적어도 받는 양으로 센다', () => {
    const split: Outcome[] = [
      ['성공 시', bond('다이와 스칼렛', 15)],
      ['실패 시', energy(0)],
    ];
    expect(run([split, five]).pick).toMatchObject({ choiceIndex: 1 });
    const luck: Outcome[] = [[null, bond('다이와 스칼렛', 15, { random: true })]];
    expect(run([luck, five]).pick).toMatchObject({ choiceIndex: 1 });
  });

  it('다른 선택지가 스탯·체력·Pt를 더 주면 우정도로 권하지 않는다', () => {
    const lose = (r: EventReward) => run([ten, [[null, r]]]).none;
    expect(lose(stat('speed', 10))).toBeNull();
    expect(run([ten, [[null, stat('speed', 10)]]], { gaps: null }).none).toEqual({
      why: 'noTarget',
    });
    expect(lose(energy(10))).toEqual({ why: 'trade', of: 'bond', lose: 'energy' });
    expect(lose({ type: 'skillPt', value: 15 })).toEqual({
      why: 'trade',
      of: 'bond',
      lose: 'skillPt',
    });
  });
});

describe('선택지 추천(TRN-15): 무인도의 책·사진집(T28)', () => {
  const pt: EventReward = { type: 'skillPt', value: 3 };
  const tucker = event([
    [[null, pt, { type: 'scenario', nameKo: '발전 Pt', value: 80 }]],
    [[null, pt]],
  ]);
  const ask = (build: ChoiceAdviceInput['build'], e = tucker) =>
    choiceOutcome(inputOf([e], build === undefined ? {} : { build }));
  it('이번 턴의 추천이 정한 것을 권한다', () => {
    expect(ask('raise')?.pick).toMatchObject({
      choiceIndex: 0,
      reason: { kind: 'build', gain: 80 },
    });
    expect(ask('keep')?.pick).toMatchObject({ choiceIndex: 1, reason: { kind: 'build', gain: 0 } });
  });
  it('정한 것이 없으면 스스로 정하지 않고 까닭을 낸다. 다른 이벤트에는 쓰지 않는다', () => {
    expect(ask('unread')).toEqual({ pick: null, none: { why: 'unread', what: 'build' } });
    expect(ask(null)).toEqual({ pick: null, none: { why: 'unclear' } });
    const plain = event([[[null, pt]], [[null, pt]]]);
    expect(ask('raise', plain)).toEqual({ pick: null, none: { why: 'same' } });
    expect(ask('unread', plain)).toEqual({ pick: null, none: { why: 'same' } });
  });
});

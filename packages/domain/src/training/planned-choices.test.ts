import { describe, expect, it } from 'vitest';
import type { EventReward, TrainingEvent, TrainingEventsFile } from '@uma/schema/data';
import {
  buildEventIndex,
  buildMyEventIndex,
  buildSkillDictionary,
  EVENT_OVER_MS,
  missedSkills,
  plannedNow,
  replay,
  type PlannedChoice,
  type TrainingEntry,
  type TrainingEntryBody,
} from './index.ts';

const SK = { a: '200762', b: '200332', c: '201011' };
const NAME = { [SK.a]: '외장 탱크', [SK.b]: '좋은 출발', [SK.c]: '비의 날' };
const hint = (id: string): EventReward => ({
  type: 'skillHint',
  skillId: id,
  nameKo: NAME[id]!,
  hintLv: 2,
});
const event = (
  id: string,
  nameKo: string,
  step: number | null,
  choices: EventReward[][],
): TrainingEvent => ({
  id,
  nameKo,
  step,
  condition: null,
  jpRef: null,
  choices: choices.map((rewards, index) => ({
    index,
    label: `${index + 1}번`,
    kind: 'choice',
    outcomes: [{ when: null, rewards, raw: [] }],
  })),
});
const items = [
  event('e1', '모퉁이에선 조심할게요', 1, [[hint(SK.a)], [hint(SK.b), { type: 'chainEnd' }]]),
  event('e2', '두 번째 이야기의 시작', 2, [[hint(SK.c)], []]),
  event('e3', '비 오는 날의 산책길', null, [[hint(SK.a)]]),
  // 정한 선택지가 갈려 끊길 수 있음: 힌트 b를 주는 결과는 이어지고, 힌트 a를 주는 결과는 끊긴다
  {
    ...event('f1', '갈림길에 선 두 사람', 1, [[]]),
    choices: [
      {
        index: 0,
        label: null,
        kind: 'choice',
        outcomes: [
          { when: '성공 시', rewards: [hint(SK.b)], raw: [] },
          { when: '실패 시', rewards: [hint(SK.a), { type: 'chainEnd' }], raw: [] },
        ],
      },
      { index: 1, label: null, kind: 'choice', outcomes: [{ when: null, rewards: [], raw: [] }] },
    ],
  } as TrainingEvent,
  event('d1', '같은 제목 이벤트', 3, [[hint(SK.a)]]),
  event('d2', '같은 제목 이벤트', 4, [[hint(SK.a)]]),
];
const other = [
  event('x1', '모퉁이에선 조심할게요', null, [[hint(SK.c)]]),
  event('x2', '덱 밖 카드의 하루', null, [[hint(SK.a)]]),
];
const file = (list: TrainingEvent[]) => ({ items: list }) as unknown as TrainingEventsFile;
const index = buildEventIndex({
  supports: [
    { id: '30001', file: file(items.filter((e) => e.id !== 'f1')) },
    {
      id: '30002',
      file: file([
        ...items.filter((e) => e.id === 'f1'),
        event('f2', '갈림길 다음 이야기', 2, [[hint(SK.c)]]),
      ]),
    },
    // 덱에는 없고 제목으로 더한 카드
    { id: '10001', file: file(other) },
  ],
});
const skills = buildSkillDictionary(
  Object.entries(NAME).map(([id, name]) => ({ id, name, cost: 100 })),
);
const plan = (eventId: string, skillIds: string[], over: Partial<PlannedChoice> = {}) => ({
  cardId: '30001',
  eventId,
  choiceIndex: 0,
  skillIds,
  ...over,
});
const runWith = (
  events: typeof index,
  choices: PlannedChoice[],
  ...bodies: (TrainingEntryBody & { at?: number; key?: string })[]
) =>
  replay(
    [
      { kind: 'deck' as const, deck: { supports: ['30001', '30002'] } },
      { kind: 'plan-choices' as const, choices },
      ...bodies,
    ].map((b, i) => ({ key: `k${i}`, at: i * 100, ...b, seq: i + 1 }) as TrainingEntry),
    { events, skills },
  );
const run = (choices: PlannedChoice[], ...bodies: Parameters<typeof runWith>[2][]) =>
  runWith(index, choices, ...bodies);
const seen = (title: string, n = 1) => ({
  kind: 'event' as const,
  title,
  choices: [],
  key: `c1:event:e${n}`,
});
/** 이벤트 n의 결과 창에서 읽은 힌트 */
const got = (name: string, n = 1) => ({
  kind: 'hint' as const,
  text: `${name}의 힌트 Lv이 올랐다`,
  key: `c1:hint:e${n}:1`,
});
/** 훈련 화면에서 읽은 힌트 */
const trained = (name: string) => ({ ...got(name), key: 'c1:hint:n4' });
const hud = (at: number) => ({
  kind: 'hud' as const,
  dateText: '클래식급 4월 후반',
  turnsLeft: null,
  stats: [300, 300, 300, 300, 300],
  skillPt: 100,
  moodText: null,
  energy: null,
  at,
});
const E1 = '모퉁이에선 조심할게요';

describe('지금 이벤트에서 정한 선택지(TRN-11)', () => {
  it('정한 선택지와 얻는 스킬·힌트 Lv을 준다. 정하지 않은 이벤트는 null', () => {
    expect(plannedNow(run([plan('e1', [SK.a])], seen(E1)), index)).toEqual({
      choiceIndex: 0,
      skills: [{ skillId: SK.a, name: '외장 탱크', hintLv: 2 }],
      branched: false,
    });
    expect(plannedNow(run([plan('e2', [SK.c])], seen(E1)), index)).toBeNull();
    expect(plannedNow(run([], seen(E1)), index)).toBeNull();
  });

  it('연속 이벤트를 잇기만 하는 선택지는 스킬이 빈 목록', () => {
    expect(
      plannedNow(run([plan('e2', [], { choiceIndex: 1 })], seen('두 번째 이야기의 시작')), index),
    ).toMatchObject({ choiceIndex: 1, skills: [] });
  });

  it('확실하지 않으면 강조하지 않는다: 같은 제목이 여럿, 비슷하기만 한 제목', () => {
    expect(plannedNow(run([plan('d1', [SK.a])], seen('같은 제목 이벤트')), index)).toBeNull();
    const rough = run([plan('e1', [SK.a])], seen('모퉁이에선 조심하게'));
    expect(rough.current?.eventId).toBe('e1');
    expect(plannedNow(rough, index)).toBeNull();
  });

  it('같은 제목을 가진 덱 밖 카드 때문에 강조가 사라지지 않는다', () => {
    // E1은 덱 밖 카드 10001에도 있다
    expect(plannedNow(run([plan('e1', [SK.a])], seen(E1)), index)).not.toBeNull();
  });

  it('사용자가 이벤트를 직접 골랐으면 확실한 것으로 본다', () => {
    const s = run(
      [plan('d1', [SK.a])],
      { ...seen('같은 제목 이벤트') },
      { kind: 'assign-event', target: 'c1:event:e1', eventId: 'd1' },
    );
    expect(plannedNow(s, index)).toMatchObject({ choiceIndex: 0 });
  });

  it('데이터와 어긋나면(카드·선택지·스킬) 강조하지 않는다', () => {
    for (const p of [
      plan('e1', [SK.a], { cardId: '30009' }),
      plan('e1', [SK.a], { choiceIndex: 7 }),
      plan('e1', [SK.c]),
    ])
      expect(plannedNow(run([p], seen(E1)), index)).toBeNull();
  });

  it('다시 불러오면 통째로 바뀐다', () => {
    const s = run([plan('e1', [SK.a])], { kind: 'plan-choices', choices: [] }, seen(E1));
    expect(s.planned).toEqual([]);
  });
});

describe('조건이 맞아야 더해 받는 스킬', () => {
  const P1 = '조건이 붙은 하루';
  // 힌트 a는 늘 받고, 힌트 b는 조건이 맞아야 더해 받는다
  const extra = {
    ...event('p1', '조건이 붙은 하루', null, [[]]),
    choices: [
      {
        index: 0,
        label: null,
        kind: 'choice',
        outcomes: [
          { when: null, rewards: [hint(SK.a)], raw: [] },
          { when: '정열 존 상태일 때', rewards: [hint(SK.b)], raw: [] },
        ],
      },
      { index: 1, label: null, kind: 'choice', outcomes: [{ when: null, rewards: [], raw: [] }] },
    ],
  } as TrainingEvent;
  const index = buildEventIndex({ supports: [{ id: '30001', file: file([extra]) }] });
  const run = (skillIds: string[], ...bodies: Parameters<typeof runWith>[2][]) =>
    runWith(index, [plan('p1', skillIds)], ...bodies);
  it('늘 받는 스킬만 정했으면 갈리지 않고, 조건부 스킬이 있으면 갈린다', () => {
    expect(plannedNow(run([SK.a], seen(P1)), index)?.branched).toBe(false);
    expect(plannedNow(run([SK.a, SK.b], seen(P1)), index)?.branched).toBe(true);
  });
  it('두 힌트를 함께 읽어도 다른 선택지로 보지 않고, 조건부 스킬만 없으면 확실하지 않다고 한다', () => {
    const p = [SK.a, SK.b];
    const both = run(p, seen(P1), got('외장 탱크'), { ...got('좋은 출발'), key: 'c1:hint:e1:2' });
    expect(missedSkills(both, index)).toEqual([]);
    const one = run(p, seen(P1), got('외장 탱크'), hud(EVENT_OVER_MS * 2));
    expect(missedSkills(one, index)).toMatchObject([
      { skillId: SK.b, reason: 'not-read', sure: false },
    ]);
  });
});

describe('놓친 스킬(TRN-11)', () => {
  it('정한 스킬의 힌트를 읽었거나 아직 이벤트가 떠 있으면 놓친 것이 아니다', () => {
    const p = [plan('e1', [SK.a])];
    expect(missedSkills(run(p, seen(E1)), index)).toEqual([]);
    expect(missedSkills(run(p, seen(E1), hud(200)), index)).toEqual([]);
    expect(missedSkills(run(p, seen(E1), got('외장 탱크'), hud(EVENT_OVER_MS * 2)), index)).toEqual(
      [],
    );
  });

  it('다른 선택지의 힌트가 오르면 확실히 놓쳤고, 끊긴 뒤 단계의 스킬도 놓친다. 남은 이벤트를 알려 준다', () => {
    const s = run([plan('e1', [SK.a]), plan('e2', [SK.c])], seen(E1), got('좋은 출발'));
    expect(missedSkills(s, index)).toEqual([
      {
        skillId: SK.a,
        name: '외장 탱크',
        reason: 'other-choice',
        sure: true,
        // 단계가 끊긴 d1·d2는 빼고, 단계가 없는 e3과 다른 카드의 f1만
        left: [
          { eventId: 'e3', nameKo: '비 오는 날의 산책길' },
          { eventId: 'f1', nameKo: '갈림길에 선 두 사람' },
        ],
      },
      {
        skillId: SK.c,
        name: '비의 날',
        reason: 'chain-broken',
        sure: true,
        left: [{ eventId: 'f2', nameKo: '갈림길 다음 이야기' }],
      },
    ]);
  });

  it('지나갔는데 힌트를 못 읽었으면 확실하지 않은 것으로 알린다', () => {
    const p = [plan('e1', [SK.a])];
    for (const after of [hud(200 + EVENT_OVER_MS), seen('비 오는 날의 산책길', 2)])
      expect(missedSkills(run(p, seen(E1), after), index)[0]).toMatchObject({
        reason: 'not-read',
        sure: false,
      });
  });

  it('다른 데서 힌트를 얻었거나 이미 배웠으면 놓친 것이 아니다', () => {
    const p = [plan('e1', [SK.a])];
    const missed = [seen(E1), got('좋은 출발')];
    expect(
      missedSkills(run(p, ...missed, { kind: 'set-hint', skillId: SK.a, hintLv: 1 }), index),
    ).toEqual([]);
    expect(
      missedSkills(
        run(p, ...missed, { kind: 'set-acquired', skillId: SK.a, acquired: true }),
        index,
      ),
    ).toEqual([]);
  });

  it('훈련 중에 오른 힌트로는 다른 선택지를 골랐다고 하지 않는다', () => {
    const s = run([plan('e1', [SK.a])], seen(E1), hud(300 + EVENT_OVER_MS), trained('좋은 출발'));
    expect(missedSkills(s, index)[0]).toMatchObject({ reason: 'not-read', sure: false });
  });

  it('이름을 흐리게 읽은 힌트로는 확실하다고 하지 않는다', () => {
    const s = run([plan('e1', [SK.a])], seen(E1), got('좋은 춘반'));
    expect(s.hints[SK.b]?.uncertain ?? true).toBe(true);
    expect(missedSkills(s, index)).toEqual([]);
  });

  it('결과가 갈려 이어질 수 있으면 끊겼다고 하지 않고, 정한 선택지여도 끊긴 결과면 뒤 단계를 놓친다', () => {
    const p = [plan('f1', [SK.b], { cardId: '30002' }), plan('f2', [SK.c], { cardId: '30002' })];
    expect(missedSkills(run(p, seen('갈림길에 선 두 사람'), got('좋은 출발')), index)).toEqual([]);
    const broken = missedSkills(run(p, seen('갈림길에 선 두 사람'), got('외장 탱크')), index);
    // 정한 선택지였지만 다른 결과가 나와 스킬도 놓치고, 뒤 단계도 끊겼다
    expect(broken).toMatchObject([
      { skillId: SK.b, reason: 'other-result', sure: true },
      { skillId: SK.c, reason: 'chain-broken', sure: true },
    ]);
  });

  it('정하지 않은 앞 단계에서 끊겨도 뒤 단계의 스킬을 놓친 것으로 안다', () => {
    const s = run([plan('e2', [SK.c])], seen(E1), got('좋은 출발'));
    expect(missedSkills(s, index)).toMatchObject([{ skillId: SK.c, reason: 'chain-broken' }]);
  });

  it('어느 이벤트인지 확실하지 않으면 놓쳤다고 하지 않는다', () => {
    const s = run([plan('e1', [SK.a])], seen('모퉁이에선 조심하게'), hud(200 + EVENT_OVER_MS));
    expect(s.seen['e1']).toBeTruthy();
    expect(missedSkills(s, index)).toEqual([]);
  });

  it('덱 밖 카드는 남은 이벤트로 치지 않는다', () => {
    const s = run([plan('e1', [SK.a])], seen(E1), got('좋은 출발'));
    expect(missedSkills(s, index)[0]!.left.map((e) => e.eventId)).toEqual(['e3', 'f1']);
  });

  it('발생 표시를 끄면 그 이벤트로 판정한 것도 사라진다', () => {
    const s = run([plan('e1', [SK.a]), plan('e2', [SK.c])], seen(E1), got('좋은 출발'), {
      kind: 'mark-event',
      eventId: 'e1',
      seen: false,
    });
    expect(missedSkills(s, index)).toEqual([]);
  });

  it('흐리게 읽은 뒤 다시 또렷이 읽으면 근거로 쓰고, 힌트 Lv은 한 번만 오른다', () => {
    const s = run(
      [plan('e1', [SK.a])],
      seen(E1),
      { ...got('좋은 춘발'), key: 'c1:hint:e1:1' },
      { ...got('좋은 출발'), key: 'c1:hint:e1:2' },
    );
    expect(s.hints[SK.b]!.hintLv).toBe(1);
    expect(missedSkills(s, index)[0]).toMatchObject({ reason: 'other-choice', sure: true });
  });

  it('흐리게 맞춘 기록에서 읽은 힌트는 나중에 또렷이 맞춘 같은 이벤트의 근거가 되지 않는다', () => {
    const s = run(
      [plan('e1', [SK.a])],
      seen('모퉁이에선 조심하게', 1),
      got('좋은 출발', 1),
      seen(E1, 2),
    );
    expect(s.reads['e1']).toEqual({ sure: true, got: [] });
    expect(missedSkills(s, index)).toEqual([]);
  });

  it('덱을 나중에 불러와도 덱 카드의 이벤트로 맞춘다', () => {
    const s = replay(
      [
        { ...seen(E1), seq: 1, at: 1 },
        { kind: 'deck', deck: { supports: ['30001'] }, key: 'd', seq: 2, at: 2 },
        { kind: 'plan-choices', choices: [plan('e1', [SK.a])], key: 'p', seq: 3, at: 3 },
      ] as TrainingEntry[],
      { events: index, skills },
    );
    expect(s.current?.eventId).toBe('e1');
    expect(plannedNow(s, index)).not.toBeNull();
  });

  it('끊겼다고 본 뒤의 단계가 나타나면 끊기지 않은 것으로 고친다', () => {
    const s = run(
      [plan('d1', [SK.a])],
      seen(E1),
      got('좋은 출발'),
      seen('두 번째 이야기의 시작', 2),
    );
    expect(missedSkills(s, index)).toEqual([]);
  });

  it('발생 표시를 껐다 켜면 판정이 돌아온다', () => {
    const mark = (on: boolean) => ({ kind: 'mark-event' as const, eventId: 'e1', seen: on });
    const s = run([plan('e1', [SK.a])], seen(E1), got('좋은 출발'), mark(false), mark(true));
    expect(missedSkills(s, index)[0]).toMatchObject({ reason: 'other-choice' });
  });

  it('잘못 읽은 힌트를 0으로 내리면 놓쳤다는 판정도 사라진다', () => {
    const s = run([plan('e1', [SK.a])], seen(E1), got('좋은 출발'), {
      kind: 'set-hint',
      skillId: SK.b,
      hintLv: 0,
    });
    expect(missedSkills(s, index)).toEqual([]);
  });

  it('힌트가 이벤트보다 먼저 적혀도 근거로 쓴다', () => {
    const s = run([plan('e1', [SK.a])], got('좋은 출발'), seen(E1));
    expect(missedSkills(s, index)[0]).toMatchObject({ reason: 'other-choice', sure: true });
  });

  it('뒤 단계가 나타나면 못 읽은 앞 단계는 지나간 것이다: 남은 이벤트에서 빼고 확인 필요로 알린다', () => {
    const s = run([plan('e1', [SK.a])], seen('두 번째 이야기의 시작'));
    expect(missedSkills(s, index)[0]).toMatchObject({
      skillId: SK.a,
      reason: 'not-read',
      sure: false,
    });
    expect(missedSkills(s, index)[0]!.left.map((e) => e.eventId)).not.toContain('e1');
  });

  it('다음 화면의 제목을 못 읽었다고 지나간 것으로 보지 않는다', () => {
    const s = run([plan('e1', [SK.a])], seen(E1), { ...seen('', 2), title: null });
    expect(missedSkills(s, index)).toEqual([]);
  });

  it('HUD를 보고 지나간 이벤트는, 모르는 이벤트나 내가 적은 이벤트가 떠도 지나간 것이다(D245)', () => {
    const mine = {
      id: 'my-1',
      title: '내가 적은 이벤트',
      choices: [],
      picked: null,
      memo: '',
      scenarioId: null,
      trainee: null,
    };
    const at = (title: string, n: number, ms: number) => ({ ...seen(title, n), at: ms });
    for (const next of ['아무도 모르는 제목', mine.title]) {
      const s = replay(
        [
          { kind: 'deck' as const, deck: { supports: ['30001', '30002'] } },
          { kind: 'plan-choices' as const, choices: [plan('e1', [SK.a])] },
          at(E1, 1, 1000),
          hud(20_000),
          at(next, 2, 30_000),
        ].map((b, i) => ({ key: `k${i}`, at: 0, ...b, seq: i + 1 }) as TrainingEntry),
        { events: index, skills, myEvents: buildMyEventIndex([mine as never]) },
      );
      expect(s.current?.eventId).toBeNull();
      expect(!!s.current?.myEventId).toBe(next === mine.title);
      expect(missedSkills(s, index)[0]).toMatchObject({ skillId: SK.a, reason: 'not-read' });
    }
  });

  it('제목이 다른 제목에 들어 있기만 한 이벤트는 확실한 것으로 보지 않는다', () => {
    const s = run([plan('e2', [SK.c])], seen('두 번째 이야기'));
    expect(s.current?.eventId).toBe('e2');
    expect(plannedNow(s, index)).toBeNull();
  });
});

/** 외출 카드(10060 모양): 관문을 거절하면 끊기고, 단계는 모두 자동, 외출이 이어져야 나오는 이벤트가 있다 */
describe('자동 단계와 단계 없는 관문(D66, D70)', () => {
  const auto = (id: string, name: string, step: number | null, rewards: EventReward[]) => {
    const e = event(id, name, step, [rewards]);
    return { ...e, choices: [{ ...e.choices[0]!, label: null, kind: 'none' }] } as TrainingEvent;
  };
  const gate = event('g0', '의외의 일면을 보다', null, [[], [hint(SK.b), { type: 'chainEnd' }]]);
  const last = {
    ...auto('g9', '인연을 이어 가며', null, [hint(SK.a)]),
    condition: ['외출 가능 시 클래식급 1월 전반에 발생'],
  };
  const cards = buildEventIndex({
    supports: [
      {
        id: '10060',
        file: file([
          gate,
          auto('g1', '노래에는 마음을 싣고', 1, []),
          auto('g2', '속마음을 조금만 말하다', 2, [hint(SK.c)]),
          last,
        ]),
      },
    ],
  });
  const p = (eventId: string, skillIds: string[], over: Partial<PlannedChoice> = {}) =>
    plan(eventId, skillIds, { cardId: '10060', ...over });
  const planned = [p('g0', []), p('g2', [SK.c], { auto: true }), p('g9', [SK.a], { auto: true })];
  const go = (...bodies: (TrainingEntryBody & { at?: number; key?: string })[]) =>
    replay(
      [
        { kind: 'deck' as const, deck: { supports: ['10060'] } },
        { kind: 'plan-choices' as const, choices: planned },
        ...bodies,
      ].map((b, i) => ({ key: `k${i}`, at: i * 100, ...b, seq: i + 1 }) as TrainingEntry),
      { events: cards, skills },
    );
  const GATE = '의외의 일면을 보다';

  it('자동 단계는 정한 선택지로 강조하지 않는다. 사용자가 정한 관문은 강조한다', () => {
    expect(plannedNow(go(seen('속마음을 조금만 말하다')), cards)).toBeNull();
    expect(plannedNow(go(seen(GATE)), cards)).toMatchObject({ choiceIndex: 0, skills: [] });
  });

  it('관문에서 끊기면 자동 단계와 외출이 이어져야 나오는 이벤트의 스킬을 놓친다', () => {
    expect(missedSkills(go(seen(GATE), got('좋은 출발')), cards)).toEqual([
      { skillId: SK.c, name: '비의 날', reason: 'chain-broken', sure: true, left: [] },
      { skillId: SK.a, name: '외장 탱크', reason: 'chain-broken', sure: true, left: [] },
    ]);
  });

  it('관문을 본 것만으로 뒤 단계가 지나갔거나 끊겼다고 하지 않는다', () => {
    expect(missedSkills(go(seen(GATE)), cards)).toEqual([]);
    expect(missedSkills(go(seen(GATE), hud(300 + EVENT_OVER_MS)), cards)).toEqual([]);
  });

  it('외출이 이어져야 나오는 이벤트는 단계 사이에도 나온다: 뒤 단계가 지나갔다고 하지 않는다', () => {
    const s = go(seen('인연을 이어 가며'), got('외장 탱크'));
    expect(missedSkills(s, cards)).toEqual([]);
  });

  it('끊겼다고 본 뒤에 단계나 그 이벤트가 나타나면 끊기지 않은 것으로 고친다', () => {
    for (const next of ['노래에는 마음을 싣고', '인연을 이어 가며'])
      expect(missedSkills(go(seen(GATE), got('좋은 출발'), seen(next, 2)), cards)).toEqual([]);
  });

  it('앞 단계(고르는 선택지)에서 끊기면 자동 단계의 스킬을 놓친다(30007 + 킬러 튠)', () => {
    const s = run([plan('e1', []), plan('e2', [SK.c], { auto: true })], seen(E1), got('좋은 출발'));
    expect(missedSkills(s, index)).toMatchObject([
      { skillId: SK.c, reason: 'chain-broken', sure: true },
    ]);
  });

  it('자료에 단계가 비어도 이름의 ①②로 순서를 안다(덱과 같은 규칙, D80)', () => {
    const start = event('n1', '취재① : 시작', null, [[], [hint(SK.b), { type: 'chainEnd' }]]);
    const named = buildEventIndex({
      supports: [
        { id: '30001', file: file([start, event('n2', '취재② : 끝', null, [[hint(SK.c)]])]) },
      ],
    });
    const s = replay(
      [
        { kind: 'deck' as const, deck: { supports: ['30001'] } },
        { kind: 'plan-choices' as const, choices: [plan('n1', []), plan('n2', [SK.c])] },
        seen('취재① : 시작'),
        got('좋은 출발'),
      ].map((b, i) => ({ key: `k${i}`, at: i * 100, ...b, seq: i + 1 }) as TrainingEntry),
      { events: named, skills },
    );
    expect(missedSkills(s, named)).toMatchObject([
      { skillId: SK.c, reason: 'chain-broken', sure: true },
    ]);
  });

  it('자동 단계에서 다른 결과가 나와도 다른 선택지를 골랐다고 하지 않는다', () => {
    const s = run([plan('e1', [SK.a], { auto: true })], seen(E1), got('좋은 출발'));
    expect(missedSkills(s, index)[0]).toMatchObject({ skillId: SK.a, reason: 'other-result' });
  });
});

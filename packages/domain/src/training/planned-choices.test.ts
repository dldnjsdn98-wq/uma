import { describe, expect, it } from 'vitest';
import type { EventReward, TrainingEvent, TrainingEventsFile } from '@uma/schema/data';
import {
  buildEventIndex,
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
  event('d1', '같은 제목 이벤트', 3, [[hint(SK.a)]]),
  event('d2', '같은 제목 이벤트', 4, [[hint(SK.a)]]),
];
const index = buildEventIndex({
  supports: [{ id: '30001', file: { items } as unknown as TrainingEventsFile }],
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
const run = (choices: PlannedChoice[], ...bodies: (TrainingEntryBody & { at?: number })[]) =>
  replay(
    [{ kind: 'plan-choices' as const, choices }, ...bodies].map(
      (b, i) => ({ key: `k${i}`, at: i * 100, ...b, seq: i + 1 }) as TrainingEntry,
    ),
    { events: index, skills },
  );
const seen = (title: string) => ({ kind: 'event' as const, title, choices: [] });
const got = (name: string) => ({ kind: 'hint' as const, text: `${name}의 힌트 Lv이 올랐다` });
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

  it('사용자가 이벤트를 직접 골랐으면 확실한 것으로 본다', () => {
    const s = run(
      [plan('d1', [SK.a])],
      { ...seen('같은 제목 이벤트') },
      { kind: 'assign-event', target: 'k1', eventId: 'd1' },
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
        // 단계가 끊긴 e2·d1·d2는 빼고, 단계가 없는 e3만
        left: [{ eventId: 'e3', nameKo: '비 오는 날의 산책길' }],
      },
      { skillId: SK.c, name: '비의 날', reason: 'chain-broken', sure: true, left: [] },
    ]);
  });

  it('지나갔는데 힌트를 못 읽었으면 확실하지 않은 것으로 알린다', () => {
    const p = [plan('e1', [SK.a])];
    for (const after of [hud(100 + EVENT_OVER_MS), seen('비 오는 날의 산책길')])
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
});

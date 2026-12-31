import { describe, expect, it } from 'vitest';
import type {
  EventReward,
  SkillIndexFile,
  TrainingEvent,
  TrainingEventsFile,
} from '@uma/schema/data';
import type { SkillGrade } from '@uma/schema/goal';
import { buildSkillIndex } from '../skills/index.ts';
import {
  buildEventIndex,
  buildSkillDictionary,
  EVENT_OVER_MS,
  isFactorRun,
  missingHints,
  remainingEvents,
  replay,
  type EventIndex,
  type MissingHintInput,
  type PlannedChoice,
  type TrainingEntry,
  type TrainingEntryBody,
} from './index.ts';

const skill = (id: string, name: string, versions: string[] = []) => ({
  id,
  name,
  localized: true,
  rarity: 1,
  category: 'normal',
  inherited: false,
  passive: false,
  factorEligible: true,
  cost: 100,
  versions,
  parents: [],
  conditionGroups: [],
  hintSupports: [],
  eventSupports: [],
});
/** 곡선 ◎·○·×는 한 계열. 이름만으로 구분하는 단독 스킬 넷 */
const file = {
  items: [
    skill('200331', '코너 회복◎', ['200331', '200332', '200333']),
    skill('200332', '코너 회복○', ['200331', '200332', '200333']),
    skill('200333', '코너 회복×', ['200331', '200332', '200333']),
    skill('201001', '외장 탱크'),
    skill('201002', '좋은 출발'),
    skill('201003', '비의 날'),
    skill('201004', '물고 늘어지기'),
    { ...skill('100101111', '코너의 지배자'), evolvesFrom: { skillId: '200331' } },
  ],
} as unknown as SkillIndexFile;
const skills = buildSkillIndex(file);
const dict = buildSkillDictionary(
  file.items.map((s) => ({ id: s.id, name: s.name, cost: s.cost })),
);
const [HI, LO, BAD, TANK, START, RAIN, BITE] = file.items.map((s) => s.id) as [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];
const EVO = '100101111';
const nameOf = (id: string) => skills.byId(id)!.name;

const event = (
  id: string,
  nameKo: string,
  choices: string[][],
  step: number | null = null,
): TrainingEvent => ({
  id,
  nameKo,
  step,
  condition: null,
  jpRef: null,
  choices: choices.map((ids, index) => ({
    index,
    label: null,
    kind: 'choice',
    outcomes: [
      {
        when: null,
        raw: [],
        rewards: ids.map((skillId): EventReward => ({
          type: 'skillHint',
          skillId,
          nameKo: nameOf(skillId),
          hintLv: 1,
        })),
      },
    ],
  })),
});
const events = (items: TrainingEvent[]) => ({ items }) as unknown as TrainingEventsFile;

const A = '30001';
const B = '30002';
const UMA = '100101';
/** 여기서 보는 스킬을 주지 않는 공통 이벤트 */
const COMMON = events([event('c0', '신년 포부', [[]])]) as never;
const index = buildEventIndex({
  supports: [
    { id: A, file: events([event('a1', '모퉁이에선 조심할게요', [[START], [RAIN]])]) },
    { id: B, file: events([event('b1', '두 번째 이야기의 시작', [[START]])]) },
  ],
  common: COMMON,
  chara: { id: UMA, file: events([event('u1', '비 오는 날의 산책길', [[BITE]])]) },
});
const cards: Record<string, { hintSkills: string[]; eventSkills: string[] }> = {
  [A]: { hintSkills: [TANK, LO, BAD], eventSkills: [START, RAIN] },
  [B]: { hintSkills: [HI], eventSkills: [TANK, START] },
};

/** 시작 화면을 보았음: 처음부터 본 육성 */
const START_SEEN: TrainingEntry = { kind: 'deck-seen', deck: {}, key: 'start', at: 0, seq: 0 };
const entriesOf = (
  deck: (string | null)[],
  bodies: readonly (TrainingEntryBody & { at?: number })[],
) =>
  [{ kind: 'deck' as const, deck: { supports: deck, trainee: UMA } }, ...bodies].map(
    (b, i) => ({ key: `event:e${i}`, at: i * 100, ...b, seq: i + 1 }) as TrainingEntry,
  );
const state = (deck: (string | null)[], ...bodies: (TrainingEntryBody & { at?: number })[]) =>
  replay([START_SEEN, ...entriesOf(deck, bodies)], { events: index, skills: dict });
const list = (s: ReturnType<typeof state>, over: Partial<MissingHintInput> = {}) =>
  missingHints({
    state: s,
    support: (id) => cards[id],
    card: (id) => (id === UMA ? { skills: { event: [BITE] } } : undefined),
    events: index,
    skills,
    gradeOf: () => null,
    ...over,
  });
const ids = (rows: ReturnType<typeof list>) => rows.map((r) => r.skillId);
const row = (rows: ReturnType<typeof list>, id: string) => rows.find((r) => r.skillId === id);
const read = (title: string): TrainingEntryBody => ({ kind: 'event', title, choices: [] });
const hud = (at: number): TrainingEntryBody & { at: number } => ({
  kind: 'hud',
  dateText: '클래식급 4월 후반',
  turnsLeft: null,
  stats: [300, 300, 300, 300, 300],
  skillPt: 100,
  moodText: null,
  energy: null,
  at,
});
const later = hud(EVENT_OVER_MS * 3);
const hint = (skillId: string, hintLv = 1): TrainingEntryBody => ({
  kind: 'set-hint',
  skillId,
  hintLv,
});
const plan = (choices: PlannedChoice[]): TrainingEntryBody => ({ kind: 'plan-choices', choices });

describe('못 받은 힌트(TRN-14)', () => {
  it('덱에서 얻을 수 있는 스킬을 한 줄씩, 주는 카드와 길을 함께. 약점 스킬은 넣지 않는다', () => {
    const rows = list(state([A, B]));
    // 이벤트로만 받는 것 → 훈련 힌트로도 받는 것, 각각 덱 칸 순
    expect(ids(rows)).toEqual([START, RAIN, BITE, TANK, LO, HI]);
    // 여러 카드가 주면 한 줄로
    expect(row(rows, START)).toMatchObject({
      cards: [
        { kind: 'support', id: A },
        { kind: 'support', id: B },
      ],
      training: false,
      event: true,
      gone: false,
    });
    expect(row(rows, TANK)).toMatchObject({ training: true, event: false });
    expect(row(rows, BITE)).toMatchObject({ cards: [{ kind: 'trainee', id: UMA }], event: true });
  });

  it('자기에게 불리한 스킬(penalty)은 빼고, 상대를 늦추는 스킬(debuff)은 남긴다', () => {
    const harm = (kind: 'penalty' | 'debuff') =>
      list(state([A, B]), {
        skills: {
          ...skills,
          byId: (id) => {
            const s = skills.byId(id);
            return s && id === TANK ? { ...s, harm: kind } : s;
          },
        },
      });
    expect(ids(harm('penalty'))).not.toContain(TANK);
    expect(ids(harm('debuff'))).toContain(TANK);
  });

  it('힌트를 받았거나 배웠으면 뺀다. 상위 단계를 배웠으면 하위 단계도 받은 것이다', () => {
    expect(ids(list(state([A, B], hint(TANK))))).not.toContain(TANK);
    const learned = list(state([A, B], { kind: 'set-acquired', skillId: HI, acquired: true }));
    expect(ids(learned)).not.toContain(HI);
    expect(ids(learned)).not.toContain(LO);
    // 진화한 스킬만 읽었어도 진화 전 스킬과 그 아래 단계는 배운 것이다
    const evolved = ids(
      list(state([A, B], { kind: 'set-acquired', skillId: EVO, acquired: true })),
    );
    expect(evolved).not.toContain(HI);
    expect(evolved).not.toContain(LO);
    // ○만 받았으면 ◎는 남는다
    const low = ids(list(state([A, B], hint(LO))));
    expect(low).toContain(HI);
    expect(low).not.toContain(LO);
  });

  it('덱을 모르거나 끝난 육성이면 아무것도 없다', () => {
    expect(list(state([]))).toEqual([]);
    expect(list(state([null, null]))).toEqual([]);
    expect(list(state([A, B], { kind: 'end' }))).toEqual([]);
  });

  it('정한 선택지 → 필수·핵심 → 나머지 → 지나감', () => {
    const grades: Record<string, SkillGrade> = { [HI]: 'core', [BITE]: 'required', [TANK]: 'nice' };
    const s = state(
      [A, B],
      plan([{ cardId: B, eventId: 'b1', choiceIndex: 0, skillIds: [START] }]),
      read('모퉁이에선 조심할게요'),
      later,
    );
    const rows = list(s, { gradeOf: (id) => grades[id] ?? null });
    // 핵심(HI, 훈련 힌트)과 필수(BITE, 이벤트만)는 한 묶음이라 이벤트로만 받는 것이 앞이다
    expect(ids(rows)).toEqual([START, BITE, HI, TANK, LO, RAIN]);
    expect(rows[0]!.planned).toBe(true);
    // 자동 단계의 스킬은 앞세우지 않는다
    const auto = list(
      state(
        [A, B],
        plan([{ cardId: B, eventId: 'b1', choiceIndex: 0, skillIds: [START], auto: true }]),
      ),
      { gradeOf: (id) => grades[id] ?? null },
    );
    expect(ids(auto).slice(0, 3)).toEqual([BITE, HI, START]);
    expect(row(auto, START)!.planned).toBe(false);
    expect(rows.at(-1)!.gone).toBe(true);
  });
});

describe('지나감(TRN-14)', () => {
  const first = read('모퉁이에선 조심할게요');
  it('주는 이벤트가 덱 전체에서 모두 지나갔을 때만', () => {
    const one = list(state([A, B], first, later));
    expect(row(one, RAIN)).toMatchObject({ gone: true, event: false, cards: [{ id: A }] });
    // 다른 카드의 이벤트가 남았으면 그 카드만 보인다
    expect(row(one, START)).toMatchObject({ gone: false, event: true, cards: [{ id: B }] });
    const both = list(state([A, B], first, read('두 번째 이야기의 시작'), later));
    expect(row(both, START)).toMatchObject({ gone: true, cards: [{ id: A }, { id: B }] });
  });

  it('아직 떠 있는 이벤트는 남은 것이고, 직접 체크한 이벤트는 지나간 것이다', () => {
    expect(row(list(state([A, B], first)), RAIN)).toMatchObject({ gone: false, event: true });
    const mark = state([A, B], { kind: 'mark-event', eventId: 'a1', seen: true });
    expect(row(list(mark), RAIN)!.gone).toBe(true);
  });

  it('훈련 힌트로도 얻으면 지나감이 되지 않는다', () => {
    const more: typeof cards = {
      ...cards,
      [A]: { hintSkills: [RAIN], eventSkills: [START, RAIN] },
    };
    const rows = list(state([A, B], first, later), { support: (id) => more[id] });
    expect(row(rows, RAIN)).toMatchObject({ training: true, event: false, gone: false });
  });

  it('이벤트 자료가 없거나, 주는 이벤트를 모르거나, 확실히 읽지 못했으면 길을 비운다', () => {
    const blank = { training: false, event: false, gone: false };
    expect(row(list(state([A, B]), { events: null }), RAIN)).toMatchObject(blank);
    // 카드 자료에는 있는데 이벤트 자료에는 없다
    const more: typeof cards = { ...cards, [B]: { hintSkills: [], eventSkills: [RAIN] } };
    expect(
      row(list(state([A, B], first, later), { support: (id) => more[id] }), RAIN),
    ).toMatchObject({ ...blank, cards: [{ id: B }] });
    const unsure = state([A, B], read('모퉁이에선 조심'), later);
    expect(unsure.reads['a1']?.sure).toBe(false);
    expect(row(list(unsure), RAIN)).toMatchObject(blank);
  });

  it('확실하지 않은 제목으로는 앞 단계도 지나갔다고 하지 않는다', () => {
    const chain = buildEventIndex({
      common: COMMON,
      supports: [
        {
          id: A,
          file: events([
            event('s1', '첫 번째 약속의 날', [[RAIN]], 1),
            event('s2', '모퉁이에선 조심할게요', [[START]], 2),
          ]),
        },
      ],
    });
    const at = (title: string) => {
      const s = replay(
        [{ kind: 'deck' as const, deck: { supports: [A] } }, read(title), later].map(
          (b, i) => ({ key: `event:e${i}`, at: i * 100, ...b, seq: i + 1 }) as TrainingEntry,
        ),
        { events: chain, skills: dict },
      );
      return row(list(s, { events: chain }), RAIN)!;
    };
    expect(at('모퉁이에선 조심할게요')).toMatchObject({ gone: true });
    expect(at('모퉁이에선 조심')).toMatchObject({ gone: false, event: false });
  });

  it('지나간 뒤에 모르는 이벤트가 떠도 되돌아오지 않는다', () => {
    const lost = { ...read('전혀 모르는 다른 제목'), at: EVENT_OVER_MS * 6 };
    expect(row(list(state([A, B], first, later, lost)), RAIN)!.gone).toBe(true);
    // 그 사이에 육성 화면도 다른 이벤트도 보지 못했으면 같은 이벤트를 잘못 읽은 것일 수 있다
    expect(row(list(state([A, B], first, { ...lost, at: 500 })), RAIN)!.gone).toBe(false);
  });

  it('공통 이벤트 자료를 못 읽었으면 길을 비운다', () => {
    const part = buildEventIndex({
      supports: [{ id: A, file: events([event('a1', '모퉁이에선 조심할게요', [[RAIN]])]) }],
    });
    const rows = list(state([A], first, later), { events: part });
    expect(row(rows, RAIN)).toMatchObject({ training: false, event: false, gone: false });
  });

  it('공통 이벤트로도 얻을 수 있으면 지나갔다고 하지 않는다', () => {
    const withCommon: EventIndex = buildEventIndex({
      supports: [{ id: A, file: events([event('a1', '모퉁이에선 조심할게요', [[RAIN]])]) }],
      common: { items: [event('c1', '추가 자율 트레이닝', [[RAIN]])] } as never,
    });
    const rows = list(state([A], first, later), { events: withCommon });
    expect(row(rows, RAIN)).toMatchObject({ training: false, event: false, gone: false });
  });

  it("'놓친 스킬'에 나온 것은 지나감으로 다시 보이지 않는다", () => {
    const s = state(
      [A, B],
      plan([{ cardId: A, eventId: 'a1', choiceIndex: 1, skillIds: [RAIN] }]),
      first,
      later,
    );
    expect(row(list(s), RAIN)).toBeUndefined();
  });
});

describe('인자작에서 뺀 스킬(TRN-14)', () => {
  it('같은 계열도 함께 뺀다', () => {
    const rows = ids(list(state([A, B]), { excluded: new Set([LO]) }));
    expect(rows).not.toContain(HI);
    expect(rows).not.toContain(LO);
    expect(rows).toContain(TANK);
  });

  it('인자작 덱과 같은 6장이고 본육성 덱과 다를 때, 또는 정한 선택지가 있을 때만 인자작이다', () => {
    const six = ['1', '2', '3', '4', '5', '6'];
    const mixed = ['6', '5', '4', '3', '2', '1'];
    const other = ['1', '2', '3', '4', '5', '7'];
    const run = (supports: (string | null)[], main: (string | null)[], factor: (string | null)[]) =>
      isFactorRun(state(supports), { mainDeck: main, factorDeck: factor });
    expect(run(six, other, mixed)).toBe(true);
    expect(run(six, mixed, mixed)).toBe(false);
    expect(run(six, six, other)).toBe(false);
    expect(run(['1', '2', null], other, ['1', '2', null])).toBe(false);
    expect(isFactorRun(state(six), null)).toBe(false);
    const planned = (cardId: string) =>
      state(six, plan([{ cardId, eventId: 'x', choiceIndex: 0, skillIds: [] }]));
    expect(isFactorRun(planned('3'), null)).toBe(true);
    // 정한 카드가 지금 덱에 없으면 앞 덱의 것이다
    expect(isFactorRun(planned('9'), null)).toBe(false);
    // 인자작을 불러온 뒤 손으로 본육성 덱으로 바꿨다
    expect(isFactorRun(planned('3'), { mainDeck: six, factorDeck: other })).toBe(false);
  });
});

describe('카드별 남은 이벤트도 같은 판정을 쓴다(D233)', () => {
  const index = buildEventIndex({
    supports: [
      {
        id: A,
        file: events([
          event('s1', '첫째 이야기', [[START]], 1),
          event('s2', '둘째 이야기', [[RAIN]], 2),
          event('s3', '셋째 이야기', [[BITE]], 3),
        ]),
      },
    ],
  });
  const run = (...bodies: TrainingEntryBody[]) => {
    const s = replay(
      [{ kind: 'deck' as const, deck: { supports: [A], trainee: null } }, ...bodies].map(
        (b, i) => ({ key: `event:e${i}`, at: i * 100, ...b, seq: i + 1 }) as TrainingEntry,
      ),
      { events: index, skills: dict },
    );
    return remainingEvents(s, index)[0]!;
  };
  const seen = (eventId: string): TrainingEntryBody => ({
    kind: 'mark-event',
    eventId,
    seen: true,
  });

  it('못 읽고 지나간 단계는 남은 수와 남은 힌트에서 빼고, 목록에는 표시해 남긴다', () => {
    expect(run()).toMatchObject({ total: 3, remaining: 3 });
    const o = run(seen('s2'));
    expect(o).toMatchObject({ total: 3, remaining: 1, remainingHintSkills: [BITE] });
    expect(o.events.map((e) => [e.id, e.seen, e.gone])).toEqual([
      ['s1', false, true],
      ['s2', true, false],
      ['s3', false, false],
    ]);
  });
  it('직접 본 것으로 체크하면 지나감 표시가 사라지고, 뒤 단계의 체크를 풀면 다시 남는다', () => {
    expect(run(seen('s2'), seen('s1')).events[0]).toMatchObject({ seen: true, gone: false });
    const back = run(seen('s2'), { kind: 'mark-event', eventId: 's2', seen: false });
    expect(back).toMatchObject({ remaining: 3 });
  });
  it('확실하지 않으면 남은 것으로 센다', () => {
    const s = replay(
      [
        {
          key: 'd',
          at: 0,
          seq: 1,
          kind: 'deck',
          deck: { supports: [A], trainee: null },
        } as TrainingEntry,
      ],
      { events: index, skills: dict },
    );
    const unsure = {
      ...s,
      seen: { s2: { eventId: 's2', at: 1, key: 'e1' } },
      reads: { s2: { sure: false, got: [] } },
    } as unknown as typeof s;
    expect(remainingEvents(unsure, index)[0]).toMatchObject({
      remaining: 2,
      remainingHintSkills: [START, BITE],
    });
  });
});

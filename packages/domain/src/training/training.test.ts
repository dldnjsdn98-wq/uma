import { describe, expect, it } from 'vitest';
import { hintCost } from '../budget/index.ts';
import type { RecognitionEvent } from '@uma/schema/capture';
import type {
  TrainingEvent,
  TrainingEventsCommonFile,
  TrainingEventsFile,
  TrainingScenario,
} from '@uma/schema/data';
import {
  latestRead,
  racesInRow,
  latestTurn,
  buildEventIndex,
  buildSkillDictionary,
  entryFromRecognition,
  hudTurn,
  hintRows,
  hintsForBudget,
  inferAction,
  matchEventTitle,
  parseHintText,
  parseMood,
  HINT_REPEAT_MS,
  isNewRun,
  newRunEvidence,
  withoutUnread,
  leftoverHud,
  gradeSymbolCandidates,
  matchHintSkill,
  cleanMyEvent,
  MY_EVENT_LIMITS,
  buildMyEventIndex,
  draftMyEvent,
  myEventFromDraft,
  myEventsInData,
  searchMyEvents,
  type MyEvent,
  type IndexedEvent,
  supportSkillRows,
  traineeSkillRows,
  parentSkillRows,
  parentSkillFactors,
  skillRowsSummary,
  compactLog,
  buildTitleLookup,
  variesByCard,
  type EventIndex,
  choiceLabels,
  hasChoices,
  distinctEvents,
  parseNumber,
  parseTrainingDate,
  resolveScenario,
  scenarioOptions,
  reduce,
  remainingEvents,
  replay,
  statProgress,
  summarizeChoice,
  timeline,
  type MenuGains,
  learnedForBudget,
  unresolvedRows,
  type TrainingContext,
  type TrainingEntry,
  type TrainingEntryBody,
  type TurnSnapshot,
} from './index.ts';

// ── 작은 데이터 ─────────────────────────────────────────────────────────────
const ev = (
  id: string,
  nameKo: string,
  hint?: { skillId: string; nameKo: string },
  step: number | null = null,
): TrainingEvent => ({
  id,
  nameKo,
  step,
  condition: null,
  jpRef: null,
  choices: [
    {
      index: 0,
      label: '첫 번째',
      kind: 'choice',
      outcomes: [
        {
          when: null,
          rewards: [
            { type: 'stat', stat: 'speed', value: 10 },
            ...(hint ? [{ type: 'skillHint' as const, ...hint, hintLv: 1 }] : []),
          ],
          raw: [],
        },
      ],
    },
    {
      index: 1,
      label: '두 번째',
      kind: 'choice',
      outcomes: [
        { when: '성공 시', rewards: [{ type: 'energy', value: -10, max: -5 }], raw: [] },
        { when: '실패 시', rewards: [{ type: 'energy', value: -20 }], raw: [] },
      ],
    },
  ],
});

const meta = { generatedAt: '2026-12-10', source: 'test' } as unknown as TrainingEventsFile['meta'];
const attribution = { text: 't', url: 'u', checkedAt: '2026-12-10' };
const file = (
  kind: 'support' | 'chara',
  id: string,
  items: TrainingEvent[],
  common: string[] = [],
) =>
  ({
    schemaVersion: 1,
    meta,
    attribution,
    owner: { kind, id },
    idCheck: { status: 'match', invenName: id },
    commonEventIds: common,
    items,
  }) as TrainingEventsFile;

const SUPPORT_A = file('support', '30001', [
  ev('s30001-00000001', '모퉁이에선 조심할게요!', { skillId: '200762', nameKo: '외장 탱크' }),
  ev('s30001-00000002', '함께 달리는 아침', { skillId: '200332', nameKo: '코너 회복○' }, 1),
  ev('s30001-00000003', '함께 달리는 아침', { skillId: '200331', nameKo: '코너 회복◎' }, 2),
]);
const SUPPORT_B = file('support', '30002', [
  ev('s30002-00000001', '뭘 할까 싶어서 고민돼요!'),
  ev('s30002-00000002', '비 오는 날의 약속', { skillId: '201011', nameKo: '비의 날○' }),
]);
const CHARA = file('chara', '100101', [ev('c100101-00000001', '신년의 포부')], ['g0-00000001']);
const COMMON = {
  schemaVersion: 1,
  meta,
  attribution,
  items: [ev('g0-00000001', '레이스 승리!'), ev('g0-00000002', '쓰지 않는 공통')],
} as TrainingEventsCommonFile;

const index = buildEventIndex({
  supports: [
    { id: '30001', file: SUPPORT_A },
    { id: '30002', file: SUPPORT_B },
    { id: '30003', file: null },
    null,
    null,
    null,
  ],
  chara: { id: '100101', file: CHARA },
  common: COMMON,
});
const skills = buildSkillDictionary([
  { id: '200762', name: '외장 탱크', cost: 180 },
  { id: '200332', name: '코너 회복○', cost: 200 },
  { id: '200331', name: '코너 회복◎', cost: 200 },
  { id: '201011', name: '비의 날○', cost: 100 },
  { id: '200012', name: '좋은 출발', cost: 120 },
]);
const ctx: TrainingContext = { events: index, skills };

let seq = 0;
const E = (key: string, body: TrainingEntryBody, at = seq * 1000): TrainingEntry => ({
  ...body,
  key,
  seq: ++seq,
  at,
});
const hud = (
  key: string,
  dateText: string,
  stats: (number | null)[],
  extra: Partial<Extract<TrainingEntryBody, { kind: 'hud' }>> = {},
) =>
  E(key, {
    kind: 'hud',
    dateText,
    stats,
    skillPt: null,
    moodText: null,
    energy: null,
    turnsLeft: null,
    ...extra,
  });

// ── 글자 해석 ───────────────────────────────────────────────────────────────
describe('글자 해석', () => {
  it('시기 → 턴', () => {
    expect(parseTrainingDate('주니어급 1월 전반')!.turn).toBe(1);
    expect(parseTrainingDate('클래식급 4월 후반')).toEqual({
      year: 2,
      month: 4,
      half: 1,
      turn: 32,
    });
    expect(parseTrainingDate('시니어급 12월 후반')!.turn).toBe(72);
    expect(parseTrainingDate('URA 파이널즈 준결승')!.turn).toBe(74);
    expect(parseTrainingDate('URA 파이널즈 결승')!.turn).toBe(75);
    expect(parseTrainingDate('클래식급 13월 후반')).toBeNull();
    expect(parseTrainingDate('아무 글자')).toBeNull();
  });
  it('의욕: 긴 문구 우선, 오타 허용', () => {
    expect(parseMood('절호조')).toBe('best');
    expect(parseMood('호조')).toBe('good');
    expect(parseMood('절부조')).toBe('worst');
    expect(parseMood('부조')).toBe('bad');
    expect(parseMood('보 통')).toBe('normal');
    // 한국 서버 표기(실기기: 최상)
    expect(parseMood('최상')).toBe('best');
    expect(parseMood('좋음')).toBe('good');
    expect(parseMood('양호')).toBe('good');
    expect(parseMood('저조')).toBe('bad');
    expect(parseMood('나쁨')).toBe('bad');
    expect(parseMood('최악')).toBe('worst');
    expect(parseMood('')).toBeNull();
  });
  it('힌트 문구', () => {
    expect(parseHintText('외장 탱크의 힌트 Lv이 올랐다!')).toEqual({ name: '외장 탱크', delta: 1 });
    expect(parseHintText('『코너 회복○』 힌트 LV+2')).toEqual({ name: '코너 회복○', delta: 2 });
    expect(parseHintText('힌트')).toBeNull();
    expect(parseHintText('그냥 문장')).toBeNull();
  });
  it('숫자: 흔한 오인식 보정', () => {
    expect(parseNumber('1O2')).toBe(102);
    expect(parseNumber('l23')).toBe(123);
    expect(parseNumber('abc')).toBeNull();
    expect(parseNumber('99999', 2000)).toBeNull();
  });
});

describe('대조표', () => {
  it('덱 칸 순서 → 육성마 → 공통(육성마가 가리킨 것만)', () => {
    expect(index.owners.map((o) => o.owner.kind)).toEqual([
      'support',
      'support',
      'chara',
      'common',
    ]);
    expect(index.byId('g0-00000002')).toBeUndefined();
    expect(index.all).toHaveLength(7);
  });
  it('이벤트 제목: 오타·잘림 허용, 같은 제목 단계는 함께', () => {
    expect(matchEventTitle(index, '모퉁이에선 조심할계요!')[0]!.id).toBe('s30001-00000001');
    expect(matchEventTitle(index, '비 오는 날의')[0]!.id).toBe('s30002-00000002');
    expect(matchEventTitle(index, '함께 달리는 아침').map((m) => m.id)).toEqual([
      's30001-00000002',
      's30001-00000003',
    ]);
    expect(matchEventTitle(index, '전혀 다른 문장입니다')).toEqual([]);
  });
  it('스킬 이름: ○·◎ 구분', () => {
    expect(skills.match('코너 회복◎')!.skill.id).toBe('200331');
    expect(skills.match('코너회복○')!.skill.id).toBe('200332');
    expect(skills.match('외장 탕크')!.skill.id).toBe('200762');
    expect(skills.match('없는 스킬 이름입니다')).toBeNull();
  });
  it('힌트 할인 비용은 domain/budget 한 곳(내림)', () => {
    expect(hintCost(180, 0)).toBe(180);
    expect(hintCost(180, 1)).toBe(162);
    expect(hintCost(200, 5)).toBe(120);
    expect(hintCost(170, 4)).toBe(110); // 170 × 0.65 = 110.5 → 내림
    expect(hintCost(null, 3)).toBeNull();
  });
  it('선택지 요약: 범위와 분기', () => {
    const [a, b] = SUPPORT_A.items[0]!.choices.map(summarizeChoice);
    expect(a!.stats['speed']).toEqual({ min: 10, max: 10 });
    expect(a!.hints).toEqual([{ skillId: '200762', name: '외장 탱크', hintLv: 1 }]);
    expect(a!.branched).toBe(false);
    expect(b!.energy).toEqual({ min: -20, max: -5 });
    expect(b!.branched).toBe(true);
  });
});

// ── 세션 상태 ───────────────────────────────────────────────────────────────
describe('세션 상태(이벤트 소싱)', () => {
  it('HUD: 같은 턴은 빈 칸을 채우고, 범위 밖 값은 버린다', () => {
    const s = replay(
      [
        hud('h1', '주니어급 7월 전반', [100, 90, null, 80, 70], { moodText: '호조', skillPt: 120 }),
        hud('h2', '주니어급 7월 전반', [101, null, 95, 99999, 70]),
        hud('h3', '주니어급 7월 후반', [120, 92, 96, 81, 71], { energy: 60 }),
      ],
      ctx,
    );
    expect(s.turns.map((t) => t.turn)).toEqual([13, 14]);
    expect(s.turns[0]!.stats).toEqual([101, 90, 95, 80, 70]);
    expect(s.turns[0]!.mood).toBe('good');
    expect(s.turns[0]!.skillPt).toBe(120);
  });

  it('같은 key의 자동 기록은 갱신(처음 자리 유지)', () => {
    const log = [
      E('event:1', { kind: 'event', title: '모퉁이에선', choices: [] }),
      E('hint:1', { kind: 'hint', text: '외장 탱크의 힌트 Lv이 올랐다!' }),
      E('event:1', { kind: 'event', title: '모퉁이에선 조심할게요!', choices: ['a', 'b'] }),
    ];
    const s = replay(log, ctx);
    expect(Object.keys(s.seen)).toEqual(['s30001-00000001']);
    expect(s.hints['200762']!.sources).toEqual(['s30001-00000001']);
  });

  it('연속 이벤트: 같은 제목이면 아직 안 본 가장 이른 단계', () => {
    const s = replay(
      [
        E('event:a', { kind: 'event', title: '함께 달리는 아침', choices: [] }),
        E('event:b', { kind: 'event', title: '함께 달리는 아침', choices: [] }),
      ],
      ctx,
    );
    expect(Object.keys(s.seen).sort()).toEqual(['s30001-00000002', 's30001-00000003']);
  });

  it('힌트: 스킬 화면 절대값 뒤에 오른 단계를 더한다', () => {
    const s = replay(
      [
        E('hint:1', { kind: 'hint', text: '외장 탱크의 힌트 Lv이 올랐다!' }),
        E('hint:2', { kind: 'hint', text: '외장 탱크 힌트 LV+2' }),
        E('skill:1', { kind: 'skill-seen', name: '외장 탱크', hintLv: 2, cost: 144 }),
        E('hint:3', { kind: 'hint', text: '외장 탱크의 힌트 Lv이 올랐다!' }),
      ],
      ctx,
    );
    expect(s.hints['200762']!.hintLv).toBe(3);
    expect(hintRows(s, skills)[0]).toMatchObject({ name: '외장 탱크', cost: 126, baseCost: 180 });
    expect(hintsForBudget(s)).toEqual([{ skillId: '200762', hintLv: 3 }]);
  });

  it('힌트: 같은 결과 창을 두 번 읽은 것(원문이 조금 달라 key가 다름)은 한 번만 더한다', () => {
    // 실기기 APK 107: 「선입 견제」 +1 한 번이 conf 1.00·0.75로 두 번 들어와 Lv 2가 됐다
    const s = replay(
      [
        E('e5:1', { kind: 'hint', text: '힌트 Lv UP: 외장 탱크 +1' }, 1000),
        E('e5:2', { kind: 'hint', text: '힌트 Lv UP: 외장 탕크 +1' }, 2500),
      ],
      ctx,
    );
    expect(s.hints['200762']!.hintLv).toBe(1);
    // 턴이 바뀌었거나 오래 지났으면 따로 센다
    const t = replay(
      [
        E('e5:1', { kind: 'hint', text: '힌트 Lv UP: 외장 탱크 +1' }, 1000),
        E('e9:1', { kind: 'hint', text: '힌트 Lv UP: 외장 탱크 +1' }, 1000 + HINT_REPEAT_MS + 1),
      ],
      ctx,
    );
    expect(t.hints['200762']!.hintLv).toBe(2);
  });

  it('대조 못 한 이벤트·힌트는 확인 필요로 남는다', () => {
    const s = replay(
      [
        E('event:x', { kind: 'event', title: '읽을 수 없는 제목입니다', choices: [] }),
        E('hint:x', { kind: 'hint', text: '없는 스킬 이름의 힌트 Lv이 올랐다' }),
      ],
      ctx,
    );
    expect(s.unresolved.map((u) => u.kind)).toEqual(['event', 'hint']);
    expect(s.current!.eventId).toBeNull();
  });

  it('덱: 자동 인식은 빈 칸만, 사용자 지정은 덮어쓴다', () => {
    const s = replay(
      [
        E('deck:u', { kind: 'deck', deck: { trainee: '100101', supports: ['30001'] } }),
        E('deck:1', {
          kind: 'deck-seen',
          deck: { trainee: '999', supports: ['39999', '30002'], parents: ['100201', null] },
        }),
      ],
      ctx,
    );
    expect(s.deck.trainee).toBe('100101');
    expect(s.deck.supports.slice(0, 2)).toEqual(['30001', '30002']);
    expect(s.deck.parents).toEqual(['100201', null]);
  });

  it('미리 채운 시나리오는 정하지도 읽지도 않았을 때만 쓴다', () => {
    const scenarios = [
      { id: 'ura', nameKo: 'URA 파이널즈', aliases: [] },
      { id: 'mujinto', nameKo: '무인도에 어서 오세요', aliases: [] },
    ] as never;
    const guess = E('g', { kind: 'scenario-guess', scenario: 'ura' });
    const of = (...log: TrainingEntry[]) => replay(log, { scenarios }).deck.scenario;
    expect(of(guess)).toBe('ura');
    const read = E('c1:deck:s9', { kind: 'deck-seen', deck: { scenario: '무인도에 어서 오세요' } });
    expect(of(guess, read)).toBe('mujinto');
    expect(of(E('d', { kind: 'deck', deck: { scenario: 'mujinto' } }), guess)).toBe('mujinto');
  });

  it('사용자가 시나리오를 비우면 그 앞의 짐작은 쓰지 않는다. 비운 뒤의 짐작은 쓴다(D422)', () => {
    const of = (...log: TrainingEntry[]) => replay(log, ctx).deck.scenario;
    const guess = E('g', { kind: 'scenario-guess', scenario: 'ura' });
    const cleared = E('d', { kind: 'deck', deck: { scenario: null } });
    // 새 육성은 빈 덱을 적은 뒤에 짐작을 적는다
    const later = E('g2', { kind: 'scenario-guess', scenario: 'mujinto' });
    expect(of(guess, cleared)).toBeNull();
    expect(of(cleared, later)).toBe('mujinto');
    expect(of(guess, cleared, later)).toBe('mujinto');
    // 시나리오를 건드리지 않은 덱 기록은 짐작을 지우지 않는다
    expect(of(guess, E('d2', { kind: 'deck', deck: { trainee: '100101' } }))).toBe('ura');
  });

  it('덱: 사용자가 비운 칸은 비고, 읽지 못한 빈 칸은 덱을 지우지 않는다(D239)', () => {
    const full = {
      scenario: 'mujinto',
      trainee: '100101',
      supports: ['30001', '30002', null, null, null, null],
      parents: ['100201', '100301'],
    };
    const nothing = {
      scenario: null,
      trainee: null,
      supports: [null, null],
      parents: [null, null],
    };
    const deck = E('m:deck', { kind: 'deck', deck: full });
    const seen = E('c1:deck:s1', { kind: 'deck-seen', deck: nothing });
    expect(replay([deck, seen], ctx).deck).toMatchObject(full);
    const cleared = E('m:clear', {
      kind: 'deck',
      deck: { scenario: null, trainee: null, supports: [null, '30002'], parents: [null, '100301'] },
    });
    const d = replay([deck, seen, cleared], ctx).deck;
    expect(d).toMatchObject({ scenario: null, trainee: null, parents: [null, '100301'] });
    expect(d.supports.slice(0, 2)).toEqual([null, '30002']);
    // 주지 않은 칸은 그대로
    expect(
      replay([deck, E('m:1', { kind: 'deck', deck: { trainee: null } })], ctx).deck,
    ).toMatchObject({ ...full, trainee: null });
  });

  it('reduce는 replay(기록 + 새 기록)과 같다', () => {
    const entries = [
      hud('h1', '주니어급 7월 전반', [100, 90, 90, 80, 70]),
      E('event:1', { kind: 'event', title: '모퉁이에선 조심할게요!', choices: [] }),
      E('hint:1', { kind: 'hint', text: '외장 탱크의 힌트 Lv이 올랐다!' }),
      E('event:1', { kind: 'event', title: '모퉁이에선 조심할게요!', choices: ['a'] }),
      E('reject:1', { kind: 'reject', target: 'hint:1' }),
    ];
    let log: TrainingEntry[] = [];
    let state = replay([], ctx);
    for (const e of entries) ({ log, state } = reduce(log, e, ctx));
    expect(state).toEqual(replay(entries, ctx));
    expect(replay(log, ctx)).toEqual(state);
  });
});

/**
 * 완료 기준 2: 인식 누락·오인식이 있어도 사용자가 고치면 정답 기록과 같은 상태가 된다.
 */
describe('수동 수정 후 상태 일관', () => {
  const truthBodies = (): [string, TrainingEntryBody][] => [
    ['deck:1', { kind: 'deck-seen', deck: { trainee: '100101', supports: ['30001', '30002'] } }],
    [
      'hud:1',
      {
        kind: 'hud',
        dateText: '주니어급 7월 전반',
        stats: [100, 90, 90, 80, 70],
        skillPt: 100,
        moodText: '보통',
        energy: 100,
        turnsLeft: 60,
      },
    ],
    ['event:1', { kind: 'event', title: '모퉁이에선 조심할게요!', choices: ['a', 'b'] }],
    ['hint:1', { kind: 'hint', text: '외장 탱크의 힌트 Lv이 올랐다!' }],
    [
      'hud:2',
      {
        kind: 'hud',
        dateText: '주니어급 7월 후반',
        stats: [120, 92, 95, 82, 71],
        skillPt: 130,
        moodText: '호조',
        energy: 70,
        turnsLeft: 59,
      },
    ],
    ['event:2', { kind: 'event', title: '비 오는 날의 약속', choices: ['a'] }],
    ['hint:2', { kind: 'hint', text: '비의 날○의 힌트 Lv이 올랐다!' }],
    ['event:3', { kind: 'event', title: '함께 달리는 아침', choices: ['a'] }],
    ['hint:3', { kind: 'hint', text: '코너 회복○ 힌트 LV+2' }],
  ];
  const build = (bodies: [string, TrainingEntryBody][]) => {
    let n = 0;
    return bodies.map(([key, body]) => ({ ...body, key, seq: ++n, at: n * 1000 }) as TrainingEntry);
  };
  /** 비교할 상태(확인 필요·거절 목록·사용자 표시 여부는 빼고) */
  const essence = (s: ReturnType<typeof replay>) => ({
    deck: s.deck,
    turns: s.turns.map((t) => ({ turn: t.turn, stats: t.stats, skillPt: t.skillPt, mood: t.mood })),
    hints: Object.fromEntries(Object.entries(s.hints).map(([k, h]) => [k, h.hintLv])),
    seen: Object.keys(s.seen).sort(),
  });

  it('오인식(틀린 제목·스탯)·누락(힌트·이벤트)·중복을 고치면 정답과 같다', () => {
    const truth = replay(build(truthBodies()), ctx);

    // 인식 결과: 이벤트 2 제목 오인식(다른 카드 이벤트로 대조됨), 힌트 2 누락, 턴 2 파워 오독,
    // 이벤트 3 누락, 힌트 1이 다른 key로 두 번 잡힘, 육성마 오인식
    const noisy = build([
      ['deck:1', { kind: 'deck-seen', deck: { trainee: '100999', supports: ['30001', '30002'] } }],
      truthBodies()[1]!,
      truthBodies()[2]!,
      truthBodies()[3]!,
      ['hint:1b', { kind: 'hint', text: '외장 탱크의 힌트 Lv이 올랐다!' }],
      [
        'hud:2',
        {
          kind: 'hud',
          dateText: '주니어급 7월 후반',
          stats: [120, 92, 35, 82, 71],
          skillPt: 130,
          moodText: '호조',
          energy: 70,
          turnsLeft: 59,
        },
      ],
      ['event:2', { kind: 'event', title: '뭘 할까 싶어서 고민돼요!', choices: ['a'] }],
      ['hint:3', { kind: 'hint', text: '코너 회복○ 힌트 LV+2' }],
    ]);
    const before = replay(noisy, ctx);
    expect(essence(before)).not.toEqual(essence(truth));

    let s = noisy.length;
    const fix = (key: string, body: TrainingEntryBody): TrainingEntry =>
      ({ ...body, key, seq: ++s, at: s * 1000 }) as TrainingEntry;
    const corrected = [
      ...noisy,
      fix('m1', { kind: 'reject', target: 'hint:1b' }),
      fix('m2', { kind: 'assign-event', target: 'event:2', eventId: 's30002-00000002' }),
      fix('m3', { kind: 'set-hint', skillId: '201011', hintLv: 1 }),
      fix('m4', { kind: 'set-turn', turn: 14, stats: [null, null, 95, null, null] }),
      fix('m5', { kind: 'mark-event', eventId: 's30001-00000002', seen: true }),
      fix('m6', { kind: 'deck', deck: { trainee: '100101' } }),
    ];
    expect(essence(replay(corrected, ctx))).toEqual(essence(truth));
  });

  it('고친 뒤 같은 key 인식 갱신이 와도 사용자 수정이 유지된다', () => {
    const log = build(truthBodies());
    let n = log.length;
    const add = (key: string, body: TrainingEntryBody) =>
      ({ ...body, key, seq: ++n, at: n * 1000 }) as TrainingEntry;
    const fixed = [
      ...log,
      add('m1', { kind: 'set-turn', turn: 14, stats: [null, null, 96, null, null] }),
      add('m2', { kind: 'reject', target: 'hint:2' }),
      // 같은 화면을 계속 보고 있어 인식 갱신이 다시 옴
      add('hud:2', {
        kind: 'hud',
        dateText: '주니어급 7월 후반',
        stats: [120, 92, 35, 82, 71],
        skillPt: 130,
        moodText: '호조',
        energy: 70,
        turnsLeft: 59,
      }),
      add('hint:2', { kind: 'hint', text: '비의 날○의 힌트 Lv이 올랐다!' }),
    ];
    const st = replay(fixed, ctx);
    expect(st.turns[1]!.stats[2]).toBe(96);
    expect(st.hints['201011']).toBeUndefined();
    // 거절을 되돌리면 다시 센다
    const restored = replay([...fixed, add('m3', { kind: 'restore', target: 'hint:2' })], ctx);
    expect(restored.hints['201011']!.hintLv).toBe(1);
  });

  it('기록 순서가 섞여 들어와도(seq 기준) 같은 상태', () => {
    const log = build(truthBodies());
    const shuffled = [...log].reverse();
    expect(replay(shuffled, ctx)).toEqual(replay(log, ctx));
  });
});

describe('목표 칸(TRN-13 4단계)', () => {
  const hud = (key: string, dateText: string, goal?: object) =>
    E(key, {
      kind: 'hud',
      dateText,
      turnsLeft: 9,
      stats: [300, 300, 300, 300, 300],
      skillPt: 10,
      moodText: null,
      energy: 80,
      ...(goal ? { goal: goal as never } : {}),
    });
  const goals = (...log: TrainingEntry[]) => replay(log, ctx).turns.map((t) => t.goal);
  const short = { text: '팬을 5000명 모은다', status: 'short', fansLeft: 3752 };
  it('같은 턴에는 못 읽은 항목만 앞의 값으로 채운다', () => {
    const SEP = '주니어급 9월 전반';
    expect(goals(hud('h1', SEP, short), hud('h2', SEP))).toEqual([short]);
    const partly = { text: null, status: null, fansLeft: null };
    expect(goals(hud('h1', SEP, short), hud('h2', SEP, partly))).toEqual([short]);
    const done = { text: null, status: 'done', fansLeft: null };
    expect(goals(hud('h1', SEP, short), hud('h2', SEP, done))).toEqual([
      { ...short, status: 'done', fansLeft: null },
    ]);
  });
  it('같은 key로 다시 읽었는데 목표 칸이 가려졌어도 남고, 같은 key라도 남은 턴이 다르면 잇지 않는다', () => {
    const SEP = '주니어급 9월 전반';
    expect(goals(hud('h1', SEP, short), hud('h1', SEP))).toEqual([short]);
    const first = hud('h1', SEP, short);
    const next = { ...hud('h1', SEP), turnsLeft: 8 } as TrainingEntry;
    expect(goals(first, next)).toEqual([undefined]);
  });
  it('턴이 바뀌면 앞 턴의 팬 수를 이어 쓰지 않는다', () => {
    const log = [hud('h1', '주니어급 9월 전반', short), hud('h2', '주니어급 9월 후반')];
    expect(goals(...log)).toEqual([short, undefined]);
  });
});

describe('표시 계산', () => {
  it('카드별 남은 이벤트와 남은 힌트 스킬', () => {
    const s = replay(
      [
        E('event:1', { kind: 'event', title: '모퉁이에선 조심할게요!', choices: [] }),
        E('mark', { kind: 'mark-event', eventId: 'g0-00000001', seen: true }),
      ],
      ctx,
    );
    const r = remainingEvents(s, index);
    expect(r[0]).toMatchObject({
      total: 3,
      remaining: 2,
      remainingHintSkills: ['200332', '200331'],
    });
    expect(r.at(-1)).toMatchObject({ owner: { kind: 'common' }, remaining: 0 });
  });

  it('덱이 찼으면 제목으로 찾은 덱 밖 카드는 남은 이벤트에 넣지 않는다(D244)', () => {
    const ev = (id: string) => ({ id, nameKo: id, step: null, condition: null, choices: [] });
    const deck = ['1', '2', '3', '4', '5', '6'];
    const all = buildEventIndex({
      supports: [...deck, '7'].map((id) => ({ id, file: { items: [ev(`s${id}`)] } as never })),
    });
    const cards = (supports: (string | null)[]) =>
      remainingEvents(
        replay([E('d', { kind: 'deck', deck: { supports } })], { events: all }),
        all,
      ).map((o) => (o.owner.kind === 'support' ? o.owner.id : null));
    expect(cards(deck)).toEqual(deck);
    // 모르는 칸이 있으면 그 칸의 카드일 수 있다
    expect(cards([...deck.slice(0, 5), null])).toContain('7');
  });

  it('행동 추정과 타임라인', () => {
    const t = (stats: number[], energy: number | null = null, turn = 1): TurnSnapshot => ({
      turn,
      dateText: null,
      turnsLeft: null,
      stats,
      skillPt: null,
      mood: null,
      energy,
      at: 0,
      edited: false,
    });
    expect(
      inferAction(t([100, 100, 100, 100, 100], 80), t([120, 100, 105, 100, 100], 60, 2)),
    ).toEqual({
      kind: 'train',
      stat: 'speed',
    });
    expect(
      inferAction(t([100, 100, 100, 100, 100], 30), t([100, 100, 100, 100, 100], 80, 2)),
    ).toEqual({
      kind: 'rest',
    });
    expect(
      inferAction(t([100, 100, 100, 100, 100], 80), t([103, 103, 100, 100, 100], 60, 2)),
    ).toEqual({
      kind: 'unknown',
    });
    const s = replay(
      [
        hud('a', '주니어급 7월 전반', [100, 90, 90, 80, 70], { energy: 50 }),
        hud('b', '주니어급 7월 후반', [100, 90, 90, 80, 95], { energy: 55 }),
      ],
      ctx,
    );
    const rows = timeline(s);
    expect(rows[1]!.delta).toEqual([0, 0, 0, 0, 25]);
    expect(rows[1]!.action).toEqual({ kind: 'train', stat: 'wit' });
  });

  it('목표 비중 대비', () => {
    const p = statProgress([300, 200, 200, 100, 200], {
      speed: 0.4,
      stamina: 0.2,
      power: 0.2,
      guts: 0.1,
      wit: 0.1,
    });
    expect(p[0]).toMatchObject({ share: 0.3, target: 0.4, targetValue: 400 });
    expect(
      statProgress([300, null, 1, 1, 1], { speed: 1, stamina: 0, power: 0, guts: 0, wit: 0 })[0]!
        .share,
    ).toBeNull();
  });
});

describe('인식 사건 → 기록', () => {
  it('육성 사건과 인자 사건만 기록하고 key에 접두어', () => {
    expect(
      entryFromRecognition({
        type: 'training-start',
        at: 0,
        key: 's1',
        trainee: [{ id: '100101', score: 0.8, count: 30 }],
        supports: [
          [{ id: '30001', score: 0.6, count: 20 }],
          [{ id: '30002', score: 0.1, count: 3 }],
          [],
        ],
        parents: [[], []],
      }),
    ).toEqual({
      key: 'deck:s1',
      body: {
        kind: 'deck-seen',
        deck: { trainee: '100101', supports: ['30001', null, null], parents: [null, null] },
      },
    });
    expect(
      entryFromRecognition({ type: 'screen', at: 0, kind: 'other', profileId: null }),
    ).toBeNull();
    expect(
      entryFromRecognition({
        type: 'training-hint',
        at: 0,
        key: 'k',
        text: 'x',
        raw: [],
        votes: { text: 1, total: 1 },
      })!.key,
    ).toBe('hint:k');
  });
});

describe('등급 기호 보정', () => {
  it('OCR 끝 기호 → ○·◎', () => {
    expect(skills.match('코너 회복()')!.skill.id).toBe('200332');
    expect(skills.match('코너 회복@')!.skill.id).toBe('200331');
    expect(skills.match('비의 날)')!.skill.id).toBe('201011');
  });
});

describe('제목 대조 보정', () => {
  const idx = buildEventIndex({
    supports: [
      {
        id: '30009',
        file: file('support', '30009', [
          ev('s30009-00000001', 'See Ya! 꿈을 좇는 친구'),
          ev('s30009-00000002', '전・력・경・주!!'),
        ]),
      },
    ],
  });
  it('가운뎃점 종류가 달라도 같은 제목', () => {
    expect(matchEventTitle(idx, '전ㆍ력ㆍ경ㆍ주!')[0]!.id).toBe('s30009-00000002');
  });
  it('라틴 부분을 잘못 읽어도 한글로 대조', () => {
    expect(matchEventTitle(idx, '566 \\28! 꿈을 좋는 친구')[0]!.id).toBe('s30009-00000001');
  });
  it('끝 기호 "(?" → ○', () => {
    expect(skills.match('코너 회복(?')!.skill.id).toBe('200332');
  });
});

describe('시기 추정', () => {
  it('월을 잘못 읽으면: 반기가 직전과 같으면 같은 턴, 다르면 바로 다음 턴(리뷰 10)', () => {
    expect(parseTrainingDate('주니어급 14월 후반', 21)!.turn).toBe(22);
    // 11월 후반(턴 22) 뒤 같은 화면이 '14월 후반'으로 읽혀도 턴 22(예전: 24로 뜀)
    expect(parseTrainingDate('주니어급 14월 후반', 22)!.turn).toBe(22);
    expect(parseTrainingDate('주니어급 14월 후반')).toBeNull();
    // 해가 바뀌면 추정하지 않는다
    expect(parseTrainingDate('주니어급 14월 전반', 24)).toBeNull();
  });
});

describe('힌트 표 필요 Pt = 구입장 계산(상위 단계는 하위 합산)', () => {
  const tiers = {
    byId: (id: string) =>
      ({
        '200331': { id: '200331', name: '코너 회복◎', cost: 200 },
        '200332': { id: '200332', name: '코너 회복○', cost: 200 },
        '200762': { id: '200762', name: '외장 탱크', cost: 180 },
      })[id],
    family: (id: string) => (id.startsWith('20033') ? ['200331', '200332'] : [id]),
    lower: (id: string) => (id === '200331' ? ['200332'] : []),
  };
  const hints = (lvs: Record<string, number>) =>
    replay(
      Object.entries(lvs).map(([skillId, hintLv], i) =>
        E(`m${i}`, { kind: 'set-hint', skillId, hintLv }),
      ),
      ctx,
    );
  it('◎만 힌트: 하위 ○는 Lv0으로 더한다', () => {
    const r = hintRows(hints({ '200331': 2 }), skills, { tiers });
    expect(r[0]!.cost).toBe(160 + 200);
  });
  it('하위 ○도 힌트가 있으면 그 Lv, 습득했으면 빼고, 상태 할인은 같이', () => {
    const s = hints({ '200331': 2, '200332': 3 });
    expect(hintRows(s, skills, { tiers }).find((x) => x.skillId === '200331')!.cost).toBe(
      160 + 140,
    );
    expect(
      hintRows(s, skills, { tiers, owned: ['200332'] }).find((x) => x.skillId === '200331')!.cost,
    ).toBe(160);
    expect(hintRows(hints({ '200762': 1 }), skills, { tiers, discount: 10 })[0]!.cost).toBe(144);
  });
  it('배운 스킬은 표시하고 Pt를 비우며, 구입장에는 습득으로 알린다(D180)', () => {
    const log = (...more: TrainingEntryBody[]) =>
      replay(
        [
          E('a', { kind: 'set-hint', skillId: '200331', hintLv: 2 }),
          E('b', { kind: 'set-hint', skillId: '200762', hintLv: 3 }),
          ...more.map((b, i) => E(`x${i}`, b)),
        ],
        ctx,
      );
    const row = (s: ReturnType<typeof log>, id: string) =>
      hintRows(s, skills, { tiers }).find((r) => r.skillId === id)!;
    const seen = { kind: 'skill-seen', name: '외장 탱크', hintLv: null, cost: null } as const;
    const s = log({ ...seen, acquired: true });
    expect(row(s, '200762')).toMatchObject({ acquired: true, cost: null, hintLv: 3 });
    expect(row(s, '200331')).toMatchObject({ acquired: false, cost: 360 });
    expect(hintsForBudget(s, tiers)).toEqual([{ skillId: '200331', hintLv: 2 }]);
    expect(learnedForBudget(s, tiers)).toEqual(['200762']);
    // 직접 고친 값이 먼저다
    const no = log(
      { ...seen, acquired: true },
      { kind: 'set-acquired', skillId: '200762', acquired: false },
    );
    expect(row(no, '200762')).toMatchObject({ acquired: false, cost: 126 });
    expect(learnedForBudget(no, tiers)).toEqual([]);
    // 아래 단계를 배웠으면 상위 단계가 싸진다. 힌트를 받은 적 없는 다른 스킬은 알리지 않는다
    const low = log(
      { kind: 'set-acquired', skillId: '200332', acquired: true },
      { kind: 'set-acquired', skillId: '999999', acquired: true },
    );
    expect(row(low, '200331').cost).toBe(160);
    expect(learnedForBudget(low, tiers)).toEqual(['200332']);
  });
  it('상위 단계를 배웠으면 아래 단계의 힌트도 배운 것이다. 자기 페널티 단계는 배운 것이 아니다(D180)', () => {
    const bad = {
      ...tiers,
      byId: (id: string) =>
        id === '200333' ? { id, name: '코너 회복×', cost: 50, harm: 'penalty' } : tiers.byId(id),
      lower: (id: string) =>
        id === '200331' ? ['200332', '200333'] : id === '200332' ? ['200333'] : [],
    };
    const s = replay(
      [
        E('a', { kind: 'set-hint', skillId: '200332', hintLv: 1 }),
        E('b', { kind: 'set-acquired', skillId: '200331', acquired: true }),
      ],
      ctx,
    );
    expect(hintRows(s, skills, { tiers: bad })[0]).toMatchObject({ acquired: true, cost: null });
    expect(hintsForBudget(s, bad)).toEqual([]);
    expect(learnedForBudget(s, bad)).toEqual(['200332']);
  });
  it('진화한 스킬을 배웠으면 진화 전 스킬과 그 아래 단계도 배운 것이다(D227)', () => {
    const evolved = {
      ...tiers,
      byId: (id: string) =>
        id === 'evo'
          ? { id, name: '진화', cost: 0, evolvesFrom: { skillId: '200331' } }
          : tiers.byId(id),
    };
    const log = (...more: TrainingEntryBody[]) =>
      replay(
        [
          E('a', { kind: 'set-hint', skillId: '200331', hintLv: 2 }),
          E('b', { kind: 'set-hint', skillId: '200332', hintLv: 1 }),
          E('c', { kind: 'set-acquired', skillId: 'evo', acquired: true }),
          ...more.map((b, i) => E(`x${i}`, b)),
        ],
        ctx,
      );
    const s = log();
    expect(hintsForBudget(s, evolved)).toEqual([]);
    expect(learnedForBudget(s, evolved).sort()).toEqual(['200331', '200332']);
    expect(hintRows(s, skills, { tiers: evolved }).every((r) => r.acquired)).toBe(true);
    // 직접 고친 값이 먼저다
    const no = log({ kind: 'set-acquired', skillId: '200331', acquired: false });
    expect(hintsForBudget(no, evolved).map((h) => h.skillId)).toContain('200331');
  });
  it('계열 사전이 없으면 힌트 할인만', () => {
    expect(hintRows(hints({ '200331': 2 }), skills)[0]!.cost).toBe(160);
  });
});

describe('육성 시나리오(출시 규칙·저장값 호환)', () => {
  const d = (krDate: string | null, krEstimated: string | null = null) => ({
    krDate,
    krEstimated,
    jpDate: null,
  });
  const sc = (
    id: string,
    nameKo: string,
    order: number,
    dates: ReturnType<typeof d>,
    aliases: string[] = [],
  ) => ({
    id,
    nameKo,
    aliases,
    order,
    dates,
    evidence: ['x'],
  });
  const items = [
    sc('ura', 'URA', 1, d('2022-06-20'), ['URA 파이널즈']),
    sc('larc', '개선문', 6, d(null, '2024-12-11'), ["프로젝트 L'Arc"]),
    sc('mujinto', '무인도', 11, d('2026-10-16')),
    sc('onsen', '온천', 12, d(null, '2027-02-17')),
  ];
  it('id·이름·별칭으로 읽는다(공백·기호 무시)', () => {
    expect(resolveScenario('URA 파이널즈', items)?.id).toBe('ura');
    expect(resolveScenario("프로젝트 L'Arc", items)?.id).toBe('larc');
    expect(resolveScenario('프로젝트L Arc', items)?.id).toBe('larc');
    expect(resolveScenario('mujinto', items)?.nameKo).toBe('무인도');
    expect(resolveScenario('없음', items)).toBeNull();
    expect(resolveScenario(null, items)).toBeNull();
  });
  it('출시된 것만 최신이 위, 예상일 + 7일이면 저절로, 미출시 포함이면 전부, 저장값은 남긴다', () => {
    const ids = (o: Parameters<typeof scenarioOptions>[1]) =>
      scenarioOptions(items, o).map((s) => s.id);
    expect(ids({ includeUpcoming: false, today: '2026-12-12' })).toEqual([
      'mujinto',
      'larc',
      'ura',
    ]);
    expect(ids({ includeUpcoming: false, today: '2027-02-24' })[0]).toBe('onsen');
    expect(ids({ includeUpcoming: true, today: '2026-12-12' })).toHaveLength(4);
    expect(ids({ includeUpcoming: false, today: '2026-12-12', current: 'onsen' })[0]).toBe('onsen');
  });
});

describe('실기기 HUD·힌트 문구(APK 106 확인 결과)', () => {
  it('"주니어급 데뷔 이전": 남은 턴(데뷔전까지)으로 턴을 정한다', () => {
    expect(parseTrainingDate('주니어급 데뷔 이전', null, 11)).toMatchObject({ year: 1, turn: 1 });
    expect(parseTrainingDate('주니어급 데뷔이전', null, 8)!.turn).toBe(4);
    expect(parseTrainingDate('주니어급 데뷔 이전', 3, null)!.turn).toBe(3);
    expect(parseTrainingDate('주니어급 데뷔 이전', null, null)).toBeNull();
  });
  it("데뷔 이전의 '실전'(남은 턴 0)은 데뷔전 날이고, 레이스 날로 남는다(D332)", () => {
    const day = (key: string, stats: number[], turnsLeft: number) =>
      hud(key, '주니어급 데뷔 이전', stats, { turnsLeft });
    const [a, b] = [
      [150, 126, 112, 83, 133],
      [162, 126, 118, 83, 133],
    ];
    const s = replay([day('a', a!, 1), day('b', b!, 0)], ctx);
    expect(s.turns.map((t) => [t.turn, t.turnsLeft])).toEqual([
      [11, 1],
      [12, 0],
    ]);
    // 옛 기록에서 멀리 떨어진 턴의 0은 잘못 읽은 것이다
    const early = replay([day('a', a!, 9), day('b', a!, 0)], ctx);
    expect(early.turns.at(-1)).toMatchObject({ turn: 3, turnsLeft: 9 });
    // 이제 인식기는 '실전'일 때만 0을 낸다: 여러 턴을 놓쳤어도 데뷔전 날이다
    const read = entryFromRecognition({
      type: 'training-hud',
      at: 0,
      key: 'h1',
      dateText: '주니어급 데뷔 이전',
      turnsLeft: 0,
      stats: b!,
      skillPt: null,
      moodText: null,
      energy: null,
    })!;
    const missed = replay([day('a', a!, 9), E(read.key, read.body)], ctx);
    expect(missed.turns.at(-1)).toMatchObject({ turn: 12, turnsLeft: 0 });
    // 시기 글자를 조금 틀리게 읽어도, 전혀 못 알아봐도 6월 전반에 머물지 않는다(D372)
    for (const dateText of ['주니어급 데뷔 이진', '주니어급 네뷔 미전']) {
      const e = { ...read.body, dateText } as typeof read.body;
      const s = replay([day('a', a!, 1), E(read.key, e)], ctx);
      expect(s.turns.map((t) => [t.turn, t.turnsLeft])).toEqual([
        [11, 1],
        [12, 0],
      ]);
    }
    expect(hudTurn(read.body as never)).toBe(12);
    expect(hudTurn({ dateText: '주니어급 데뷔 이전', turnsLeft: 0 })).toBeNull();
  });
  it('남은 턴이 가려진 채 스탯만 오르면 다음 턴으로 짐작하되 짐작이라고 남기고, 읽으면 바로잡는다(D373)', () => {
    const at = (key: string, speed: number, turnsLeft: number | null) =>
      hud(key, '주니어급 데뷔 이전', [speed, 126, 112, 83, 133], { turnsLeft });
    const april = at('a', 150, 5);
    const guess = replay([april, at('b', 162, null)], ctx);
    expect(guess.turns.at(-1)).toMatchObject({ turn: 8, guessed: true });
    // 같은 턴이었다
    const same = replay([april, at('b', 162, null), at('c', 162, 5)], ctx);
    expect(same.turns.map((t) => [t.turn, t.guessed])).toEqual([[7, undefined]]);
    // 짐작이 맞았다
    const next = replay([april, at('b', 162, null), at('c', 170, 3)], ctx);
    expect(next.turns.map((t) => [t.turn, t.guessed])).toEqual([
      [7, undefined],
      [8, undefined],
      [9, undefined],
    ]);
  });
  it('시기를 못 읽어도 스탯은 남는다(패널이 "아직 HUD를 읽지 못했어요"로 남지 않게)', () => {
    const s = replay(
      [hud('h', '???', [116, 126, 112, 83, 133], { skillPt: 180, turnsLeft: 11 })],
      ctx,
    );
    expect(s.turns).toHaveLength(1);
    expect(s.turns[0]).toMatchObject({ turn: 0, stats: [116, 126, 112, 83, 133], skillPt: 180 });
    // 나중에 시기를 읽으면 그 턴이 최신
    const s2 = replay(
      [
        hud('a', '???', [116, 126, 112, 83, 133]),
        hud('b', '주니어급 데뷔 이전', [120, 126, 112, 83, 133], { turnsLeft: 10 }),
      ],
      ctx,
    );
    expect(s2.turns.at(-1)!.turn).toBe(2);
  });
  it('"힌트 Lv UP: 이름 +n" 문구', () => {
    expect(parseHintText('힌트 Lv UP: 확실한 발걸음 +1')).toEqual({
      name: '확실한 발걸음',
      delta: 1,
    });
    expect(parseHintText('힌트 LvUP 코너 회복○ +2')).toEqual({ name: '코너 회복○', delta: 2 });
    expect(parseHintText('힌트 Lv UP:')).toBeNull();
  });
});

describe('여러 카드에 있는 같은 이벤트(D112)', () => {
  const at = (id: string, label: string) => ({
    ...index.byId('s30001-00000001')!.event,
    id,
    choices: [{ index: 0, label, kind: 'choice' as const, outcomes: [] }],
  });
  it('내용이 같은 것은 하나로, 많은 쪽이 먼저', () => {
    const list = distinctEvents([at('x', '가'), at('y', '나'), at('z', '나')]);
    expect(list.map((e) => e.id)).toEqual(['y', 'x']);
  });
  it('덱에 그 카드가 있으면 덱 카드의 이벤트로 맞춘다', () => {
    const withShared = {
      ...ctx,
      events: {
        ...index,
        all: [
          { event: at('s9-1', '가'), owner: { kind: 'shared' as const }, key: index.all[0]!.key },
          ...index.all,
        ],
        byId: (id: string) =>
          id === 's9-1'
            ? { event: at('s9-1', '가'), owner: { kind: 'shared' as const }, key: '' }
            : index.byId(id),
      },
    };
    const title = index.all[0]!.event.nameKo;
    const read = { kind: 'event', key: 'e', at: 0, seq: 2, title, choices: [] } as TrainingEntry;
    const deck = {
      kind: 'deck',
      key: 'd',
      at: 0,
      seq: 1,
      deck: { supports: ['30001'] },
    } as unknown as TrainingEntry;
    expect(replay([deck, read], withShared).current!.eventId).toBe(index.all[0]!.event.id);
    expect(replay([read], withShared).current!.eventId).toBe('s9-1');
  });
});

describe('buildTitleLookup', () => {
  const t = (
    id: string,
    nameKo: string,
    ownerId: string,
    owner: 'support' | 'chara' = 'support',
  ) => ({
    id,
    nameKo,
    owner,
    ownerId,
  });
  it('가장 비슷한 제목의 주인. 4명 이상이면 이벤트 id까지, 너무 흔하면 고르지 않는다', () => {
    const lookup = buildTitleLookup([
      t('a', '모퉁이에선 조심할게요!', '30001'),
      t('b', '새해의 포부', '100101', 'chara'),
      t('c', '새해의 포부', '100201', 'chara'),
      t('d', '새해의 포부', '100301', 'chara'),
      t('e', '새해의 포부', '100401', 'chara'),
    ]);
    expect(lookup('모퉁이에선 조심할게요')).toEqual([{ kind: 'support', id: '30001' }]);
    expect(lookup('새해의 포부').map((o) => [o.id, o.eventId])).toEqual([
      ['100101', 'b'],
      ['100201', 'c'],
      ['100301', 'd'],
      ['100401', 'e'],
    ]);
    const all = buildTitleLookup(
      Array.from({ length: 13 }, (_, i) => t(`n${i}`, '신년의 포부', `${1000 + i}`, 'chara')),
    );
    expect(all('신년의 포부')).toEqual([]);
    expect(lookup('전혀 다른 글자들')).toEqual([]);
  });
});

describe('leftoverHud(끝낸 육성의 화면이 아직 떠 있음, D104·D359)', () => {
  const OLD = [152, 154, 135, 109, 139];
  const finished = (turnsLeft: number, stats = OLD) =>
    replay([hud('h1', '주니어급 데뷔 이전', stats, { turnsLeft, skillPt: 240 })], ctx);
  const see = (
    stats: (number | null)[],
    turnsLeft: number | null,
    {
      of = finished(2),
      ...over
    }: { of?: ReturnType<typeof replay>; dateText?: string | null; agree?: object } = {},
  ) =>
    leftoverHud(of, {
      kind: 'hud',
      dateText: '주니어급 데뷔 이전',
      stats,
      skillPt: 140,
      moodText: null,
      energy: null,
      turnsLeft,
      ...over,
    } as Parameters<typeof leftoverHud>[1]);

  it('턴과 스탯이 그대로면 끝낸 육성: 한 칸을 잘못 읽었거나, 둘만 읽었거나, 시기를 못 읽어도', () => {
    expect(see(OLD, 2)).toBe('old');
    expect(see([152, 154, 135, 109, 140], 2)).toBe('old');
    expect(see([15, 154, 135, 109, 139], 2)).toBe('old');
    expect(see([152, 154, null, null, null], 2)).toBe('old');
    expect(see(OLD, null)).toBe('old');
    expect(see(OLD, null, { dateText: null })).toBe('old');
  });
  it('턴이 다르면 새 육성(되돌아감)이거나 이어서 하는 것(나아감)', () => {
    // 같은 육성마를 몇 턴 만에 다시 시작하면 처음 스탯이 같을 수 있다
    expect(see(OLD, 11)).toBe('new');
    expect(see(OLD, 1)).toBe('new');
  });
  it('비슷한 턴부터 읽은 새 육성: 두 칸 넘게 다르면 새 육성이다', () => {
    expect(see([116, 141, 142, 83, 113], 2)).toBe('new');
    expect(see([152, 154, 160, 80, 139], 2)).toBe('new');
    expect(see([116, 141, null, null, null], null, { dateText: null })).toBe('new');
  });
  it('읽은 칸이 모자라면 아직 모른다. 덮인 칸의 값은 앞에 낸 것이라 세지 않는다', () => {
    expect(see([152, null, null, null, null], 2)).toBe('unsure');
    expect(see([116, 154, null, null, null], 2)).toBe('unsure');
    expect(see(OLD, 2, { agree: { stats: [0, 0, 0, 0, 0], skillPt: 2 } })).toBe('unsure');
  });
  it('끝낸 육성에 견줄 스탯이 없으면 새 육성을 놓치지 않는다', () => {
    expect(see(OLD, 2, { of: replay([], ctx) })).toBe('new');
    expect(see(OLD, 2, { of: finished(2, [152, null, null, null, null] as never) })).toBe('new');
  });
});

describe('isNewRun(새 육성 감지)', () => {
  const body = (dateText: string, stats: (number | null)[], turnsLeft: number | null = null) => ({
    kind: 'hud' as const,
    dateText,
    stats,
    skillPt: null,
    moodText: null,
    energy: null,
    turnsLeft,
  });
  const prev = replay(
    [hud('h1', '주니어급 4월 후반', [140, 141, 121, 83, 143], { turnsLeft: 4 })],
    ctx,
  );

  it('데뷔 이전으로 턴이 되돌아가면 새 육성(실기기 APK 108)', () => {
    expect(isNewRun(prev, body('주니어급 데뷔 이전', [90, 80, 85, 70, 80], 11))).toBe(true);
  });

  it('근거 하나로는 아니다: 스탯 합만 줄거나, 턴만 되돌아가면(실기기 APK 109 가짜 new-run)', () => {
    expect(isNewRun(prev, body('', [90, 80, 85, 70, 80]))).toBe(false);
    expect(isNewRun(prev, body('', [140, 141, 1, 83, 143]))).toBe(false);
    expect(isNewRun(prev, body('주니어급 데뷔 이전', [140, 141, 121, 83, 143], 11))).toBe(false);
  });

  it('몇 턴만 하고 다시 시작해 스탯 합이 조금만 줄어도 새 육성(실기기 APK 118: 689 → 595)', () => {
    const run = (stats: (number | null)[], skillPt: number | null) =>
      isNewRun(
        replay(
          [
            hud('h1', '주니어급 데뷔 이전', [152, 154, 135, 109, 139], {
              turnsLeft: 6,
              skillPt: 215,
            }),
          ],
          ctx,
        ),
        { ...body('주니어급 데뷔 이전', stats, 11), skillPt },
      );
    expect(run([116, 141, 142, 83, 113], 180)).toBe(true);
    // 못 읽은 칸이 있어도 나머지로 본다
    expect(run([116, null, 142, 83, 113], null)).toBe(true);
    // 스탯 두 칸과 Pt
    expect(run([116, 160, 142, 83, 150], 180)).toBe(true);
    expect(run([116, 160, 142, 83, 150], 230)).toBe(false);
    // 한 칸이 자릿수를 잃음(154 → 54)과 Pt 오독, 끝자리만 다르게 읽음
    expect(run([152, 54, 135, 109, 139], 21)).toBe(false);
    expect(run([151, 153, 134, 108, 138], 214)).toBe(false);
  });

  it('트레이닝 화면의 남은 턴 0은 턴을 정하지 않는다(턴 12로 뛰지 않음)', () => {
    expect(parseTrainingDate('주니어급 데뷔 이전', null, 0)).toBeNull();
    expect(parseTrainingDate('주니어급 데뷔 이전', 5, 0)?.turn).toBe(5);
  });

  it('같은 육성의 다음 턴·기록이 없을 때는 아니다', () => {
    expect(isNewRun(prev, body('주니어급 5월 전반', [142, 141, 125, 83, 143]))).toBe(false);
    expect(isNewRun(replay([], ctx), body('주니어급 데뷔 이전', [90, 80, 85, 70, 80], 11))).toBe(
      false,
    );
  });
});

describe('스탯 자릿수 잃은 OCR', () => {
  it('직전 값의 60% 아래로 떨어진 스탯은 버리고 앞 값을 둔다(실기기: 파워 113 → 1)', () => {
    const s = replay(
      [
        hud('h1', '주니어급 7월 전반', [134, 141, 113, 83, 133]),
        hud('h2', '주니어급 7월 후반', [140, 141, 1, 83, 143]),
      ],
      ctx,
    );
    expect(s.turns.at(-1)!.stats).toEqual([140, 141, 113, 83, 143]);
    expect(s.turns[0]!.stats[2]).toBe(113);
  });
});

describe('스킬 Pt 오독', () => {
  it('직전 값의 절반 아래는 한 번은 오독(직전 값), 다음 HUD에서도 같으면 받아들인다', () => {
    const one = replay(
      [
        hud('h1', '주니어급 7월 전반', [100, 100, 100, 100, 100], { skillPt: 190 }),
        hud('h2', '주니어급 7월 후반', [100, 100, 100, 100, 100], { skillPt: 6 }),
      ],
      ctx,
    );
    expect(one.turns.at(-1)!.skillPt).toBe(190);
    const twice = replay(
      [
        hud('h1', '주니어급 7월 전반', [100, 100, 100, 100, 100], { skillPt: 190 }),
        hud('h2', '주니어급 7월 후반', [100, 100, 100, 100, 100], { skillPt: 40 }),
        hud('h3', '주니어급 8월 전반', [100, 100, 100, 100, 100], { skillPt: 42 }),
      ],
      ctx,
    );
    expect(twice.turns.map((t) => t.skillPt)).toEqual([190, 190, 42]);
  });
});

describe('덱 카드·인자별 스킬(TRN-09)', () => {
  const s = replay(
    [
      E('hint:1', { kind: 'hint', text: '외장 탱크의 힌트 Lv이 올랐다!' }),
      E('m:a', { kind: 'set-acquired', skillId: '200012', acquired: true }),
      E('m:p', { kind: 'link-parent', slot: 1, individualId: 'ind-1' }),
    ],
    ctx,
  );

  it('획득 직접 체크·부모 연결이 상태에 남는다', () => {
    expect(s.acquired['200012']).toEqual({ acquired: true, manual: true });
    expect(s.parentLinks).toEqual([null, 'ind-1']);
  });

  it('직접 체크가 습득 화면 인식보다 우선, null이면 인식 값으로', () => {
    const t = replay(
      [
        E('m:a', { kind: 'set-acquired', skillId: '200762', acquired: false }),
        E('k1', { kind: 'skill-seen', name: '외장 탱크', hintLv: 1, cost: 144, acquired: true }),
      ],
      ctx,
    );
    expect(t.acquired['200762']).toEqual({ acquired: false, manual: true });
    const u = replay(
      [
        E('m:a', { kind: 'set-acquired', skillId: '200762', acquired: false }),
        E('m:b', { kind: 'set-acquired', skillId: '200762', acquired: null }),
        E('k1', { kind: 'skill-seen', name: '외장 탱크', hintLv: 1, cost: 144, acquired: true }),
      ],
      ctx,
    );
    expect(u.acquired['200762']).toEqual({ acquired: true, manual: false });
  });

  it('서포트: 힌트 → 이벤트, 같은 스킬은 한 번', () => {
    const rows = supportSkillRows(s, {
      hintSkills: ['200762', '200332'],
      eventSkills: ['200012', '200762'],
    });
    expect(rows.map((r) => [r.skillId, r.source, r.hintLv, r.acquired])).toEqual([
      ['200762', 'hint', 1, false],
      ['200332', 'hint', 0, false],
      ['200012', 'event', 0, true],
    ]);
    expect(skillRowsSummary(rows)).toEqual({ total: 3, hinted: 1, acquired: 1 });
  });

  it('육성마: 고유 → 초기 → 각성 → 이벤트', () => {
    const rows = traineeSkillRows(s, {
      skills: { unique: ['100011'], innate: ['200012'], awakening: ['200332'], event: ['200012'] },
    });
    expect(rows.map((r) => r.source)).toEqual(['unique', 'innate', 'awakening']);
  });

  it('부모: 흰 인자만 스킬로, 별 많은 것 먼저', () => {
    const f = parentSkillFactors(
      [
        { name: '스피드', stars: 3, colorCategory: 'stat' },
        { name: '좋은 출발', stars: 1 },
        { name: '외장 탱크', stars: 3, category: 'skill' },
        { name: '좋은 출발', stars: 2 },
        { name: '도쿄 레이스', stars: 2, category: 'race' },
      ],
      skills,
    );
    expect(parentSkillRows(s, f).map((r) => [r.skillId, r.stars])).toEqual([
      ['200762', 3],
      ['200012', 2],
    ]);
  });
});

describe('처음 보는 이벤트 기록(TRN-10)', () => {
  const mine: MyEvent = {
    id: 'my-1',
    title: '무인도 프로젝트, 시동!',
    choices: [
      { label: '힘차게 간다', result: null },
      { label: '천천히 간다', result: null },
    ],
    scenarioId: 'mujinto',
    owner: { kind: 'scenario', id: null },
    trainee: null,
    picked: null,
    memo: '',
    savedAt: '2026-12-15T00:00:00Z',
    updatedAt: '2026-12-15T00:00:00Z',
  };
  const my = buildMyEventIndex([mine]);

  it('데이터 → 내 기록 순: 데이터에 있으면 데이터, 없으면 내 기록(확인 필요에서 빠짐)', () => {
    const s = replay([E('e:1', { kind: 'event', title: '무인도 프로젝트 시동', choices: [] })], {
      ...ctx,
      myEvents: my,
    });
    expect(s.current).toMatchObject({ eventId: null, myEventId: 'my-1' });
    expect(s.unresolved).toEqual([]);
    const d = replay([E('e:1', { kind: 'event', title: '모퉁이에선 조심할게요!', choices: [] })], {
      ...ctx,
      myEvents: buildMyEventIndex([{ ...mine, title: '모퉁이에선 조심할게요!' }]),
    });
    expect(d.current).toMatchObject({ eventId: 's30001-00000001', myEventId: null });
  });

  it('사용자가 "대조 안 함"으로 고친 이벤트는 내 기록으로도 맞추지 않는다', () => {
    const s = replay(
      [
        E('e:1', { kind: 'event', title: '무인도 프로젝트, 시동!', choices: [] }),
        E('m:x', { kind: 'assign-event', target: 'e:1', eventId: null }),
      ],
      { ...ctx, myEvents: my },
    );
    expect(s.current?.myEventId).toBeNull();
  });

  it('저장 초안: 못 찾은 이벤트의 제목·선택지·이어 읽은 결과 문구, 고른 선택지에 결과를 붙인다', () => {
    const s = replay(
      [
        E('deck', { kind: 'deck', deck: { trainee: '100101' } }),
        E('e:2', { kind: 'event', title: '처음 보는 이벤트', choices: ['A', 'B'] }),
        E('h:1', { kind: 'hint', text: '「외장 탱크」의 힌트 Lv이 1 올랐다' }),
      ],
      ctx,
    );
    const d = draftMyEvent(s, { scenarioId: 'mujinto' })!;
    expect(d).toMatchObject({
      title: '처음 보는 이벤트',
      trainee: '100101',
      results: ['「외장 탱크」의 힌트 Lv이 1 올랐다'],
    });
    const rec = myEventFromDraft({ ...d, picked: 1 }, { id: 'my-2', now: 'T' });
    expect(rec.choices).toEqual([
      { label: 'A', result: null },
      { label: 'B', result: '「외장 탱크」의 힌트 Lv이 1 올랐다' },
    ]);
    // 이미 맞춘 이벤트는 초안이 없다
    expect(
      draftMyEvent(
        replay([E('e', { kind: 'event', title: '모퉁이에선 조심할게요!', choices: [] })], ctx),
        { scenarioId: null },
      ),
    ).toBeNull();
  });

  it('데이터에 들어온 기록 표시·검색', () => {
    expect([...myEventsInData([mine], (t) => t.includes('무인도'))]).toEqual(['my-1']);
    expect(searchMyEvents([mine], '천천히').map((e) => e.id)).toEqual(['my-1']);
    expect(searchMyEvents([mine], '없는 글자')).toEqual([]);
  });
});

describe('내 이벤트 기록 리뷰 반영(#126)', () => {
  const base: MyEvent = {
    id: 'a',
    title: '같은 제목',
    choices: [],
    scenarioId: 'mujinto',
    owner: { kind: 'scenario', id: null },
    trainee: null,
    picked: null,
    memo: '',
    savedAt: 'T',
    updatedAt: 'T',
  };

  it('저장 전 정리: 길이 상한 자르기, 빈 선택지를 빼고 고른 선택지 번호를 다시 맞춘다', () => {
    const c = cleanMyEvent({
      ...base,
      title: '  ' + '가'.repeat(200) + '  ',
      choices: [
        { label: '', result: null },
        { label: 'B', result: '  ' },
        { label: 'C', result: '결과'.repeat(300) },
      ],
      picked: 2,
      memo: 'm'.repeat(600),
    });
    expect(c.title).toHaveLength(MY_EVENT_LIMITS.title);
    expect(c.choices.map((x) => x.label)).toEqual(['B', 'C']);
    expect(c.choices[0]!.result).toBeNull();
    expect(c.choices[1]!.result).toHaveLength(MY_EVENT_LIMITS.result);
    expect(c.picked).toBe(1);
    expect(c.memo).toHaveLength(MY_EVENT_LIMITS.memo);
    expect(
      cleanMyEvent({ ...base, choices: [{ label: '', result: null }], picked: 0 }).picked,
    ).toBeNull();
  });

  it('대조: 같은 제목이면 같은 시나리오·육성마의 기록을 우선', () => {
    const idx = buildMyEventIndex([
      { ...base, id: 'other', scenarioId: 'larc' },
      { ...base, id: 'same', scenarioId: 'mujinto' },
      { ...base, id: 'trainee', scenarioId: null, trainee: '100101' },
    ]);
    expect(idx.match('같은 제목', { scenarioId: 'mujinto' })?.event.id).toBe('same');
    expect(idx.match('같은 제목', { scenarioId: 'larc' })?.event.id).toBe('other');
    expect(idx.match('같은 제목', { trainee: '100101' })?.event.id).toBe('trainee');
  });
});

describe('리뷰 I2: 높게 잘못 읽은 스탯·턴 수정', () => {
  it('파워 113이 1130으로 읽힘 → 턴 수정 113 → 다음 턴 HUD 120을 받는다', () => {
    const s = replay(
      [
        hud('h1', '주니어급 7월 전반', [100, 100, 1130, 100, 100], { skillPt: 100 }),
        E('m:fix', { kind: 'set-turn', turn: 13, stats: [null, null, 113, null, null] }),
        hud('h2', '주니어급 7월 후반', [101, 101, 120, 101, 101], { skillPt: 110 }),
      ],
      ctx,
    );
    expect(s.turns.map((t) => t.stats[2])).toEqual([113, 120]);
  });

  it('고친 턴에 같은 오독이 또 와도 다음 턴의 맞는 스탯·Pt를 받는다(D241)', () => {
    const wrong = { skillPt: 1200, agree: { stats: [2, 2, 2, 2, 2], skillPt: 2 } };
    const right = { skillPt: 130, agree: { stats: [1, 1, 1, 1, 1], skillPt: 1 } };
    const s = replay(
      [
        hud('h1', '주니어급 7월 전반', [100, 100, 1130, 100, 100], wrong),
        E('m:fix', {
          kind: 'set-turn',
          turn: 13,
          stats: [null, null, 113, null, null],
          skillPt: 120,
        }),
        hud('h2', '주니어급 7월 전반', [104, 100, 1130, 100, 100], wrong),
        hud('h3', '주니어급 7월 후반', [105, 101, 125, 101, 101], right),
      ],
      ctx,
    );
    expect(s.turns.map((t) => [t.stats[0], t.stats[2], t.skillPt])).toEqual([
      [104, 113, 120],
      [105, 125, 130],
    ]);
  });

  it('고치지 않아도 같은 낮은 값이 두 번 연속이면 받아들인다', () => {
    const s = replay(
      [
        hud('h1', '주니어급 7월 전반', [100, 100, 1130, 100, 100]),
        hud('h2', '주니어급 7월 후반', [100, 100, 120, 100, 100]),
        hud('h3', '주니어급 8월 전반', [100, 100, 121, 100, 100]),
      ],
      ctx,
    );
    expect(s.turns.map((t) => t.stats[2])).toEqual([1130, 1130, 121]);
  });

  it('한 칸만 고치면 그 칸만 굳고 나머지 칸·Pt는 이후 HUD를 받는다', () => {
    const s = replay(
      [
        hud('h1', '주니어급 7월 전반', [100, 100, 100, 100, 100], { skillPt: 100 }),
        E('m:fix', { kind: 'set-turn', turn: 13, stats: [150, null, null, null, null] }),
        hud('h1b', '주니어급 7월 전반', [102, 103, 104, 105, 106], { skillPt: 130 }),
      ],
      ctx,
    );
    expect(s.turns[0]!.stats).toEqual([150, 103, 104, 105, 106]);
    expect(s.turns[0]!.skillPt).toBe(130);
  });

  it('사용자 값은 상한 2000을 넘어도 남긴다', () => {
    const s = replay(
      [E('m:fix', { kind: 'set-turn', turn: 70, stats: [2100, null, null, null, null] })],
      ctx,
    );
    expect(s.turns[0]!.stats[0]).toBe(2100);
  });
});

describe('리뷰 7·8: 스킬 이름 사전', () => {
  const dict = buildSkillDictionary([
    { id: '110061', name: '슈팅 스타', cost: null },
    { id: '200061', name: '슈팅 스타', cost: 200 },
    { id: '201001', name: '트릭(앞)', cost: 110 },
    { id: '201002', name: '트릭(뒤)', cost: 110 },
    { id: '201003', name: '플랜 X', cost: 160 },
    { id: '201004', name: '액셀X', cost: 160 },
    { id: '200331', name: '코너 회복○', cost: 200 },
  ]);
  it('같은 이름이면 구입할 수 있는(비용 있는) 쪽', () => {
    expect(dict.match('슈팅 스타')?.skill.id).toBe('200061');
  });
  it('끝 기호 보정이 실제 이름을 깨뜨리지 않는다(원문 정확 일치 먼저), 보정이 필요한 OCR은 그대로 고친다', () => {
    expect(dict.match('트릭(앞)')?.skill.id).toBe('201001');
    expect(dict.match('트릭(뒤)')?.skill.id).toBe('201002');
    expect(dict.match('플랜 X')?.skill.id).toBe('201003');
    expect(dict.match('액셀X')?.skill.id).toBe('201004');
    expect(dict.match('코너 회복()')?.skill.id).toBe('200331');
    expect(gradeSymbolCandidates('코너 회복0')).toEqual(['코너 회복0', '코너 회복○']);
  });
});

describe('같은 이벤트를 다시 읽음(D127)', () => {
  const events = (owner: 'shared' | 'support') => {
    const base = index.byId('s30001-00000002')!;
    const make = (id: string, label: string, step: number | null = null) => ({
      ...base,
      owner: owner === 'shared' ? { kind: owner } : { kind: owner, id: `9${id}`, slot: 6 },
      event: {
        ...base.event,
        id,
        step,
        choices: [{ index: 0, label, kind: 'choice' as const, outcomes: [] }],
      },
    });
    return (...list: [string, string, (number | null)?][]) => {
      const all = list.map((x) => make(...x));
      return {
        all,
        owners: [],
        byId: (id: string) => all.find((x) => x.event.id === id),
      } as EventIndex;
    };
  };
  const title = index.byId('s30001-00000002')!.event.nameKo;
  const read = (key: string, at: number): TrainingEntry => ({
    ...E(key, { kind: 'event', title, choices: [] }),
    at,
  });
  const turn = (key: string, date: string) => hud(key, date, [100, 100, 100, 100, 100]);

  it('덱에 없는 카드의 이벤트는 다시 읽어도 다른 카드의 것으로 넘어가지 않는다', () => {
    for (const owner of ['shared', 'support'] as const) {
      const idx = events(owner)(['a', '스태미나 +10'], ['b', '스태미나 +11~12']);
      const s = replay([read('e1', 0), read('e2', 9e5), read('e3', 18e5)], { ...ctx, events: idx });
      expect(s.current).toMatchObject({ eventId: 'a' });
      expect(s.current!.sure).toBeUndefined();
      expect(Object.keys(s.seen)).toEqual(['a']);
    }
  });

  it('연속 이벤트: 같은 턴에 바로 다시 읽으면 그 단계, 다음 턴이면 다음 단계', () => {
    const idx = events('shared')(['a', '가', 1], ['b', '나', 2]);
    const cur = (...log: TrainingEntry[]) => replay(log, { ...ctx, events: idx }).current!.eventId;
    const first = [turn('h1', '주니어급 7월 전반'), read('e1', 0)];
    expect(cur(...first, read('e2', 5000))).toBe('a');
    expect(cur(...first, turn('h2', '주니어급 7월 후반'), read('e2', 9000))).toBe('b');
  });

  it('카드마다 결과가 다른지', () => {
    const two = events('shared')(['a', '가'], ['b', '나']);
    expect(variesByCard(two, two.all[0]!)).toBe(true);
    const steps = events('shared')(['a', '가', 1], ['b', '나', 2]);
    expect(variesByCard(steps, steps.all[0]!)).toBe(false);
  });
});

describe('데뷔 전 턴 나누기(D106, 실기기 APK 120)', () => {
  /** [남은 턴, 스탯, Pt, 체력]. 남은 턴 0·44·null은 못 읽었거나 잘못 읽은 값 */
  type Read = [left: number | null, stats: number[], pt: number, energy: number];
  const PRE = '주니어급 데뷔 이전';
  const run = (reads: Read[], after: TrainingEntry[] = []) =>
    replay(
      [
        ...reads.map(([turnsLeft, stats, skillPt, energy], i) =>
          hud(`c:hud:h${i}`, PRE, stats, {
            turnsLeft,
            skillPt,
            energy,
            agree: { stats: [1, 1, 1, 1, 1], skillPt: 1 },
          }),
        ),
        ...after,
      ],
      ctx,
    );
  const rows = (s: ReturnType<typeof run>) => s.turns.map((t) => [t.turn, t.turnsLeft, t.skillPt]);

  const TEN: Read = [10, [135, 141, 164, 83, 113], 190, 80];
  const NINE: Read = [9, [155, 141, 169, 83, 113], 201, 60];
  const SIX: Read = [6, [189, 141, 188, 83, 113], 230, 64];
  const FIVE: Read = [5, [208, 141, 191, 83, 113], 239, 43];
  const as = (r: Read, left: number | null): Read => [left, r[1], r[2], r[3]];

  it('남은 턴마다 한 줄', () => {
    expect(rows(run([TEN, NINE, SIX, FIVE]))).toEqual([
      [2, 10, 190],
      [3, 9, 201],
      [6, 6, 230],
      [7, 5, 239],
    ]);
  });

  it('남은 턴을 뒤로 잘못 읽어도 앞 턴의 줄을 덮지 않고, 헛 줄도 남지 않는다(D128)', () => {
    const TWO: Read = [2, [241, 141, 195, 83, 113], 274, 62];
    const want = [
      [6, 6, 230],
      [7, 5, 239],
      [10, 2, 274],
    ];
    // 2를 9로 읽었다가(또는 못 읽었다가) 바로 읽음
    expect(rows(run([SIX, FIVE, as(TWO, 9), TWO]))).toEqual(want);
    expect(rows(run([SIX, FIVE, as(TWO, null), TWO]))).toEqual(want);
    // 끝내 바로 읽지 못하면 다음 턴으로 짐작한다
    expect(rows(run([SIX, FIVE, as(TWO, 9)]))).toEqual([...want.slice(0, 2), [8, 4, 274]]);
  });

  it('남은 턴을 못 읽거나 0·44로 읽어도 값이 나아갔으면 다음 턴, 그대로면 같은 턴', () => {
    for (const bad of [null, 0, 44])
      expect(rows(run([TEN, as(NINE, bad)]))).toEqual([
        [2, 10, 190],
        [3, 9, 201],
      ]);
    expect(rows(run([TEN, as(TEN, null), as(TEN, 0), TEN]))).toEqual([[2, 10, 190]]);
  });

  it('다음 턴으로 짐작했다가 같은 턴으로 읽히면 헛 줄을 지운다', () => {
    const more: Read = [null, [135, 141, 164, 83, 118], 190, 80];
    const s = run([TEN, more, [10, more[1], 190, 80]]);
    expect(rows(s)).toEqual([[2, 10, 190]]);
    expect(s.turns[0]!.stats[4]).toBe(118);
  });

  it('6 → 9 → 6으로 읽어도 줄이 늘거나 턴이 되돌아가지 않는다', () => {
    const s = run([[7, SIX[1], 225, 60], SIX, as(SIX, 9), SIX, FIVE]);
    expect(rows(s).map((r) => r[0])).toEqual([5, 6, 7]);
  });

  it('앞서 읽은 턴(9를 6으로)이 틀렸으면 뒤의 읽기로 지운다', () => {
    const eight: Read = [8, [165, 141, 175, 83, 113], 210, 50];
    expect(rows(run([TEN, as(NINE, 6), eight])).map((r) => r[0])).toEqual([2, 4]);
  });

  it('처음부터 못 읽은 턴은 처음 안 턴에 맞춘다', () => {
    expect(rows(run([as(NINE, null)]))).toEqual([[0, null, 201]]);
    expect(rows(run([as(TEN, null), NINE]))).toEqual([
      [2, null, 190],
      [3, 9, 201],
    ]);
    expect(rows(run([as(NINE, null), NINE]))).toEqual([[3, 9, 201]]);
  });

  it('실전(남은 턴 없음)은 데뷔 턴, 그 뒤는 시기 글자로', () => {
    const one: Read = [1, [260, 147, 200, 83, 113], 285, 90];
    const race: Read = [null, [278, 147, 203, 83, 113], 291, 98];
    const s = run([one, race], [hud('c:hud:z', '주니어급 7월 전반', [291, 160, 216, 93, 123])]);
    expect(s.turns.map((t) => t.turn)).toEqual([11, 12, 13]);
  });

  it('스탯이 줄어든 채 되돌아가면(다른 육성을 이어 적음) 그 턴에 적는다', () => {
    const s = run([SIX, FIVE, [11, [116, 100, 142, 80, 100], 180, 100]]);
    expect(s.turns.map((t) => t.turn)).toEqual([1, 6, 7]);
  });
});

describe('크게 바뀐 값은 새로 읽어 확인한다(D108, 실기기 APK 120)', () => {
  const at = (
    i: number,
    stats: (number | null)[],
    skillPt: number,
    agree: number[] = [1, 1, 1, 1, 1],
    ptAgree = 1,
  ) =>
    hud(`c:hud:h${i}`, `주니어급 ${7 + Math.floor(i / 2)}월 ${i % 2 ? '후반' : '전반'}`, stats, {
      skillPt,
      agree: { stats: agree, skillPt: ptAgree },
    });
  const base = at(0, [200, 141, 191, 83, 113], 190, [2, 2, 2, 2, 2], 2);
  const last = (...e: TrainingEntry[]) => {
    const t = replay([base, ...e], ctx).turns.at(-1)!;
    return [...t.stats, t.skillPt];
  };

  it('앞의 글자를 다시 쓴 것뿐이면 몇 번이 와도 받아들이지 않는다(Pt 190 → 6, 파워 191 → 16)', () => {
    const bad = (i: number) => at(i, [200, 141, 16, 83, 113], 6);
    expect(last(bad(1), bad(2), bad(3), bad(4))).toEqual([200, 141, 191, 83, 113, 190]);
  });

  it('크게 뛴 값도 확인 전에는 받아들이지 않는다(근성 83 → 838, 스태미나 141 → 1411)', () => {
    const bad = (i: number) => at(i, [200, 1411, 191, 838, 113], 1901);
    expect(last(bad(1), bad(2), bad(3))).toEqual([200, 141, 191, 83, 113, 190]);
  });

  it('새로 읽어 두 번 같으면 받아들인다(스킬을 샀거나 앞의 값이 오독)', () => {
    expect(last(at(1, [200, 141, 191, 83, 113], 40, undefined, 2)).at(-1)).toBe(40);
    expect(last(at(1, [200, 141, 60, 83, 113], 190, [1, 1, 2, 1, 1]))[2]).toBe(60);
  });

  it('다음 턴에 다른 값으로 읽혔는데 그 근처면 받아들인다', () => {
    const s = last(at(1, [600, 141, 191, 83, 113], 60), at(2, [620, 141, 191, 83, 113], 75));
    expect([s[0], s.at(-1)]).toEqual([620, 75]);
    // 서로 멀면 아직 모른다
    expect(
      last(
        at(1, base.kind === 'hud' ? [...base.stats] : [], 6),
        at(2, [200, 141, 191, 83, 113], 20),
      ).at(-1),
    ).toBe(190);
  });

  it('스킬을 사서 정말로 줄어든 Pt는 다시 읽지 않아도 다음 턴에는 받아들인다', () => {
    const s = [200, 141, 191, 83, 113];
    const pt = (known: number, ...reads: [number, number][]) =>
      replay([at(0, s, known, undefined, 2), ...reads.map(([i, v]) => at(i, s, v))], ctx).turns.at(
        -1,
      )!.skillPt;
    expect(pt(472, [1, 100], [2, 130])).toBe(130);
    expect(pt(472, [1, 100], [2, 170])).toBe(170);
    expect(pt(472, [1, 40], [2, 75])).toBe(75);
    // 다음 턴에 Pt가 그대로여도(휴식), 같은 턴의 다음 HUD에서도(자릿수가 같으면)
    expect(pt(472, [1, 40], [2, 40])).toBe(40);
    expect(pt(472, [2, 100], [3, 100])).toBe(100);
  });

  it('처음 읽은 값이 틀려도 뒤의 맞는 값을 막지 않는다', () => {
    const first = (stats: number[], skillPt: number) => at(0, stats, skillPt);
    const good = (i: number) => at(i, [200, 141, 191, 83, 113], 190);
    const run = (...e: TrainingEntry[]) => {
      const t = replay(e, ctx).turns.at(-1)!;
      return [...t.stats, t.skillPt];
    };
    // 자릿수를 잃은 첫 값은 바로, 숫자가 덧붙은 첫 값은 다음 HUD에서
    expect(run(first([200, 141, 16, 83, 113], 6), good(1))).toEqual([200, 141, 191, 83, 113, 190]);
    expect(run(first([200, 1411, 191, 838, 113], 1901), good(1), good(2))).toEqual([
      200, 141, 191, 83, 113, 190,
    ]);
  });

  it('agree 0(확인을 기다리는 동안 낸 앞의 값)은 근거로 세지 않는다', () => {
    const stats = [200, 141, 191, 83, 113];
    const wait = (i: number, pt: number) => at(i, stats, pt, [0, 0, 0, 0, 0], 0);
    expect(last(at(1, stats, 60), wait(2, 60)).at(-1)).toBe(190);
    // 앞의 값이 와도 견주던 값은 잊지 않는다
    expect(last(at(1, stats, 60), wait(2, 190), at(3, stats, 75)).at(-1)).toBe(75);
  });

  it('agree가 없는 옛 기록은 전처럼 읽힌다', () => {
    const old = (i: number, stats: number[], skillPt: number) => {
      const { agree: _, ...e } = at(i, stats, skillPt) as TrainingEntry & { agree?: unknown };
      return e as TrainingEntry;
    };
    expect(
      last(old(1, [1320, 141, 191, 83, 113], 40), old(2, [1320, 141, 191, 83, 113], 40)),
    ).toEqual([1320, 141, 191, 83, 113, 40]);
  });
});

describe('추정 행동(D114, 실기기 APK 120)', () => {
  const t = (turn: number, stats: number[], energy: number | null, skillPt: number) =>
    ({ turn, stats, energy, skillPt }) as unknown as TurnSnapshot;
  const act = (a: TurnSnapshot, b: TurnSnapshot) => inferAction(a, b);
  it('훈련: 태블릿 실측 두 턴', () => {
    expect(
      act(t(2, [135, 141, 164, 83, 113], 77, 190), t(3, [155, 141, 169, 83, 113], 58, 201)),
    ).toEqual({ kind: 'train', stat: 'speed' });
    expect(
      act(t(6, [189, 141, 188, 83, 113], 62, 230), t(7, [208, 141, 191, 83, 113], 41, 239)),
    ).toEqual({ kind: 'train', stat: 'speed' });
  });
  it('쉬고 이벤트로 스탯이 조금 올라도 휴식', () => {
    expect(
      act(t(5, [200, 141, 191, 83, 113], 36, 200), t(6, [200, 141, 191, 93, 113], 100, 200)),
    ).toEqual({ kind: 'rest' });
  });
  it('뚜렷하지 않으면 모름: 레이스, 건너뛴 턴, 체력을 모름', () => {
    const before = t(20, [278, 147, 203, 83, 113], 91, 291);
    const unknown = { kind: 'unknown' };
    // 여러 스탯과 Pt가 함께 오름
    expect(act(before, t(21, [291, 160, 216, 93, 123], 99, 385))).toEqual(unknown);
    // 스탯 하나와 Pt만 크게 오름
    expect(act(before, t(21, [288, 147, 203, 83, 113], 80, 330))).toEqual(unknown);
    // 체력이 그대로인데 스피드가 오름
    expect(act(before, t(21, [298, 147, 208, 83, 113], 91, 300))).toEqual(unknown);
    expect(act(before, t(23, [298, 147, 208, 83, 113], 70, 300))).toEqual(unknown);
    expect(act(before, t(21, [298, 147, 208, 83, 113], null, 300))).toEqual(unknown);
  });
});

describe('의욕을 한 글자 잘못 읽음(D114)', () => {
  it('자모로 가장 가까운 단계. 두 단계와 똑같이 가까우면 모름', () => {
    expect(parseMood('최싱')).toBe('best');
    expect(parseMood('출 최싱')).toBe('best');
    expect(parseMood('최산')).toBe('best');
    expect(parseMood('최약')).toBe('worst');
    expect(parseMood('양효')).toBe('good');
    expect(parseMood('보동')).toBe('normal');
    expect(parseMood('최앙')).toBeNull();
    expect(parseMood('최')).toBeNull();
    expect(parseMood('목표')).toBeNull();
  });
});

describe('읽은 선택지(D114·D116)', () => {
  it('배경 그림을 읽은 잡글은 선택지로 치지 않는다', () => {
    expect(hasChoices(['다음은 술래 교대!', '핸디캡을 좀 주는 게 어때?'])).toBe(true);
    expect(hasChoices(['무리하지 마', '힘내, 탑 로드…!'])).toBe(true);
    // 태블릿 프레임에서 실제로 읽힌 잡글(시나리오 이벤트, 힌트 결과)
    expect(hasChoices(['7 、툴튜ㆍ 즈7'])).toBe(false);
    expect(hasChoices(['설 4. 했=ㅋ 셀', '、 개 > * -ㅜ 고 겠'])).toBe(false);
    expect(hasChoices(['ㅣ7,…+Ｌｌ11135 7', '탤 102 . 패'])).toBe(false);
    expect(hasChoices([])).toBe(false);
  });
  const extra = {
    event: {
      id: 'g0-dd4217ec',
      nameKo: '추가 자율 트레이닝',
      step: null,
      condition: null,
      choices: ['알겠어! 직성이 풀릴 때까지 달리자!', '진정해, 오버 트레이닝이 될 거야'].map(
        (label, i) => ({ index: i, label, kind: 'choice' as const, outcomes: [] }),
      ),
    },
    owner: { kind: 'common' as const },
    key: '',
  } as unknown as IndexedEvent;
  const own = extra.event.choices.map((c) => c.label);
  const labels = (choices: string[], sure = true, ev = extra) =>
    choiceLabels(ev, { choices, ...(sure ? { sure } : {}) });
  it('공통 이벤트는 화면에서 읽은 문구를 같은 순서로 보인다', () => {
    expect(labels(['좋아, 더 달려 보자!', '오늘은 푹 쉬자'])).toEqual([
      '좋아, 더 달려 보자!',
      '오늘은 푹 쉬자',
    ]);
    // 자료와 거의 같으면 잘못 읽은 글자를 보이지 않는다
    expect(labels(['알겠어! 직성이 풀릴 때까지 달리지!', '오늘은 푹 쉬자'])).toEqual([
      own[0],
      '오늘은 푹 쉬자',
    ]);
  });
  it('하나라도 못 읽었거나, 제목이 뚜렷하지 않거나, 공통이 아니면 자료의 문구', () => {
    expect(labels(['좋아, 더 달려 보자!'])).toEqual(own);
    expect(labels(['좋아, 더 달려 보자!', '7 2 ㅋ'])).toEqual(own);
    expect(labels(['좋아, 더 달려 보자!', '오늘은 푹 쉬자'], false)).toEqual(own);
    const card = { ...extra, owner: { kind: 'chara' as const, id: '107701' } };
    expect(labels(['좋아, 더 달려 보자!', '오늘은 푹 쉬자'], true, card)).toEqual(own);
  });
});

describe('시작 화면의 시나리오와 이미 획득한 스킬(D84)', () => {
  const scenarios = [
    { id: 'mujinto', nameKo: '무인도', aliases: [] },
    { id: 'ura', nameKo: '신설! URA 파이널즈!!', aliases: ['URA 파이널즈'] },
  ] as unknown as TrainingScenario[];
  const start = (scenario: string) => {
    const x = entryFromRecognition({
      type: 'training-start',
      at: 0,
      key: 's1',
      trainee: [],
      supports: [],
      parents: [],
      scenario,
    } as unknown as RecognitionEvent)!;
    return { ...x.body, key: x.key, at: 0, seq: 1 } as TrainingEntry;
  };
  it('읽은 이름을 시나리오로 맞춘다. 사용자가 고른 것이 먼저고, 못 맞추면 비운다', () => {
    const deck = (raw: string, ...more: TrainingEntry[]) =>
      replay([...more, start(raw)], { ...ctx, scenarios }).deck.scenario;
    expect(deck('무인도에 어서 오세요')).toBe('mujinto');
    expect(deck('무인도에 어셔 오세오')).toBe('mujinto');
    expect(deck('전혀 다른 글자')).toBeNull();
    const user = {
      kind: 'deck',
      key: 'd',
      at: 0,
      seq: 0,
      deck: { scenario: 'ura' },
    } as unknown as TrainingEntry;
    expect(deck('무인도에 어서 오세요', user)).toBe('ura');
  });
  it('획득 완료로 읽은 스킬은 획득 상태가 된다', () => {
    const x = entryFromRecognition({
      type: 'training-skill',
      at: 0,
      key: 'k1',
      name: '외장 탱크',
      hintLv: null,
      cost: null,
      acquired: true,
    } as unknown as RecognitionEvent)!;
    const s = replay([{ ...x.body, key: x.key, at: 0, seq: 1 } as TrainingEntry], ctx);
    expect(s.acquired['200762']).toEqual({ acquired: true, manual: false });
  });
});

describe('턴은 새 육성, 값은 앞 육성인 HUD(D126, APK 121 점검)', () => {
  const PRE = '주니어급 데뷔 이전';
  const h = (
    key: string,
    left: number,
    stats: number[],
    skillPt: number,
    agree = [2, 2, 2, 2, 2],
    pt = 2,
    date = PRE,
  ) => hud(key, date, stats, { turnsLeft: left, skillPt, agree: { stats: agree, skillPt: pt } });
  const FRESH = [135, 141, 164, 83, 113];
  // 태블릿 프레임에서 실제로 나온 값
  const old10 = h('a', 10, FRESH, 190);
  const old2 = h('b', 2, [241, 141, 195, 83, 113], 274);
  const mixed = h('c', 10, [241, 141, 195, 83, 113], 274, [0, 2, 0, 2, 2], 0);
  const sure = h('c', 10, FRESH, 190);
  const body = (e: TrainingEntry) => e as Extract<TrainingEntry, { kind: 'hud' }>;

  it('확인하기 전에는 unsure, 확인되면 새 육성', () => {
    const s = replay([old10, old2], ctx);
    expect(newRunEvidence(s, body(mixed))).toBe('unsure');
    expect(newRunEvidence(s, body(sure))).toBe('yes');
    // 데뷔 뒤(클래식)에서도
    const late = replay([
      hud('x', '클래식급 7월 전반', [600, 400, 500, 300, 350], { skillPt: 800 }),
    ]);
    const back = h('c', 11, [600, 400, 500, 300, 350], 800, [0, 0, 0, 0, 0], 0);
    expect(newRunEvidence(late, body(back))).toBe('unsure');
    expect(newRunEvidence(late, body(h('c', 11, FRESH, 120)))).toBe('yes');
  });

  it('확인하지 못한 칸이 하나뿐이고 나머지가 그대로면 기다리지 않는다', () => {
    const s = replay([old10, old2], ctx);
    const e = h('c', 10, [241, 141, 195, 83, 113], 274, [2, 2, 2, 2, 2], 0);
    expect(newRunEvidence(s, body(e))).toBe('no');
  });

  it('저장된 기록에 있어도 턴을 되돌리거나 앞의 줄을 지우지 않는다', () => {
    const before = replay([old10, old2], ctx).turns;
    expect(before.map((t) => t.turn)).toEqual([2, 10]);
    expect(replay([old10, old2, mixed], ctx).turns).toEqual(before);
    // 데뷔 뒤
    const july = hud('j', '주니어급 7월 전반', [291, 160, 216, 93, 123], { skillPt: 385 });
    const stray = h('c', 10, [291, 160, 216, 93, 113], 385, [0, 0, 0, 0, 1], 0);
    expect(replay([july, stray], ctx).turns.map((t) => t.turn)).toEqual([13]);
  });

  it('[되돌리기]로 새 육성을 이어 적어도 앞 육성의 마지막 줄은 남는다', () => {
    const rows = replay([old10, old2, h('d', 9, [120, 110, 120, 80, 90], 130)], ctx).turns;
    expect(rows.map((t) => t.turn)).toEqual([2, 3, 10]);
  });

  it('읽지 않은 칸을 비운다', () => {
    expect(withoutUnread(body(mixed))).toMatchObject({
      stats: [null, 141, null, 83, 113],
      skillPt: null,
    });
    // 이 기록에서 읽은 적이 있는 칸은 그대로. agree 0으로만 온 칸은 읽은 것이 아니다
    expect(withoutUnread(body(mixed), [old2])).toMatchObject({
      stats: body(mixed).stats,
      skillPt: 274,
    });
    expect(withoutUnread(body(mixed), [mixed])).toMatchObject({ skillPt: null });
    const legacy = body(hud('z', PRE, FRESH, { skillPt: 1 }));
    expect(withoutUnread(legacy)).toBe(legacy);
  });
});

describe('보던 이벤트가 그대로인지(D131, 실기기 APK 121)', () => {
  const at = (e: TrainingEntry, ms: number) => ({ ...e, at: ms }) as TrainingEntry;
  const ev = (key: string, title: string | null, choices: string[], ms: number) =>
    at(E(key, { kind: 'event', title, choices }), ms);
  const base = index.byId('s30001-00000001')!;
  const events: EventIndex = {
    all: [
      {
        ...base,
        event: {
          ...base.event,
          choices: ['다음은 술래 교대!', '핸디캡을 좀 주는 게 어때?'].map((label, i) => ({
            index: i,
            label,
            kind: 'choice' as const,
            outcomes: [],
          })),
        },
      },
    ],
    owners: [],
    byId: (id) => (id === base.event.id ? events.all[0] : undefined),
  };
  const july = () => hud('h', '주니어급 7월 전반', [100, 100, 100, 100, 100]);
  const READ = ['다음은 술래 교대!', '핸디캡을 좀 주는 게 어때?'];
  const first = () => [july(), ev('c:event:e1', base.event.nameKo, READ, 1000)];
  const run = (...log: TrainingEntry[]) =>
    replay(
      log.map((e, i) => ({ ...e, seq: i + 1 })),
      { ...ctx, events },
    );

  it('제목이 빈 사건이나 패널 글자를 제목으로 읽은 사건은 선택지가 맞으면 읽던 이벤트다', () => {
    const want = { key: 'c:event:e1', eventId: base.event.id };
    for (const [title, choices] of [
      [null, READ],
      [null, ['다음은 슬래 교대', '7 2 ㅋ']],
      [null, ['7 、툴튜ㆍ 즈7']],
      ['육성 도우미 인식 중', READ],
    ] as [string | null, string[]][]) {
      const s = run(...first(), ev('c:event:e2', title, choices, 3000));
      expect(s.current, String(title)).toMatchObject(want);
      expect(s.unresolved).toEqual([]);
    }
  });

  it('다음 이벤트는 막지 않는다', () => {
    const NEXT = ['앞으로도 잘 부탁해', '오늘은 여기까지 하자'];
    // 제목을 못 읽었어도 선택지가 다름, 자료에 없는 제목, 다음 턴, 한참 뒤
    for (const e of [
      ev('c:event:e2', null, NEXT, 3000),
      ev('c:event:e2', '처음 보는 이벤트', NEXT, 3000),
      ev('c:event:e2', '처음 보는 이벤트', [], 3000),
      ev('c:event:e2', null, READ, 999_000),
    ])
      expect(run(...first(), e).current!.key).toBe('c:event:e2');
    const august = hud('h2', '주니어급 7월 후반', [110, 100, 100, 100, 100]);
    expect(run(...first(), august, ev('c:event:e2', null, READ, 3000)).current!.key).toBe(
      'c:event:e2',
    );
  });

  it('그 사건의 결과 창에서 읽은 힌트도 읽던 이벤트의 것이다', () => {
    const hint = at(
      E('c:hint:e2:1', { kind: 'hint', text: '외장 탱크의 힌트 Lv이 올랐다!' }),
      3500,
    );
    const s = run(...first(), ev('c:event:e2', null, READ, 3000), hint);
    expect(s.reads[base.event.id]!.got).toEqual(['200762']);
  });
});

describe('다시 온 HUD가 확인된 값을 밀어내지 않는다(D134, 실기기 APK 121)', () => {
  const row = (
    key: string,
    turnsLeft: number,
    energy: number,
    stats: number[],
    skillPt: number,
    a: number,
  ) =>
    hud(key, '주니어급 데뷔 이전', stats, {
      turnsLeft,
      energy,
      skillPt,
      agree: { stats: [a, a, a, a, a], skillPt: a },
    });
  const T3 = [120, 141, 152, 107, 113];
  const log = () => [
    row('h0', 11, 100, [116, 141, 142, 83, 113], 180, 2),
    row('h1', 10, 81, [118, 141, 146, 94, 113], 188, 1),
    row('h1', 10, 81, [118, 141, 146, 94, 113], 188, 2),
    row('h2', 9, 61, T3, 197, 1),
    row('h2', 9, 61, T3, 197, 2),
    // 훈련 메뉴를 연 때
    row('h2', 9, 61, T3, 197, 0),
    row('h3', 8, 50, [135, 141, 155, 107, 113], 214, 2),
  ];
  const want = [
    [1, 116, 141, 142, 83, 113, 180],
    [2, 118, 141, 146, 94, 113, 188],
    [3, ...T3, 197],
    [4, 135, 141, 155, 107, 113, 214],
  ];
  const rows = (l: TrainingEntry[]) =>
    replay(
      l.map((e, i) => ({ ...e, seq: i + 1 })),
      ctx,
    ).turns.map((t) => [t.turn, ...t.stats, t.skillPt]);

  it('로그의 차례 그대로 네 줄이 모두 맞는다', () => {
    expect(rows(log())).toEqual(want);
  });
  it('확인된 HUD가 이미 밀려난 옛 기록도 맞게 읽는다', () => {
    const l = log();
    expect(rows([...l.slice(0, 3), ...l.slice(5)])).toEqual(want);
  });
  it('정말로 줄어든 Pt를 확인한 뒤에도 같다', () => {
    const buy = [
      row('h2', 9, 61, T3, 40, 1),
      row('h2', 9, 61, T3, 40, 2),
      row('h2', 9, 61, T3, 40, 0),
    ];
    expect(rows([...log().slice(0, 5), ...buy]).at(-1)).toEqual([3, ...T3, 40]);
  });
});

describe('추정 행동: 데뷔전과 확실한 휴식(D136, 실기기 APK 121)', () => {
  const t = (turn: number, stats: number[], energy: number | null, skillPt: number) =>
    ({ turn, stats, energy, skillPt }) as unknown as TurnSnapshot;
  it('데뷔전 턴은 레이스, 체력이 크게 오른 턴은 이벤트로 스탯이 올라도 휴식', () => {
    const debut = t(12, [278, 147, 203, 83, 113], 91, 291);
    expect(inferAction(debut, t(13, [291, 160, 216, 93, 123], null, 385))).toEqual({
      kind: 'race',
    });
    expect(inferAction(debut, t(14, [291, 160, 216, 93, 123], 99, 385))).toEqual({
      kind: 'unknown',
    });
    const s = [160, 141, 160, 90, 113];
    expect(inferAction(t(5, s, 30, 230), t(6, [160, 141, 160, 110, 113], 90, 235))).toEqual({
      kind: 'rest',
    });
    // 훈련 뒤 다른 스탯이 더 올랐으면 모른다
    expect(inferAction(t(5, s, 80, 230), t(6, [172, 141, 164, 90, 133], 60, 240))).toEqual({
      kind: 'unknown',
    });
  });
});

describe('추정 행동: 눌러 본 훈련과 같은 상승량(D169, 실기기 APK 125)', () => {
  const t = (turn: number, stats: number[], skillPt: number | null) =>
    ({ turn, stats, energy: null, skillPt }) as unknown as TurnSnapshot;
  const before = t(2, [165, 141, 164, 83, 127], 207);
  const after = t(3, [172, 141, 164, 83, 137], 216);
  const wit: MenuGains = { selected: 'wit', gains: [7, 0, 0, 0, 10], skillPt: 9 };
  const speed: MenuGains = { selected: 'speed', gains: [12, 0, 5, 0, 0], skillPt: 4 };
  const unknown = { kind: 'unknown' };
  it('똑같은 훈련이 하나뿐이면 체력을 몰라도 그 훈련', () => {
    expect(inferAction(before, after)).toEqual(unknown);
    expect(inferAction(before, after, [speed, wit])).toEqual({ kind: 'train', stat: 'wit' });
  });
  it('하나라도 다르거나, Pt를 모르거나, 다음 턴이 아니면 모른다', () => {
    expect(inferAction(before, t(3, [172, 141, 164, 88, 137], 216), [speed, wit])).toEqual(unknown);
    expect(inferAction(before, t(3, after.stats as number[], 219), [wit])).toEqual(unknown);
    expect(inferAction(before, t(3, after.stats as number[], null), [wit])).toEqual(unknown);
    expect(inferAction(before, { ...after, turn: 4 }, [wit])).toEqual(unknown);
    expect(
      inferAction(before, { ...before, turn: 3 }, [{ ...wit, gains: [0, 0, 0, 0, 0], skillPt: 0 }]),
    ).toEqual(unknown);
  });
  it('못 읽은 칸이 있는 훈련은 고르지 않고, 역시 맞을 수 있으면 다른 훈련도 정하지 않는다', () => {
    const part: MenuGains = { selected: 'guts', gains: [7, 0, 0, 0, null], skillPt: 9 };
    expect(inferAction(before, after, [part])).toEqual(unknown);
    expect(inferAction(before, after, [part, wit])).toEqual(unknown);
    // 못 읽은 칸은 올라야 할 칸인데 그대로다: 이 훈련은 아니다
    const other: MenuGains = { ...part, gains: [7, 0, 0, null, 10] };
    expect(inferAction(before, after, [other, wit])).toEqual({ kind: 'train', stat: 'wit' });
  });
});

describe('확인 필요: 거듭 읽은 이벤트는 한 줄(D180, 실기기 APK 128)', () => {
  const ev = (key: string, title: string, at = 0) =>
    ({ ...E(key, { kind: 'event', title, choices: [] }), at }) as TrainingEntry;
  const turn = (key: string, date: string) => hud(key, date, [300, 200, 250, 150, 220]);
  const rows = (...log: TrainingEntry[]) =>
    unresolvedRows(replay(log, ctx).unresolved).map((r) => [r.text, r.keys]);
  const A = '스틸 인 러브 등장!';
  const B = '무인도 프로젝트, 시동!';
  it('같은 턴에 이어서 나온 거의 같은 제목을 모으고, 가장 많이 읽은 글자를 보인다', () => {
    expect(
      rows(
        turn('t1', '클래식급 4월 전반'),
        ev('a1', '스틸 안 러브 등장!'),
        ev('a2', A),
        ev('a3', '스틸 인 레브 등장!'),
        ev('a4', A),
        ev('b1', B),
        ev('b2', B),
      ),
    ).toEqual([
      [A, ['a1', 'a2', 'a3', 'a4']],
      [B, ['b1', 'b2']],
    ]);
  });
  it('다른 턴이거나, 사이에 다른 이벤트가 있으면 나눈다', () => {
    expect(
      rows(
        turn('t1', '클래식급 4월 전반'),
        ev('a1', A),
        turn('t2', '클래식급 4월 후반'),
        ev('a2', A),
        ev('b1', B),
        ev('a3', A),
        ev('k', '모퉁이에선 조심할게요!'),
        ev('a4', A),
      ).map(([, keys]) => keys),
    ).toEqual([['a1'], ['a2'], ['b1'], ['a3'], ['a4']]);
  });
  it('턴을 모르면 가까운 시각의 것만 모은다', () => {
    expect(rows(ev('a1', A, 0), ev('a2', A, 60_000), ev('a3', A, 600_000))).toEqual([
      [A, ['a1', 'a2']],
      [A, ['a3']],
    ]);
  });
});

describe('선택지가 없는 모르는 이벤트는 확인 필요에 보이지 않는다(D194)', () => {
  const TWO = ['함께 달리자', '오늘은 쉬자'];
  const ev = (key: string, title: string, choices: string[] = []) =>
    E(key, { kind: 'event', title, choices });
  const run = (...log: TrainingEntry[]) => replay(log, ctx);
  const shown = (s: ReturnType<typeof run>) =>
    unresolvedRows(s.unresolved)
      .filter((r) => r.needsReview)
      .map((r) => r.text);
  const A = '스틸 인 러브 등장!';

  it('선택지를 읽은 이벤트와 힌트 줄만 남는다. 기록과 대조할 목록은 그대로다', () => {
    const s = run(
      ev('a', A),
      ev('b', '무인도 프로젝트, 시동!', TWO),
      // 배경 그림을 글자로 읽은 것
      ev('c', '레이스를 마치고', ['7 2 ㅋ', '||']),
      E('h', { kind: 'hint', text: '없는 스킬 이름의 힌트 Lv이 올랐다' }),
    );
    expect(shown(s)).toEqual(['무인도 프로젝트, 시동!', '없는 스킬 이름의 힌트 Lv이 올랐다']);
    expect(s.unresolved.map((u) => u.key)).toEqual(['a', 'b', 'c', 'h']);
  });

  it('선택지가 늦게 읽히면 그때 들어온다: 같은 기록의 갱신, 같은 묶음의 다른 기록', () => {
    expect(shown(run(ev('a', A)))).toEqual([]);
    expect(shown(run(ev('a', A), ev('a', A, TWO)))).toEqual([A]);
    const s = run(ev('a', A), ev('b', '스틸 안 러브 등장!', TWO), ev('c', A));
    expect(shown(s)).toEqual([A]);
    expect(unresolvedRows(s.unresolved)[0]!.keys).toEqual(['a', 'b', 'c']);
  });

  it('본 이벤트와 남은 이벤트의 계산은 달라지지 않는다', () => {
    const known = ev('k', '모퉁이에선 조심할게요!');
    const only = run(known);
    const more = run(ev('a', A), known, ev('b', '전혀 다른 이야기'));
    expect(Object.keys(more.seen)).toEqual(Object.keys(only.seen));
    expect(Object.keys(only.seen)).toHaveLength(1);
    expect(remainingEvents(more, ctx.events!)).toEqual(remainingEvents(only, ctx.events!));
  });
});

describe('끝의 ○를 다르게 읽은 힌트(D187, 실기기 APK 129)', () => {
  const dict = buildSkillDictionary([
    { id: '200161', name: '진창길◎', cost: 110 },
    { id: '200162', name: '진창길○', cost: 90 },
    { id: '200163', name: '진창길×', cost: 50 },
    { id: '200411', name: '악동', cost: 120 },
    { id: '900001', name: 'KEEP IT REAL.', cost: 200 },
    { id: '900002', name: '방패막이', cost: 100 },
    { id: '900003', name: '나카야마 레이스장○', cost: 90 },
  ]);
  const hint = (key: string, text: string, at = 0) =>
    ({ ...E(key, { kind: 'hint', text }), at }) as TrainingEntry;
  const run = (...texts: string[]) =>
    replay(
      texts.map((t, i) => hint(`h${i}`, t, i * 1000)),
      { ...ctx, skills: dict },
    );

  it('같은 결과 창을 두 번 읽은 원문이 한 번의 힌트가 된다', () => {
    const s = run('진창길ㅇ의 힌트 Lv이 3 올랐다', '진창길ㅇ의 힌트 Lu이 3 올랐다.');
    expect(s.unresolved).toEqual([]);
    expect(s.hints).toMatchObject({ '200162': { hintLv: 3, uncertain: false } });
  });

  it.each(['ㅇ', 'O', 'o', '0', '〇', '°', '()'])('끝의 %s는 ○다', (mark) => {
    expect(matchHintSkill(dict, `진창길${mark}`)).toMatchObject({
      skill: { id: '200162' },
      ambiguous: false,
    });
  });

  it('◎와 ×로 읽은 것은 그대로다', () => {
    expect(matchHintSkill(dict, '진창길◎')?.skill.id).toBe('200161');
    expect(matchHintSkill(dict, '진창길@')?.skill.id).toBe('200161');
    expect(matchHintSkill(dict, '진창길×')?.skill.id).toBe('200163');
  });

  it('○가 빠졌거나 다른 글자면 힌트 문구에서만 ○로 보고 확인 필요로 둔다', () => {
    for (const raw of ['진창길', '진창길이'])
      expect(matchHintSkill(dict, raw)).toMatchObject({ skill: { id: '200162' }, ambiguous: true });
    expect(run('진창길의 힌트 Lv이 1 올랐다').hints['200162']).toMatchObject({ uncertain: true });
    expect(matchHintSkill(dict, '없는 스킬')).toBeNull();
    expect(matchHintSkill(dict, '방패막이')).toMatchObject({
      skill: { id: '900002' },
      ambiguous: false,
    });
  });

  it('앞의 낫표를 글자로 읽어 비슷하게만 맞아도, 떼고 똑같이 맞으면 확실하다(D440)', () => {
    expect(run('r방패막이의 힌트 Lv이 2 올랐다').hints['900002']).toMatchObject({
      hintLv: 2,
      uncertain: false,
    });
    // 떼어도 똑같지 않으면 비슷하게 맞은 답 그대로다. ○로 보는 짐작(확인 필요)으로 넘어가지 않는다
    for (const raw of ['나카야마 레이스장이', 'r나카야마 레이스장○ㅋ']) {
      const found = dict.match(raw);
      expect(found).toMatchObject({ skill: { id: '900003' }, ambiguous: false });
      expect(found!.score).toBeLessThan(1);
      expect(matchHintSkill(dict, raw)).toEqual(found);
    }
  });

  it('끝에 붙은 문장 부호는 떼고 찾는다. 부호가 이름의 일부면 그대로 맞는다', () => {
    expect(run('악동,의 힌트 Lv이 4 올랐다').hints['200411']).toMatchObject({
      hintLv: 4,
      uncertain: false,
    });
    expect(dict.match('KEEP IT REAL.')).toMatchObject({ score: 1, skill: { id: '900001' } });
  });
});

describe("이름 없는 '확인 필요' 줄(D335, 실기기 APK 143)", () => {
  const dict = buildSkillDictionary([
    { id: '200011', name: '시계(우) 방향◎', cost: 110 },
    { id: '200012', name: '시계(우) 방향○', cost: 90 },
    { id: '200013', name: '시계(우) 방향×', cost: 50 },
    { id: '203432', name: '약동', cost: 170 },
    { id: '203872', name: '약동하는 발걸음', cost: 120 },
    { id: '200722', name: '비 온 뒤○', cost: 90 },
  ]);
  const run = (body: TrainingEntry | Parameters<typeof E>[1]) =>
    replay([E('hint:n1', body as Parameters<typeof E>[1])], { ...ctx, skills: dict });

  it('문장 부호와 글자로 읽힌 낫표를 떼고 맞춘다. ○와 ◎가 갈리지 않으면 확인 필요로 둔다', () => {
    const wind = run({ kind: 'hint', text: '시계(우) 방향으,의 힌트 Lv이 5 올랐다' });
    expect(wind.unresolved).toEqual([]);
    expect(wind.hints['200012']).toMatchObject({ hintLv: 5, uncertain: true });
    const beat = run({ kind: 'hint', text: 'r약동,의 힌트 Lv이 4 올랐다.' });
    expect(beat.unresolved).toEqual([]);
    expect(beat.hints['203432']).toMatchObject({ hintLv: 4, uncertain: false });
  });

  it('스킬과 전혀 닮지 않은 글자는 줄을 만들지 않는다. 힌트 문장이면 이름을 몰라도 남긴다', () => {
    const seen = (name: string) =>
      run({ kind: 'skill-seen', name, hintLv: 2, cost: null, acquired: false }).unresolved;
    expect(seen('~22ㅋ 쓰비니ㅋ')).toEqual([]);
    expect(seen('시계(우) 방향이')).toHaveLength(1);
    expect(run({ kind: 'hint', text: '~22ㅋ 쓰비니ㅋ' }).unresolved).toEqual([]);
    expect(run({ kind: 'hint', text: 'ㅋ쓰비니의 힌트 Lv이 2 올랐다' }).unresolved).toHaveLength(1);
  });
});

describe("맞게 읽은 힌트의 '확인 필요'(D198, 실기기 APK 130)", () => {
  const dict = buildSkillDictionary([
    { id: '200052', name: '한신 경기장○', cost: 90 },
    { id: '200051', name: '한신 경기장◎', cost: 110 },
    { id: '202932', name: '그림자 밟기', cost: 160 },
    { id: '200762', name: '외장 탱크', cost: 180 },
  ]);
  const hint = (n: number, text: string, at: number) =>
    ({ ...E(`hint:e13:${n}`, { kind: 'hint', text }), at }) as TrainingEntry;
  const run = (log: TrainingEntry[]) => replay(log, { ...ctx, skills: dict }).hints;
  const LV = '의 힌트 Lv이 1 올랐다';

  it('처음에 ○를 놓쳤어도 다시 또렷이 읽으면 풀린다. 순서가 바뀌어도 같고 한 번으로 센다', () => {
    const reads = [`한신 경기장이${LV}`, `한신 경기장○${LV}.`, `한신 경기장${LV}`];
    for (const order of [
      [0, 1, 2],
      [1, 0, 2],
      [2, 0, 1],
    ])
      expect(run(order.map((k, i) => hint(i + 1, reads[k]!, i * 1000)))).toEqual({
        '200052': expect.objectContaining({ hintLv: 1, uncertain: false }),
      });
    // ○를 놓친 읽기만 있으면 아직 모른다
    expect(run([hint(1, reads[0]!, 0), hint(2, reads[2]!, 1000)])['200052']!.uncertain).toBe(true);
  });

  it('이름이 조금씩 다르게 두 번 읽혀도 같은 스킬에 가장 가까우면 맞다', () => {
    const one = hint(1, `그림자 밞기${LV}`, 0);
    expect(run([one])['202932']).toMatchObject({ hintLv: 1, uncertain: true });
    expect(run([one, hint(2, `그림지 밟기${LV}`, 1000)])['202932']).toMatchObject({
      hintLv: 1,
      uncertain: false,
    });
    // 똑같이 틀린 글자를 다시 읽은 것은 새 근거가 아니다
    expect(run([one, hint(2, `그림자 밞기${LV}.`, 1000)])['202932']!.uncertain).toBe(true);
    // 첫 읽기에서 ○를 놓쳤어도, 뒤의 두 읽기가 서로 다르게 가까우면 맞다
    const lost = [`한신 경기장이${LV}`, `한산 경기잔○${LV}`, `한진 겅기장○${LV}`];
    const reads = lost.map((t, i) => hint(i + 1, t, i * 1000));
    expect(run(reads.slice(0, 2))['200052']!.uncertain).toBe(true);
    expect(run(reads)['200052']).toMatchObject({ hintLv: 1, uncertain: false });
  });

  it('한 결과 창의 두 힌트를 번갈아 다시 읽어도 한 번씩만 센다', () => {
    const [a, b] = [`한신 경기장이${LV}`, `외장 탱크${LV}`];
    const log = [a, b, `한신 경기장○${LV}`, `${b}.`].map((t, i) => hint(i + 1, t, i * 500));
    expect(run(log)).toMatchObject({
      '200052': { hintLv: 1, uncertain: false },
      '200762': { hintLv: 1, uncertain: false },
    });
  });

  it('다른 턴의 또렷한 힌트로는 앞의 흐린 힌트가 풀리지 않는다', () => {
    const at = (key: string, date: string) => hud(key, date, [300, 200, 250, 150, 220]);
    const s = run([
      at('t1', '클래식급 4월 전반'),
      hint(1, `한신 경기장이${LV}`, 0),
      at('t2', '클래식급 4월 후반'),
      hint(2, `한신 경기장○${LV}`, 1000),
    ]);
    expect(s['200052']).toMatchObject({ hintLv: 2, uncertain: true });
  });

  it('서로 다른 이벤트가 준 같은 힌트는 가까이 있어도 따로 센다', () => {
    const got = (key: string) => E(key, { kind: 'hint', text: `외장 탱크${LV}` });
    const log = [
      E('event:e1', { kind: 'event', title: '모퉁이에선 조심할게요!', choices: [] }),
      got('hint:e1:1'),
      E('event:e2', { kind: 'event', title: '비 오는 날의 약속', choices: [] }),
      got('hint:e2:1'),
    ].map((e, i) => ({ ...e, at: i * 1000 }) as TrainingEntry);
    expect(replay(log, ctx).hints['200762']!.hintLv).toBe(2);
  });

  it('힌트가 나온 이벤트가 주는 스킬이면 흐리게 읽어도 맞다. 사용자가 확인하면 풀린다', () => {
    const event = E('event:e1', { kind: 'event', title: '모퉁이에선 조심할게요!', choices: [] });
    const blur = E('hint:e1:1', { kind: 'hint', text: '외장 탱쿠의 힌트 Lv이 1 올랐다' });
    expect(replay([blur], ctx).hints['200762']!.uncertain).toBe(true);
    expect(replay([event, blur], ctx).hints['200762']!.uncertain).toBe(false);
    // 앞서 읽은 이벤트가 주는 스킬이어도, 그 이벤트에서 나온 힌트가 아니면 근거가 아니다
    const other = E('hint:n1', { kind: 'hint', text: '외장 탱쿠의 힌트 Lv이 1 올랐다' });
    expect(replay([event, other], ctx).hints['200762']!.uncertain).toBe(true);
    const ok = E('m', { kind: 'set-hint', skillId: '200762', hintLv: 1 });
    expect(replay([blur, ok], ctx).hints['200762']).toMatchObject({ hintLv: 1, uncertain: false });
  });
});

describe('고르기만 한 스킬의 획득 풀기(D196, 실기기 APK 130)', () => {
  const LIST = [
    { id: '1', name: '외장 탱크', cost: 120 },
    { id: '2', name: '코너 회복◎', cost: 110 },
    { id: '3', name: '코너 회복○', cost: 90 },
  ];
  const tiers = {
    byId: (id: string) => LIST.find((s) => s.id === id),
    family: (id: string) => (id === '1' ? ['1'] : ['2', '3']),
    lower: (id: string) => (id === '2' ? ['3'] : []),
  };
  const dict = buildSkillDictionary(LIST);
  const line = (
    key: string,
    at: number,
    cost: number | null,
    hintLv: number | null = 3,
    name = '외장 탱크',
  ) =>
    ({
      ...E(key, {
        kind: 'skill-seen',
        name,
        cost,
        hintLv: cost === null && hintLv === 3 ? null : hintLv,
        ...(cost === null && hintLv === 3 ? { acquired: true } : {}),
      }),
      at: at * 100,
    }) as TrainingEntry;
  const acquired = (log: TrainingEntry[], over: Partial<TrainingContext> = {}) =>
    Object.keys(replay(log, { ...ctx, skills: dict, tiers, ...over }).acquired);
  const picked = line('k1', 100, null);

  it('뒤에 살 수 있는 줄로 읽으면 풀리고, 다시 배우면 적힌다', () => {
    expect(acquired([picked])).toEqual(['1']);
    // 120 × 70% = 84
    const back = line('k2', 200, 84);
    expect(acquired([picked, back])).toEqual([]);
    expect(acquired([picked, back, line('k3', 300, null)])).toEqual(['1']);
    // 상태 할인(10%)이 붙은 비용
    expect(acquired([picked, line('k2', 200, 72)])).toEqual([]);
  });

  it('비용이나 Lv을 못 읽었거나, 서로 맞지 않거나, 이름이 흐리면 풀지 않는다', () => {
    for (const odd of [
      line('k2', 200, null, 2),
      line('k2', 200, 84, null),
      line('k2', 200, 34),
      line('k2', 200, 84, 1),
      line('k2', 200, 84, 3, '외장 탱쿠'),
    ])
      expect(acquired([picked, odd])).toEqual(['1']);
    // 비용을 견줄 자료가 없을 때
    expect(acquired([picked, line('k2', 200, 84)], { tiers: null })).toEqual(['1']);
  });

  it('○를 배운 자리의 ◎를 ○로 잘못 읽어도, 비용으로 가릴 수 없으면 풀지 않는다', () => {
    const list = [
      { id: 'hi', name: '마일 직선◎', cost: 110 },
      { id: 'lo', name: '마일 직선○', cost: 100 },
    ];
    const over = {
      skills: buildSkillDictionary(list),
      tiers: {
        byId: (id: string) => list.find((s) => s.id === id),
        family: () => ['hi', 'lo'],
        lower: (id: string) => (id === 'hi' ? ['lo'] : []),
      },
    };
    const lo = (key: string, at: number, cost: number | null) =>
      line(key, at, cost, 3, '마일 직선○');
    // Lv 3의 66 Pt는 ○에 상태 할인 4%일 수도, ◎에 10%일 수도 있다. 70 Pt는 ○뿐이다
    expect(acquired([lo('k1', 100, null), lo('k2', 200, 66)], over)).toEqual(['lo']);
    expect(acquired([lo('k1', 100, null), lo('k2', 200, 70)], over)).toEqual([]);
  });

  it('사용자가 적은 획득은 그대로다', () => {
    const tick = E('m', { kind: 'set-acquired', skillId: '1', acquired: true });
    expect(acquired([picked, tick, line('k2', 200, 84)])).toEqual(['1']);
    expect(acquired([picked, line('k2', 200, 84), tick])).toEqual(['1']);
  });

  it('기록 순서가 아니라 읽은 때로 뒤의 것을 가린다', () => {
    // k1은 먼저 만들어졌지만 '획득 완료'로 바뀐 것은 k2를 읽은 뒤다(같은 key는 처음 자리에서 갱신)
    const log = [line('k1', 100, 84), line('k2', 200, 84), line('k1', 300, null)];
    expect(acquired(log)).toEqual(['1']);
  });

  it("'스킬 획득 완료' 창으로 적은 획득은 Lv을 지우지 않고, 늦게 온 그 전 화면의 줄로 풀리지 않는다", () => {
    const list = line('k1', 100, 84);
    const done = line('learned:1', 200, null);
    // 0.5초 뒤에 적힌 살 수 있는 줄은 확정 전의 화면이다
    const log = [list, done, line('k2', 205, 84)];
    expect(acquired(log)).toEqual(['1']);
    expect(replay(log, { ...ctx, skills: dict, tiers }).hints['1']!.hintLv).toBe(3);
    // 고르기만 한 줄(비용 없음)로도 풀리지 않는다
    expect(acquired([list, done, line('k2', 900, null, 2)])).toEqual(['1']);
    // 늦게 온 줄이 먼저 적힌 자리(같은 key)에 있어도 같다
    expect(acquired([line('k1', 205, 84), done])).toEqual(['1']);
  });

  it('상위 단계는 아래 단계를 더한 비용으로도, 아래 단계를 배운 뒤의 자기 비용으로도 푼다', () => {
    const hi = (key: string, at: number, cost: number | null) =>
      line(key, at, cost, cost === null ? 3 : 0, '코너 회복◎');
    // 200 = 110 + 90, 173 = 110 + 90의 70%(아래 단계의 힌트를 아직 못 읽었어도), 110 = 아래 단계는 배움
    for (const cost of [200, 173, 110])
      expect(acquired([hi('a', 100, null), hi('b', 200, cost)])).toEqual([]);
  });
});

describe('같은 화면에서 뒤에 잘못 읽은 제목(D210, 실기기 APK 132)', () => {
  const event = (n: number, title: string | null, choices: string[] = []) =>
    ({ ...E('event:e1', { kind: 'event', title, choices }), at: n * 1000 }) as TrainingEntry;
  const RIGHT = '모퉁이에선 조심할게';

  it('새 제목으로 아무것도 못 찾으면 앞서 찾은 이벤트를 유지한다. 저장하고 다시 불러와도 같다', () => {
    const log = compactLog([event(1, RIGHT), event(2, '버블의 글자를 읽음'), event(3, null)]);
    expect(log).toHaveLength(1);
    const s = replay(JSON.parse(JSON.stringify(log)) as TrainingEntry[], ctx);
    expect(s.current).toMatchObject({ eventId: 's30001-00000001', title: RIGHT });
    expect(s.unresolved).toEqual([]);
  });

  it('새 제목이 다른 이벤트를 찾으면 새 제목을 따른다', () => {
    const s = replay([event(1, RIGHT), event(2, '비 오는 날의 약속')], ctx);
    expect(s.current!.title).toBe('비 오는 날의 약속');
  });

  it('읽은 선택지가 앞의 이벤트와 다르면 유지하지 않는다', () => {
    const other = ['내일은 바다에 가자', '도서관에서 공부하자'];
    const s = replay([event(1, RIGHT), event(2, '처음 보는 이야기', other)], ctx);
    expect(s.current!.eventId).toBeNull();
    expect(s.unresolved).toMatchObject([{ text: '처음 보는 이야기', choices: true }]);
  });

  it('결과 창의 이름판을 선택지로 읽어도 앞의 이벤트를 유지한다(D209와 함께)', () => {
    const s = replay([event(1, RIGHT), event(2, '성장의 힌트', ['외장 탱크', '좋은 출발'])], ctx);
    expect(s.current!.eventId).toBe('s30001-00000001');
  });

  it('공통 이벤트는 육성마마다 문구가 달라 선택지로 가리지 않는다(D116)', () => {
    const [item] = SUPPORT_A.items;
    const common = { ...SUPPORT_A, items: [{ ...item!, id: 'c1' }] };
    const events = buildEventIndex({
      supports: [],
      common: common as unknown as TrainingEventsCommonFile,
    });
    const own = ['내일은 바다에 가자', '도서관에서 공부하자'];
    const s = replay([event(1, RIGHT), event(2, '처음 보는 이야기', own)], { ...ctx, events });
    expect(s.current!.eventId).toBe('c1');
    // 이름판 글자를 선택지 문구로 보이지 않는다
    const plates = event(2, '성장의 힌트', ['외장 탱크', '좋은 출발']);
    expect(replay([event(1, RIGHT), plates], { ...ctx, events }).current!.choices).toEqual([]);
  });

  it('내 기록으로 맞춘 이벤트도 앞선 제목으로 유지한다', () => {
    const mine = {
      match: (t: string) =>
        t === '나만 아는 이벤트' ? { event: { id: 'my:1', choices: [] }, score: 1 } : null,
      byId: () => undefined,
    };
    const over = { ...ctx, myEvents: mine as unknown as TrainingContext['myEvents'] };
    const s = replay([event(1, '나만 아는 이벤트'), event(2, '버블의 글자를 읽음')], over);
    expect(s.current).toMatchObject({ myEventId: 'my:1', title: '나만 아는 이벤트' });
  });

  it('마지막에 제목을 못 읽었어도 앞서 읽은 제목으로 주인을 찾을 수 있게 알린다', () => {
    const s = replay([event(1, '덱 밖 카드의 이벤트'), event(2, null)], ctx);
    expect(s.unresolved).toMatchObject([{ text: '덱 밖 카드의 이벤트' }]);
  });

  it('앞선 제목은 네 개까지만 남긴다', () => {
    const log = Array.from({ length: 9 }, (_, i) => event(i, `잘못 읽은 제목 ${i}`));
    expect(compactLog(log)[0]).toMatchObject({
      title: '잘못 읽은 제목 8',
      earlier: [7, 6, 5, 4].map((i) => `잘못 읽은 제목 ${i}`),
    });
  });
});

describe('이벤트가 아닌 곳에서 나온 힌트(D206 인자 계승, 훈련)', () => {
  const event = E('c1:event:e1', { kind: 'event', title: '함께 달리는 아침', choices: [] });
  const text = '외장 탱크의 힌트 Lv이 3 올랐다';

  it('앞서 읽은 이벤트의 출처나 결과로 묶이지 않는다', () => {
    const s = replay([event, E('c1:hint:n4:1', { kind: 'hint', text })], ctx);
    expect(s.hints['200762']).toMatchObject({ hintLv: 3, sources: [] });
    expect(s.current!.results).toEqual([]);
    const inherit = replay([event, E('c1:hint:inherit1:3', { kind: 'hint', text })], ctx);
    expect(inherit.hints['200762']).toMatchObject({ hintLv: 3, sources: [] });
    expect(inherit.current!.results).toEqual([]);
    const mine = replay([event, E('c1:hint:e1:1', { kind: 'hint', text })], ctx);
    expect(mine.hints['200762']!.sources).toEqual([mine.current!.eventId]);
    expect(mine.current!.results).toEqual([text]);
  });

  it('계승의 창이 흐르며 같은 줄이 다시 보여도 한 번만 센다(truth-132)', () => {
    const say = (name: string, n: number) => `「${name}」의 힌트 Lv이 ${n} 올랐다`;
    const rows = [
      say('외장 탱크', 2),
      say('좋은 출발', 1),
      say('외장 탱크', 2),
      say('좋은 출발', 1),
    ];
    const log = rows.map((t, i) => E(`c1:hint:inherit1:${i + 1}`, { kind: 'hint', text: t }));
    expect(replay(log, ctx).hints).toMatchObject({
      '200762': { hintLv: 2 },
      '200012': { hintLv: 1 },
    });
  });

  it('그 뒤 스킬 화면을 읽어도 더해지지 않는다', () => {
    const hint = E('c1:hint:n4:1', { kind: 'hint', text });
    const line = E('c1:skill:k1', { kind: 'skill-seen', name: '외장 탱크', hintLv: 3, cost: 126 });
    const s = replay([event, hint, line], ctx);
    expect(s.hints['200762']!.hintLv).toBe(3);
  });
});

describe('이벤트가 떴을 때의 체력과 의욕(TRN-15)', () => {
  const event = (key: string, more: object, title = '모퉁이에선 조심할게요!') =>
    E(key, { kind: 'event', title, choices: [], ...more } as TrainingEntryBody);

  it('인식 사건의 칸을 넘기고, 없으면 만들지 않는다', () => {
    const base = {
      type: 'training-event' as const,
      at: 0,
      key: 'e1',
      title: '제목',
      titleRaw: [] as string[],
      choices: [] as string[],
      votes: { title: 1, total: 1 },
    };
    expect(entryFromRecognition(base)!.body).toEqual({ kind: 'event', title: '제목', choices: [] });
    expect(
      entryFromRecognition({ ...base, energy: null, moodText: null })!.body,
    ).not.toHaveProperty('energy');
    const read = entryFromRecognition({ ...base, energy: 0, moodText: '보통' });
    expect(read!.body).toMatchObject({ energy: 0, moodText: '보통' });
  });

  it('제목 뒤에 읽혀도 붙고, 그 이벤트 동안은 처음 읽은 값이다. 다른 이벤트로 이어지지 않는다', () => {
    const hud0 = hud('h', '클래식급 4월 후반', [300, 200, 250, 150, 220]);
    const read = { energy: 30, moodText: '부조' };
    const log = [
      hud0,
      event('event:e1', {}),
      event('event:e1', read),
      event('event:e1', { energy: 60 }),
    ];
    expect(replay(log, ctx).current).toMatchObject({ energy: 30, mood: 'bad' });
    // 패널을 덮었다 걷어 새 기록으로 온 같은 이벤트
    expect(replay([...log, event('event:e2', { energy: 60 })], ctx).current).toMatchObject({
      energy: 30,
    });
    const next = replay([...log, event('event:e3', {}, '비 오는 날의 약속')], ctx).current!;
    expect([next.energy, next.mood]).toEqual([undefined, undefined]);
  });

  it('의욕을 잘못 읽은 글자는 뒤에 맞게 읽은 것을 막지 않는다(D442)', () => {
    const mood = (...texts: (string | null)[]) => {
      const reads = texts.map((moodText, i) => event('event:e1', { energy: 30 + i, moodText }));
      const h = hud('h', '클래식급 4월 후반', [300, 200, 250, 150, 220]);
      const { energy, mood } = replay([h, ...reads], ctx).current!;
      return [energy, mood];
    };
    expect(mood('|~ㅋ', '부조')).toEqual([30, 'bad']);
    expect(mood('부조', '호조')).toEqual([30, 'bad']);
    expect(mood('부조', '|~ㅋ', null)).toEqual([30, 'bad']);
  });
});

describe('같은 화면을 다시 읽을 때 체력과 의욕(D367, 실기기 APK 148)', () => {
  const S5 = [146, 214, 174, 126, 137];
  const row = (energy: number | null, moodText: string | null, x: object = {}) =>
    hud('h4', '주니어급 데뷔 이전', S5, { turnsLeft: 7, skillPt: 278, energy, moodText, ...x });
  const last = (...log: TrainingEntry[]) => {
    const t = replay(compactLog(log.map((e, k) => ({ ...e, seq: k + 1 }))), ctx).turns.at(-1)!;
    return [t.turn, t.energy, t.mood];
  };
  it('지능을 골라 체력을 못 읽거나 의욕을 잘못 읽어도 그 턴에 읽은 값이 남는다', () => {
    expect(last(row(43, '보통'), row(null, '보통'))).toEqual([5, 43, 'normal']);
    expect(last(row(43, '보통'), row(null, '|~ㅋ'), row(null, null))).toEqual([5, 43, 'normal']);
    // 새로 읽은 값이 있으면 그것이다
    expect(last(row(43, '보통'), row(null, '보통'), row(42, '양호'))).toEqual([5, 42, 'good']);
  });
  it('아직 확인하지 않은 칸(앞 턴의 값)이 바뀐 것과, 남은 턴이 잠깐 안 읽힌 것은 다른 턴이 아니다', () => {
    const agree = (n: number, first = n) => ({ agree: { stats: [first, n, n, n, n], skillPt: n } });
    const stale = { stats: [140, ...S5.slice(1)], ...agree(2, 0) };
    expect(last(row(43, '보통', stale), row(null, '보통', agree(2)))).toEqual([5, 43, 'normal']);
    const day = (turnsLeft: number | null, energy: number | null) =>
      hud('h9', '클래식급 4월 전반', S5, { turnsLeft, energy, moodText: '보통', skillPt: 278 });
    expect(last(day(7, 43), day(null, null), day(7, null))).toEqual([31, 43, 'normal']);
  });
  it('스탯이나 Pt가 달라졌으면 다음 턴일 수 있어 잇지 않는다(D350)', () => {
    expect(last(row(43, '보통'), row(null, null, { skillPt: 290 }))).toEqual([5, null, null]);
  });
  it('다른 턴의 값은 잇지 않는다', () => {
    const next = hud('h5', '주니어급 데뷔 이전', [152, 214, 174, 126, 147], {
      turnsLeft: 6,
      energy: null,
      moodText: null,
    });
    expect(last(row(43, '보통'), next)).toEqual([6, null, null]);
  });
});

describe('이 턴에 읽지 못해 이어 온 값(D350)', () => {
  const hud = (key: string, dateText: string, stats: number[], agree: number[], pt = 2) =>
    E(key, {
      kind: 'hud',
      dateText,
      turnsLeft: null,
      stats,
      skillPt: 100,
      moodText: null,
      energy: null,
      agree: { stats: agree, skillPt: pt },
    });
  const A = '클래식급 4월 전반';
  const B = '클래식급 4월 후반';
  const all = (n: number) => [n, n, n, n, n];
  const S = [600, 500, 550, 300, 400];
  const of = (...log: TrainingEntry[]) => replay(log, {});

  it('덮인 칸만 표시하고, 지금 값으로 셈할 때는 비운다', () => {
    const s = of(
      hud('h1', A, S, all(2)),
      hud('h2', B, [620, 500, 550, 300, 400], [2, 0, 0, 0, 0], 0),
    );
    expect(latestTurn(s)).toMatchObject({
      stats: [620, 500, 550, 300, 400],
      carried: { stats: [false, true, true, true, true], skillPt: true },
    });
    expect(latestRead(s)).toMatchObject({ stats: [620, null, null, null, null], skillPt: null });
  });

  it('이 턴에 한 번 읽었으면 그 뒤에 덮여도 이 턴의 값이다. 다음 턴까지 덮이면 다시 이어 온 값이다', () => {
    const read = [hud('h1', A, S, all(2)), hud('h2', A, S, all(0), 0)];
    expect(latestTurn(of(...read))!.carried).toBeUndefined();
    expect(latestTurn(of(...read, hud('h3', B, S, all(0), 0)))!.carried).toBeDefined();
    const again = hud('h4', B, [610, 500, 550, 300, 400], all(2));
    expect(latestTurn(of(...read, hud('h3', B, S, all(0), 0), again))!.carried).toBeUndefined();
  });

  it('사용자가 고친 칸은 이 턴의 값이다', () => {
    const log = [hud('h1', A, S, all(2)), hud('h2', B, S, all(0), 0)];
    const turn = latestTurn(of(...log))!.turn;
    const fix = E('f', {
      kind: 'set-turn',
      turn,
      stats: [630, null, null, null, null],
      skillPt: 90,
    });
    expect(latestTurn(of(...log, fix))!.carried).toEqual({
      stats: [false, true, true, true, true],
      skillPt: false,
    });
  });
});

describe('이은 레이스 수(T25)', () => {
  const DATES = ['4월 전반', '4월 후반', '5월 전반', '5월 후반'];
  type Row = { stats: number[]; pt: number; energy: number; over?: object };
  const run = (rows: Row[], ...extra: TrainingEntry[]) =>
    replay(
      [
        ...rows.map((r, i) =>
          E(`h${i}`, {
            kind: 'hud',
            dateText: `클래식급 ${DATES[i]}`,
            turnsLeft: null,
            stats: r.stats,
            skillPt: r.pt,
            moodText: null,
            energy: r.energy,
            ...r.over,
          } as TrainingEntryBody),
        ),
        ...extra,
      ],
      {},
    );
  const S = [600, 500, 550, 300, 400];
  const up = (by: number) => S.map((v) => v + by);
  const start = { stats: S, pt: 100, energy: 80 };
  const race1 = { stats: up(4), pt: 165, energy: 66 };
  const race2 = { stats: up(8), pt: 230, energy: 52 };
  const train = { stats: [630, 500, 565, 300, 400], pt: 112, energy: 60 };

  it('확실한 레이스만 센다. 둘을 이었으면 그 앞을 몰라도 적어도 둘이다', () => {
    expect(racesInRow(run([start, race1, race2]))).toBe(2);
    // 하나뿐이면 그 앞을 알아야 한다
    expect(racesInRow(run([start, race1]))).toBeNull();
    expect(racesInRow(run([start, train]))).toBe(0);
    const after = { stats: train.stats.map((v) => v + 4), pt: 177, energy: 46 };
    expect(racesInRow(run([start, train, after]))).toBe(1);
  });
  it('실전 턴은 레이스다', () => {
    const day = { ...start, over: { turnsLeft: 0, raceDay: true } };
    const odd = { stats: up(40), pt: 105, energy: 66 };
    expect(racesInRow(run([day, odd, { stats: up(44), pt: 170, energy: 52 }]))).toBe(2);
  });
  it('시기를 아직 못 읽은 다음 턴의 실전은 앞 턴의 것으로 적지 않는다', () => {
    const at = (over: object) =>
      ({
        kind: 'hud',
        dateText: `클래식급 ${DATES[0]}`,
        stats: S,
        skillPt: 100,
        moodText: null,
        energy: 80,
        ...over,
      }) as unknown as TrainingEntryBody;
    const left = at({ turnsLeft: 1 });
    const day = at({ turnsLeft: 0, raceDay: true });
    const of = (...log: TrainingEntry[]) => latestTurn(replay(compactLog(log), {}))!.raceDay;
    // 같은 화면 key로 덮어도, 다른 key로 와도
    expect(of(E('a', left), { ...E('a', day), seq: 9_001 })).toBeUndefined();
    expect(of(E('a', left), E('b', day))).toBeUndefined();
    expect(
      of(E('a', at({ turnsLeft: 1 })), E('b', at({ turnsLeft: 0, raceDay: true, dateText: null }))),
    ).toBeUndefined();
    expect(of(E('a', day))).toBe(true);
  });
  it('같은 화면 key라도 시기까지 바뀌었으면 그 턴의 실전이다(D438)', () => {
    const at = (dateText: string | null, turnsLeft: number) =>
      ({
        kind: 'hud',
        dateText,
        turnsLeft,
        stats: S,
        skillPt: 100,
        moodText: null,
        energy: 80,
        ...(turnsLeft ? {} : { raceDay: true }),
      }) as unknown as TrainingEntryBody;
    const last = (...rows: TrainingEntryBody[]) => {
      const { turn, raceDay } = latestTurn(replay(compactLog(rows.map((b) => E('a', b))), {}))!;
      return [turn, raceDay];
    };
    const left = at(`클래식급 ${DATES[0]}`, 1);
    expect(last(left, at(`클래식급 ${DATES[1]}`, 0))).toEqual([32, true]);
    // 시기를 못 읽었거나 글자만 다르게 읽은 것은 바뀐 것이 아니다
    for (const same of [null, '클래식급4월 전반', '클래식급 4월'])
      expect(last(left, at(same, 0))[1]).toBeUndefined();
    // 데뷔 이전은 시기 글자가 그대로다
    expect(last(at('주니어급 데뷔 이전', 1), at('주니어급 데뷔 이전', 0))[1]).toBeUndefined();
  });
  it('데뷔전 턴을 읽지 못했어도 그 턴은 레이스다(D441)', () => {
    const at = (dateText: string) => ({ over: { dateText: `주니어급 ${dateText}` } });
    const july = { ...start, ...at('7월 전반') };
    expect(racesInRow(run([july, { ...race1, ...at('7월 후반') }]))).toBe(2);
    expect(racesInRow(run([july, { ...train, ...at('7월 후반') }]))).toBe(0);
  });
  it('스킬을 샀거나, 가려졌거나, 턴을 건너뛰었으면 모른다', () => {
    expect(racesInRow(run([start, { ...race1, pt: 20 }]))).toBeNull();
    const hidden = { over: { agree: { stats: [0, 0, 0, 0, 0], skillPt: 0 } } };
    expect(racesInRow(run([start, { ...start, ...hidden }, race2]))).toBeNull();
    const gap = run([start, { ...race2, over: { dateText: '클래식급 5월 전반' } }]);
    expect(racesInRow(gap)).toBeNull();
    expect(racesInRow(run([]))).toBeNull();
  });
  it('눌러 본 훈련으로 나올 수 있는 변화면 레이스로 보지 않는다', () => {
    const first = latestTurn(run([start]))!.turn;
    const menu = E('m', {
      kind: 'menu',
      turn: first,
      reads: [{ selected: 'wit', gains: [2, null, null, null, 4], skillPt: 60 }],
    } as TrainingEntryBody);
    expect(racesInRow(run([start, race1, race2], menu))).toBeNull();
  });
});

/** 진행 중인 육성 이어받기(TRN-18, T29): 지나간 일은 모른다고 한다 */
import { describe, expect, it } from 'vitest';
import type { TrainingEvent, TrainingEventsFile } from '@uma/schema/data';
import {
  buildEventIndex,
  buildSkillDictionary,
  EVENT_OVER_MS,
  eventStatus,
  joinedAt,
  missedSkills,
  missingHints,
  remainingEvents,
  replay,
  type TrainingEntry,
  type TrainingEntryBody,
} from './index.ts';
import { buildSkillIndex } from '../skills/index.ts';

type Body = TrainingEntryBody & { at?: number; key?: string };
const START: Body = { kind: 'deck-seen', deck: {} };
const hud = (dateText: string | null, x: Partial<Extract<Body, { kind: 'hud' }>> = {}): Body => ({
  kind: 'hud',
  dateText,
  turnsLeft: null,
  stats: [300, 300, 300, 300, 300],
  skillPt: 100,
  moodText: null,
  energy: null,
  ...x,
});
/** 데뷔 전. left = 데뷔까지 남은 턴 */
const early = (left: number | null, x = {}) =>
  hud('주니어급 데뷔 이전', { turnsLeft: left, stats: [100, 100, 100, 100, 100], ...x });
const APRIL = '클래식급 4월 후반'; // 32턴

const skill = (id: string, name: string) => ({
  id,
  name,
  localized: true,
  rarity: 1,
  category: 'normal',
  inherited: false,
  passive: false,
  factorEligible: true,
  cost: 100,
  versions: [],
  parents: [],
  conditionGroups: [],
  hintSupports: [],
  eventSupports: [],
});
const items = [
  skill('201001', '외장 탱크'),
  skill('201002', '좋은 출발'),
  skill('201003', '비의 날'),
];
const [TANK, GOOD, RAIN] = items.map((s) => s.id) as [string, string, string];
const skills = buildSkillIndex({ items } as never);
const dict = buildSkillDictionary(items.map(({ id, name, cost }) => ({ id, name, cost })));

const A = '30001';
const event = (
  id: string,
  nameKo: string,
  step: number | null,
  skillId: string | null,
  condition: string[] | null = null,
  label: string | null = null,
) =>
  ({
    id,
    nameKo,
    step,
    condition,
    jpRef: null,
    choices: [
      {
        index: 0,
        label,
        kind: 'choice',
        outcomes: [
          {
            when: null,
            raw: [],
            rewards: skillId ? [{ type: 'skillHint', skillId, nameKo: skillId, hintLv: 1 }] : [],
          },
        ],
      },
    ],
  }) as TrainingEvent;
const events = (xs: TrainingEvent[]) => ({ items: xs }) as unknown as TrainingEventsFile;
const index = buildEventIndex({
  supports: [
    {
      id: A,
      file: events([
        event('a1', '모퉁이에선 조심할게요', 1, GOOD),
        event('a2', '비 오는 날의 산책길', 2, null),
        event('a3', '새벽 연습의 약속', 3, RAIN),
        event('a9', '창고에서 찾은 악보', null, null),
        event('past', '오늘은 편하게 파티', null, null, ['클래식급 1월 전반에 발생']),
        event('end', '작별의 인사', null, null, null, '(육성 종료 시, 외출 이벤트 모두 완료)'),
        event('may', '축하의 자리', null, null, null, '(외출 가능 시 클래식급 5월 전반에 발생)'),
        event('late', '모두의 목소리', null, null, ['G1 7승 이상 시 시니어급 12월 후반에 발생']),
      ]),
    },
  ],
  common: events([event('c0', '신년 포부', null, null)]) as never,
});
const state = (...bodies: Body[]) =>
  replay(
    [{ kind: 'deck' as const, deck: { supports: [A] } }, ...bodies].map(
      (b, i) => ({ key: `event:e${i}`, at: i * 100, ...b, seq: i + 1 }) as TrainingEntry,
    ),
    { events: index, skills: dict },
  );
const statusOf = (s: ReturnType<typeof state>) => {
  const status = eventStatus(s, index);
  return Object.fromEntries(index.all.map((e) => [e.event.id, status(e)]));
};
const read = (title: string): Body => ({ kind: 'event', title, choices: [] });
const mark = (eventId: string): Body => ({ kind: 'mark-event', eventId, seen: true });

describe('이어받은 턴', () => {
  it('시작 화면 없이 중간 턴부터 읽었으면 그 첫 턴이다', () => {
    expect(joinedAt(state(hud(APRIL), hud('클래식급 5월 전반')))).toBe(32);
    expect(joinedAt(state(early(8)))).toBe(4);
  });
  it('시작 화면을 보았거나 1~2턴부터 읽었거나 턴을 모르면 null이다', () => {
    expect(joinedAt(state(START, hud(APRIL)))).toBeNull();
    // 첫 턴의 남은 턴을 못 읽어 2턴부터 남는 일이 있다
    for (const left of [11, 10]) expect(joinedAt(state(early(left)))).toBeNull();
    expect(joinedAt(state())).toBeNull();
    expect(joinedAt(state(hud(null)))).toBeNull();
  });
  it('턴을 읽은 뒤의 시작 화면은 다음 육성의 것이고, 무시한 시작 화면은 본 것이 아니다', () => {
    expect(joinedAt(state(hud(APRIL), START))).toBe(32);
    const start = { ...START, key: 'start' };
    expect(joinedAt(state(start, hud(APRIL), { kind: 'reject', target: 'start' }))).toBe(32);
  });
  it('끊겼다 다시 연결해도 처음 본 턴으로 정한다', () => {
    expect(joinedAt(state(early(11), hud(APRIL)))).toBeNull();
    expect(joinedAt(state(hud(APRIL), hud('시니어급 1월 전반')))).toBe(32);
  });
  it('짐작한 턴, 고쳐진 오독, 사용자가 값만 적은 턴은 첫 턴이 아니다', () => {
    // 남은 턴을 못 읽은 첫 화면은 턴을 모른다. 뒤에 읽으면 그 턴이다
    expect(joinedAt(state(early(null)))).toBeNull();
    expect(joinedAt(state(early(null), early(6)))).toBe(6);
    // 11을 4로 잘못 읽었다가 고쳐졌다: 틀린 줄이 지워진다
    expect(joinedAt(state(early(4), early(11)))).toBeNull();
    expect(joinedAt(state(hud(APRIL), { kind: 'set-turn', turn: 5, skillPt: 9 }))).toBe(32);
  });
});

describe('이어받은 육성의 이벤트', () => {
  it('본 적 없으면 모름이다. 아직 오지 않은 턴에 정해진 것만 남았다고 한다', () => {
    expect(statusOf(state(hud(APRIL)))).toEqual({
      a1: 'unknown',
      a2: 'unknown',
      a3: 'unknown',
      a9: 'unknown',
      past: 'unknown',
      may: 'left',
      late: 'left',
      end: 'left',
      c0: 'unknown',
    });
    // 그 턴이 지나기 전까지는 남은 것이다. 이어받은 바로 그 턴의 것은 이미 나왔을 수 있다
    const last = hud('시니어급 12월 후반');
    expect(statusOf(state(hud(APRIL), last))).toMatchObject({ late: 'left', may: 'unknown' });
    expect(statusOf(state(last)).late).toBe('unknown');
  });
  it('화면에서 확실히 읽은 단계 뒤의 연속 이벤트는 남은 것이고, 앞은 지나갔다', () => {
    const s = state(
      hud(APRIL),
      read('비 오는 날의 산책길'),
      hud('클래식급 5월 전반', { at: EVENT_OVER_MS * 3 } as never),
    );
    expect(statusOf(s)).toMatchObject({ a1: 'gone', a2: 'gone', a3: 'left', a9: 'unknown' });
  });
  it('사용자가 체크한 것은 지나갔다. 그 뒤 단계는 아직 모른다', () => {
    const s = state(hud(APRIL), mark('a2'));
    expect(statusOf(s)).toMatchObject({ a1: 'gone', a2: 'gone', a3: 'unknown' });
    // 화면에서도 읽은 단계를 다시 체크해도 아는 것을 잃지 않는다
    const both = state(hud(APRIL), read('비 오는 날의 산책길'), mark('a2'));
    expect(statusOf(both)).toMatchObject({ a2: 'gone', a3: 'left' });
  });
  it('덱이 몇 턴 뒤에 정해지거나 바뀌어도 앞서 읽은 이벤트와 힌트를 다시 맞춘다', () => {
    const seen = [
      hud(APRIL),
      read('비 오는 날의 산책길'),
      { kind: 'hint', text: '외장 탱크의 힌트 Lv이 1 올랐다!' } as Body,
      hud('클래식급 5월 후반', { at: EVENT_OVER_MS * 3 } as never),
    ];
    const deck = (supports: (string | null)[]): Body => ({ kind: 'deck', deck: { supports } });
    const early = state(...seen);
    const late = state(deck([null]), ...seen, deck([A]));
    const swapped = state(deck(['30009']), ...seen, deck([A]));
    for (const s of [late, swapped]) {
      expect(statusOf(s)).toEqual(statusOf(early));
      expect(s.hints).toEqual(early.hints);
      expect(joinedAt(s)).toBe(32);
    }
    expect(statusOf(late)).toMatchObject({ a1: 'gone', a2: 'gone', a3: 'left' });
    expect(late.hints[TANK]).toMatchObject({ hintLv: 1, sources: ['a2'] });
  });
  it('처음부터 본 육성은 전처럼 남은 것이다', () => {
    for (const s of [state(START, hud(APRIL)), state(early(11), hud(APRIL)), state()])
      expect(new Set(Object.values(statusOf(s)))).toEqual(new Set(['left']));
  });
  it('남은 수에서 빼고 따로 센다', () => {
    const [mine] = remainingEvents(state(hud(APRIL)), index);
    expect(mine).toMatchObject({ total: 8, remaining: 3, unknown: 5, remainingHintSkills: [] });
    expect(mine!.events[0]).toMatchObject({ id: 'a1', gone: false, unknown: true });
    const [whole] = remainingEvents(state(START, hud(APRIL)), index);
    expect(whole).toMatchObject({ remaining: 8 });
    expect(whole).not.toHaveProperty('unknown');
    expect(whole!.events[0]).not.toHaveProperty('unknown');
  });
});

describe('이어받은 육성의 못 받은 힌트', () => {
  const list = (s: ReturnType<typeof state>) =>
    missingHints({
      state: s,
      support: () => ({ hintSkills: [TANK], eventSkills: [] }),
      card: () => undefined,
      events: index,
      skills,
      gradeOf: () => null,
    });
  const plan = (eventId: string, skillId: string): Body => ({
    kind: 'plan-choices',
    choices: [{ cardId: A, eventId, choiceIndex: 0, skillIds: [skillId] }],
  });
  const ids = (s: ReturnType<typeof state>) => list(s).map((r) => r.skillId);

  it('남았는지 모르는 이벤트로만 얻는 스킬은 훈련 힌트 뒤에 둔다. 빼지는 않는다', () => {
    expect(ids(state(START, hud(APRIL)))).toEqual([GOOD, RAIN, TANK]);
    const s = state(hud(APRIL));
    expect(ids(s)).toEqual([TANK, GOOD, RAIN]);
    expect(list(s)[1]).toMatchObject({ training: false, event: false, gone: false });
  });
  it('남은 것이 확실한 이벤트로 얻는 스킬은 전처럼 먼저다', () => {
    const s = state(hud(APRIL), read('비 오는 날의 산책길'));
    expect(ids(s).slice(0, 2)).toEqual([RAIN, TANK]);
  });
  it('정한 선택지여도 그 이벤트가 남았는지 모르면 앞에 두지 않는다', () => {
    expect(ids(state(START, hud(APRIL), plan('a3', RAIN)))[0]).toBe(RAIN);
    const s = state(hud(APRIL), plan('a3', RAIN));
    expect(ids(s)[0]).toBe(TANK);
    expect(list(s).find((r) => r.skillId === RAIN)).toMatchObject({ planned: true });
  });
  it('놓친 스킬을 다시 받을 이벤트도 확실히 남은 것만 댄다', () => {
    const more = buildEventIndex({
      supports: [
        {
          id: A,
          file: events([
            event('a1', '모퉁이에선 조심할게요', 1, GOOD),
            event('a2', '비 오는 날의 산책길', 2, null),
            event('a9', '창고에서 찾은 악보', null, GOOD),
          ]),
        },
      ],
    });
    const left = (...bodies: Body[]) =>
      missedSkills(state(...bodies, read('비 오는 날의 산책길'), plan('a1', GOOD)), more).map((x) =>
        x.left.map((e) => e.eventId),
      );
    expect(left(START, hud(APRIL))).toEqual([['a9']]);
    expect(left(hud(APRIL))).toEqual([[]]);
  });
});

import { describe, expect, it } from 'vitest';
import { GuideFile } from '@uma/schema/data';
import type { Goal, GoalProfile } from '@uma/schema/goal';
import {
  expandCategory,
  expandSkillRefs,
  guideItems,
  guideChoices,
  guideTargetsFor,
  hasTargets,
  itemTargets,
  presetMainDeck,
  type GuideTargets,
} from './index.ts';

const ref = (id: string) => ({ id, name: `s${id}` });
const preset = {
  id: 'p',
  label: '편성',
  purpose: 'main',
  cards: ['1', '2', '3', '4', '5', '6'],
  rental: null,
  targets: [],
  note: null,
  source: null,
};
const group = (id: string, pace: string, extra: object = {}) => ({
  id,
  pace,
  note: null,
  source: null,
  required: [ref('10')],
  recommended: [ref('20'), { id: null, name: '모름' }],
  conditional: [ref('30'), ref('10')],
  parentSkills: [],
  presets: [],
  ...extra,
});
const runner = (cardId: string, g: string, extra: object = {}) => ({
  cardId,
  name: cardId,
  group: g,
  condition: null,
  conditionSource: null,
  presets: [preset],
  ...extra,
});
const file = (over: object) =>
  GuideFile.parse({
    schemaVersion: 3,
    key: 'cm1/a',
    eventId: 'cm1',
    kind: 'campaign',
    title: 't',
    publishedAt: null,
    checkedAt: null,
    links: [],
    scenario: null,
    groups: [],
    runners: [],
    ...over,
  });
const goal = (pace: Goal['pace'], runnerCardId: string | null = null, competitionId = 'cm1') => ({
  target: { kind: 'competition' as const, competitionId },
  pace,
  runnerCardId,
});

describe('GuideFile v3', () => {
  it('v2 파일은 빈 목표 값으로 채워 v3로 읽힌다', () => {
    const g = file({ schemaVersion: 2, groups: [group('leader', '2')] });
    expect(g.schemaVersion).toBe(3);
    expect(g.groups[0]).toMatchObject({
      stats: null,
      staminaCut: null,
      accelMin: null,
      priority: [],
    });
  });
  it('스탯은 일부만 적어도 되고 범위를 벗어나면 거부한다', () => {
    const g = file({ groups: [group('leader', '2', { stats: { speed: 1200, stamina: 900 } })] });
    expect(g.groups[0]!.stats).toEqual({
      speed: 1200,
      stamina: 900,
      power: null,
      guts: null,
      wit: null,
    });
    expect(() => file({ groups: [group('leader', '2', { stats: { speed: -1 } })] })).toThrow();
    expect(() => file({ groups: [group('leader', '2', { accelMin: 11 })] })).toThrow();
    expect(() => file({ groups: [group('leader', '2', { stats: { luck: 1 } })] })).toThrow();
  });
});

describe('itemTargets: 주자 값이 그룹 값을 덮는다', () => {
  const g = file({
    groups: [
      group('leader', '2', {
        stats: { speed: 1100, stamina: 800, wit: 1000 },
        staminaCut: 850,
        accelMin: 2,
        priority: [ref('30'), ref('20')],
      }),
    ],
    runners: [
      runner('100101', 'leader', { stats: { stamina: 950 }, accelMin: 3 }),
      runner('100201', 'leader', { priority: [ref('10')] }),
    ],
  });
  const [a, b] = guideItems([g]).map((i) => itemTargets(i));
  it('스탯은 항목별, 온존 컷·가속은 값이 있을 때만 덮는다', () => {
    expect(a!.stats).toEqual({ speed: 1100, stamina: 950, power: null, guts: null, wit: 1000 });
    expect(a!.staminaCut).toBe(850);
    expect(a!.accelMin).toBe(3);
  });
  it('우선순위: 주자 목록이 있으면 그것, 없으면 그룹 목록', () => {
    expect(a!.prioritizedSkillIds).toEqual(['30', '20']);
    expect(b!.prioritizedSkillIds).toEqual(['10']);
    expect(a!.prioritySource).toBe('guide');
  });
  it('우선순위가 없으면 필수 → 추천 → 조건부 순서(id 있는 것만, 중복 없음)', () => {
    const t = itemTargets(guideItems([file({ groups: [group('leader', '2')] })])[0]!);
    expect(t.prioritizedSkillIds).toEqual(['10', '20', '30']);
    expect(t.prioritySource).toBe('lists');
    expect(hasTargets(t)).toBe(false);
  });
});

describe('guideTargetsFor(목표)', () => {
  const campaign = file({
    groups: [group('leader', '2', { staminaCut: 800 }), group('escape', 'escape')],
    runners: [
      runner('100101', 'leader', { stats: { speed: 1200 } }),
      runner('100301', 'escape', { accelMin: 1 }),
    ],
  });
  const revision = file({
    key: 'cm1/b',
    kind: 'revision',
    groups: [group('leader', '2', { accelMin: 2 })],
  });
  const guides = [campaign, revision];
  it('목표 주자의 공략을 먼저 쓴다', () => {
    const t = guideTargetsFor(guides, goal('2', '100101'))!;
    expect(t.itemId).toBe('cm1/a:100101');
    expect(t.stats.speed).toBe(1200);
    expect(t.staminaCut).toBe(800);
  });
  it('주자가 없거나 공략에 없으면 주자 한정 없는 공략, 그다음 그룹 값', () => {
    expect(guideTargetsFor(guides, goal('2'))!.itemId).toBe('cm1/b:group-leader');
    expect(guideTargetsFor([campaign], goal('2', '999999'))).toMatchObject({
      itemId: 'cm1/a:group-leader',
      staminaCut: 800,
      stats: { speed: null },
    });
  });
  it('사용자가 고른 공략 안에서만 고르고, 맞는 칸이 없으면 고르지 않은 것으로 본다', () => {
    const pick = (guideKey: string, runner: string | null = null, pace: '2' | 'escape' = '2') =>
      guideTargetsFor(guides, { ...goal(pace, runner), guideKey })!.itemId;
    expect(pick('cm1/a')).toBe('cm1/a:group-leader');
    expect(pick('cm1/b', '100101')).toBe('cm1/b:group-leader');
    expect(pick('cm1/b', null, 'escape')).toBe('cm1/a:group-escape');
    expect(pick('cm1/없음')).toBe(guideTargetsFor(guides, goal('2'))!.itemId);
  });
  it('guideChoices: 같은 대회·각질의 공략 파일만', () => {
    const keys = (g: Parameters<typeof guideChoices>[1]) =>
      guideChoices(guides, g).map((x) => x.key);
    expect(keys(goal('2'))).toEqual(['cm1/a', 'cm1/b']);
    expect(keys(goal('escape'))).toEqual(['cm1/a']);
    expect(keys(goal('2', null, 'cm2'))).toEqual([]);
  });
  it('각질·대회가 다르거나 대회 목표가 아니면 null', () => {
    expect(guideTargetsFor(guides, goal('3'))).toBeNull();
    expect(guideTargetsFor(guides, goal('2', null, 'cm2'))).toBeNull();
    expect(
      guideTargetsFor(guides, {
        target: { kind: 'race', courseKey: '10906', season: 0, weather: 0, condition: 0 },
        pace: '2',
        runnerCardId: null,
      }),
    ).toBeNull();
  });
  it('목표 값이 없는 공략만 있으면 첫 칸의 우선순위(목록 순서)', () => {
    const plain = file({ groups: [group('leader', '2')], runners: [runner('100101', 'leader')] });
    expect(guideTargetsFor([plain], goal('2'))).toMatchObject({
      itemId: 'cm1/a:group-leader',
      prioritySource: 'lists',
      prioritizedSkillIds: ['10', '20', '30'],
    });
  });
});

describe('분류 참조(초반 가속·힐 스킬) 펼치기', () => {
  // 거리 1800m: 초반 = 0~300m
  const v = (skillId: string, category: string, zones: [number, number][], suitable = true) => ({
    skillId,
    category,
    suitable,
    obtainable: true,
    rank: suitable ? Number(skillId) : null,
    zones: zones.map(([start, end]) => ({ start, end })),
  });
  const profile = {
    course: { distance: 1800 },
    skills: [
      v('1', 'acceleration', [[0, 200]]),
      v('2', 'recovery', [[600, 900]]),
      v('3', 'acceleration', [[1200, 1500]]), // 종반 가속 → 초반 아님
      v('4', 'recovery', [[0, 1800]], false), // 부적합
      v('5', 'recovery', [[300, 600]]),
      v('6', 'acceleration', [[250, 400]]), // 초반 끝과 겹침
    ],
  } as unknown as Parameters<typeof expandCategory>[1];

  it('expandCategory: 프로필 순서대로, 적합한 것만, 분류·구간 조건', () => {
    expect(expandCategory('early-accel', profile)).toEqual(['1', '6']);
    expect(expandCategory('heal', profile)).toEqual(['2', '5']);
    expect(expandCategory('heal', profile, 1)).toEqual(['2']);
  });
  it('expandCategory: 얻을 수 없거나 제외한 스킬은 자리를 차지하지 않는다(D256)', () => {
    const [accel, heal, ...rest] = profile.skills;
    const skills = [
      { ...accel!, skillId: '91', obtainable: false }, // 다른 우마무스메의 고유
      { ...heal!, skillId: '92', rank: null }, // 목표에서 제외
      accel!,
      heal!,
      ...rest,
    ];
    expect(expandCategory('early-accel', { ...profile, skills }, 1)).toEqual(['1']);
    expect(expandCategory('heal', { ...profile, skills }, 1)).toEqual(['2']);
  });
  it('이 공략을 이미 반영한 프로필이면 그때 쓴 우선순위를 그대로 쓴다(D258)', () => {
    const priority = [ref('6'), { id: null, name: '힐 스킬', category: 'heal' as const }];
    const g = file({ groups: [group('leader', '2', { priority })] });
    const first = guideTargetsFor([g], goal('2'), { profile })!;
    expect(first.prioritizedSkillIds).toEqual(['6', '2', '5']);
    // 반영한 뒤: 공략 순서로 늘어서고 다른 회복 스킬이 앞질러도 다시 고르지 않는다
    const rank = new Map(first.prioritizedSkillIds.map((id, i) => [id, i + 1]));
    const extra = { ...profile.skills[1]!, skillId: '8' };
    const after = {
      ...profile,
      skills: [extra, ...profile.skills].map((s) => ({ ...s, guideRank: rank.get(s.skillId) })),
      guide: { guideKey: first.guideKey, itemId: first.itemId } as GoalProfile['guide'],
    };
    expect(guideTargetsFor([g], goal('2'), { profile: after })).toEqual(first);
    // 다른 공략 칸으로 계산한 프로필이면 새로 펼친다
    const other = { ...after, guide: { ...after.guide!, itemId: 'other' } };
    expect(guideTargetsFor([g], goal('2'), { profile: other })!.prioritizedSkillIds).toEqual([
      '6',
      '8',
      '2',
      '5',
    ]);
  });
  it('expandSkillRefs: 제자리에 펼치고 중복 제거, 프로필이 없으면 pending', () => {
    const list = [
      { id: '9', name: 'a' },
      { id: null, name: '힐 스킬', category: 'heal' as const },
      { id: '5', name: 'dup' },
      { id: null, name: '모름' },
      { id: null, name: '초반 가속', category: 'early-accel' as const },
    ];
    expect(expandSkillRefs(list, profile)).toEqual({ ids: ['9', '2', '5', '1', '6'], pending: [] });
    expect(expandSkillRefs(list)).toEqual({ ids: ['9', '5'], pending: ['heal', 'early-accel'] });
  });
  it('분류 참조는 id를 null로 둬야 한다(스키마)', () => {
    expect(() =>
      file({
        groups: [group('leader', '2', { priority: [{ id: '1', name: 'x', category: 'heal' }] })],
      }),
    ).toThrow();
    const g = file({
      groups: [
        group('leader', '2', {
          priority: [{ id: null, name: '힐 스킬', category: 'heal' }, ref('20')],
        }),
      ],
    });
    const t = guideTargetsFor([g], goal('2'), { profile })!;
    expect(t.prioritizedSkillIds).toEqual(['2', '5', '20']);
    expect(t.pendingCategories).toEqual([]);
    expect(guideTargetsFor([g], goal('2'))!.pendingCategories).toEqual(['heal']);
    // 두 번째 인자는 옵션 객체: 배열 map의 index가 들어와도 펼치지 않을 뿐 깨지지 않는다
    const item = guideItems([g])[0]!;
    const viaMap = [item].map(itemTargets as (i: typeof item, n: unknown) => GuideTargets)[0]!;
    expect(viaMap.pendingCategories).toEqual(['heal']);
  });
});

describe('presetMainDeck(GDE-03: 덱이 비면 첫 본육성 편성)', () => {
  const cards = ['1', '2', '3', '4', '5', '6'];
  const has = (ids: string[]) => (id: string) => ids.includes(id);
  it('모두 보유면 그대로', () => {
    expect(presetMainDeck({ cards, rental: null }, () => true)).toEqual({
      slots: cards,
      missing: [],
    });
    expect(presetMainDeck({ cards, rental: '2' }, () => true).slots).toEqual([
      '1',
      '3',
      '4',
      '5',
      '6',
      '2',
    ]);
  });
  it('미보유가 있으면 보유 카드 먼저, 빈 칸, 첫 미보유만 대여 칸', () => {
    expect(presetMainDeck({ cards, rental: null }, has(['1', '3', '6']))).toEqual({
      slots: ['1', '3', '6', null, null, '2'],
      missing: ['4', '5'],
    });
  });
  it('대여 카드가 정해져 있으면 그 카드를 대여 칸에', () => {
    expect(presetMainDeck({ cards, rental: '5' }, has(['1', '2']))).toEqual({
      slots: ['1', '2', null, null, null, '5'],
      missing: ['3', '4', '6'],
    });
  });
});

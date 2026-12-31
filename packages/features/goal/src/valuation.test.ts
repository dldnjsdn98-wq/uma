/**
 * 실제 데이터(packages/data/generated)로 확인하는 목표 프로필 테스트.
 * - 완료 기준 1: 한신 2200(cm39)에서 수집 데이터 평가기 순위 = 현행 마신차 순위
 * - 휴리스틱 평가기가 수집값과 같은 방향인지(순위 상관)
 * - 데이터 없는 샘플 3코스가 합리적인지(검토표는 docs/tasks/T06-goal-heuristic-review.md)
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createDataClient } from '@uma/data';
import { readFromDirectory } from '@uma/data/node';
import {
  buildGoalProfile,
  suggestRunners,
  createHeuristicValuator,
  createMarginsValuator,
  valuationOf,
} from '@uma/domain/goal';
import type { MarginsFile } from '@uma/schema/data';
import type { Goal, GoalProfile } from '@uma/schema/goal';
import { guideTargetsFor } from '@uma/domain/guides';
import { goalData, goalGuides, guideRunnerIds, setDataClient, loadBase } from './data.ts';
import { targetRace } from './model.ts';
import { buildWithGuide } from './engine.ts';

const goal = (
  competitionId: string,
  pace: Goal['pace'],
  valuator: Goal['valuator'] = 'auto',
): Goal => ({
  id: `g-${competitionId}-${pace}`,
  name: competitionId,
  target: { kind: 'competition', competitionId },
  pace,
  runnerCardId: null,
  adjustments: { required: [], excluded: [], weights: {} },
  balance: null,
  valuator,
  createdAt: '',
  updatedAt: '',
});

const client = createDataClient({ fetchJson: readFromDirectory() });
let margins: MarginsFile;

beforeAll(async () => {
  setDataClient(client);
  margins = (await client.margins('10906'))!;
});

const rank = (xs: readonly number[]) => {
  const idx = xs.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const r = new Array<number>(xs.length);
  idx.forEach(([, i], k) => (r[i] = k));
  return r;
};
const spearman = (a: readonly number[], b: readonly number[]) => {
  const ra = rank(a);
  const rb = rank(b);
  const n = a.length;
  const mean = (n - 1) / 2;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (ra[i]! - mean) * (rb[i]! - mean);
    da += (ra[i]! - mean) ** 2;
    db += (rb[i]! - mean) ** 2;
  }
  return num / Math.sqrt(da * db);
};

const STYLES = [
  ['1', '1'],
  ['2', '2'],
  ['3', '3'],
  ['4', '4'],
] as const;

describe('완료 기준 1: 한신 2200 수집 데이터 순위', () => {
  it.each(STYLES)('각질 %s: 수집 평가기 순위 = 마신차 순위', async (style, pace) => {
    const data = await goalData(goal('cm39', pace));
    expect(data.margins?.courseKey).toBe('10906');
    const valuator = createMarginsValuator(margins);
    const rows = margins.items.filter((r) => r.style === style);
    const base = await loadBase();
    const p = buildGoalProfile(goal('cm39', pace), data)!;
    const ctx = {
      course: p.course,
      pace: Number(pace) as 1 | 2 | 3 | 4,
      recovery: p.recovery,
      judgement: {
        verdict: 'ok' as const,
        reason: 'static-match' as const,
        matches: 0,
        unknownKeys: [],
      },
      zones: [],
      effects: { speed: 0, current: 0, accel: 0, stat: 0, minorStat: 0, healPct: 0, position: 0 },
    };
    const values = rows.map((r) => {
      // 스킬 인덱스에 없는 수집 행(미출시 등)도 순위 비교에 넣는다
      const s = base.index.byId(r.skillId) ?? {
        id: r.skillId,
        name: '',
        rarity: 1,
        inherited: false,
      };
      return { id: r.skillId, v: valuator.value({ ...s, detail: null }, ctx)!.value };
    });
    const byValuator = [...values]
      .sort((a, b) => b.v - a.v || Number(a.id) - Number(b.id))
      .map((x) => x.id);
    const byMargins = [...rows]
      .sort((a, b) => b.lengths - a.lengths || Number(a.skillId) - Number(b.skillId))
      .map((r) => r.skillId);
    expect(byValuator).toEqual(byMargins);
  });

  it.each(STYLES)(
    '각질 %s: 목표 프로필 안에서도 수집값 스킬끼리의 순서가 마신차 순서와 같다',
    async (style, pace) => {
      const p = buildGoalProfile(goal('cm39', pace), await goalData(goal('cm39', pace)))!;
      expect(p.valuator.id).toBe('margins+heuristic');
      const measured = p.skills.filter((s) => s.confidence === 'measured' && s.rank != null);
      expect(measured.length).toBeGreaterThan(300);
      const lengths = new Map(
        margins.items.filter((r) => r.style === style).map((r) => [r.skillId, r.lengths]),
      );
      const order = measured.map((s) => s.skillId);
      const expected = [...order].sort(
        (a, b) => lengths.get(b)! - lengths.get(a)! || Number(a) - Number(b),
      );
      expect(order).toEqual(expected);
      for (const s of measured) expect(s.value).toBeCloseTo(lengths.get(s.skillId)!, 6);
    },
  );
});

describe('휴리스틱 평가기', () => {
  it.each(STYLES)('각질 %s: 한신 2200 수집값과 순위 상관 0.5 이상', async (style, pace) => {
    const p = buildGoalProfile(
      goal('cm39', pace, 'heuristic'),
      await goalData(goal('cm39', pace)),
    )!;
    expect(p.valuator.id).toBe('heuristic');
    const pairs = margins.items
      .filter((r) => r.style === style)
      .map((r) => [valuationOf(p, r.skillId), r.lengths] as const)
      .filter(([v]) => v?.suitable);
    expect(pairs.length).toBeGreaterThan(300);
    const rho = spearman(
      pairs.map(([v]) => v!.value),
      pairs.map(([, l]) => l),
    );
    expect(rho).toBeGreaterThan(0.5);
  });
});

describe('휴리스틱만 쓴 샘플 3코스(검토표, 실측이 생긴 뒤에도 휴리스틱 경로를 검사)', () => {
  const profiles: Record<string, GoalProfile> = {};
  beforeAll(async () => {
    for (const [id, pace] of [
      ['cm41', '1'],
      ['cm42', '2'],
      ['cm43', '3'],
    ] as const)
      profiles[id] = buildGoalProfile(goal(id, pace, 'heuristic'), await goalData(goal(id, pace)))!;
  });

  it('휴리스틱으로 계산하고 코스 형상은 실제 데이터', () => {
    for (const p of Object.values(profiles)) {
      expect(p.valuator.measured).toBe(false);
      expect(p.course.estimated).toBe(false);
      expect(p.skills.filter((s) => s.grade === 'core').length).toBeGreaterThan(5);
    }
  });

  it('장거리가 단거리보다 회복이 더 필요하다(단거리 도주는 극한 모드에서 0)', () => {
    expect(profiles.cm43!.recovery.requiredPct).toBeGreaterThan(
      profiles.cm41!.recovery.requiredPct,
    );
    expect(profiles.cm41!.recovery.requiredPct).toBeLessThan(3);
    const coreHeal = (p: GoalProfile) =>
      p.skills.filter(
        (s) => (s.grade === 'core' || s.grade === 'nice') && s.category === 'recovery',
      ).length;
    expect(coreHeal(profiles.cm43!)).toBeGreaterThan(coreHeal(profiles.cm41!));
  });

  it('다른 거리 전용 스킬은 불일치로 빠진다', async () => {
    const base = await loadBase();
    const p = profiles.cm41!; // 1200m 단거리
    const longOnly = base.index.all.find(
      (s) =>
        s.conditionGroups.length === 1 &&
        s.conditionGroups[0]!.condition.trim() === 'distance_type==4',
    );
    if (longOnly) expect(valuationOf(p, longOnly.id)!.grade).toBe('none');
    expect(createHeuristicValuator().measured).toBe(false);
  });
});

// 코스마다 프로필을 두 번 계산해 모두 1~2초 걸린다. 한 테스트로 묶으면 부하가 있을 때 제한 시간을 넘어 코스별로 나눈다
const marginCourses = (await client.load('marginsIndex')).items.map((i) => i.courseKey);

describe('실측 마신차가 있는 모든 코스(T06b)', () => {
  it('실측 코스가 여럿이다', () => {
    expect(marginCourses.length).toBeGreaterThan(1);
  });

  it.each(marginCourses)(
    '코스 %s: 마신차 파일이 있으면 수집값을 먼저 쓴다(레이스·직접 입력 목표)',
    async (courseKey) => {
      const base = await loadBase();
      const m = (await client.margins(courseKey))!;
      const course = base.courses.items.find((c) => c.courseKey === courseKey)!;
      const targets: Goal['target'][] = [
        { kind: 'race', courseKey, season: 0, weather: 0, condition: 0 },
        {
          kind: 'custom',
          ground: course.terrain,
          distance: course.length,
          trackId: Number(course.trackId),
          turn: 0,
          season: 0,
          weather: 0,
          condition: 0,
          banned: [],
        },
      ];
      for (const target of targets) {
        const g: Goal = { ...goal('x', '2'), target };
        const data = await goalData(g);
        // 직접 입력은 같은 경기장·거리·마장의 첫 코스를 찾는다(내·외 코스가 둘이면 다른 코스일 수 있다)
        if (data.margins?.courseKey !== courseKey) continue;
        const p = buildGoalProfile(g, data)!;
        expect(p.valuator.id, courseKey).toBe('margins+heuristic');
        const rows = new Map(
          m.items.filter((r) => r.style === '2').map((r) => [r.skillId, r.lengths]),
        );
        const measured = p.skills.filter((s) => s.source === 'margins');
        expect(measured.length, courseKey).toBeGreaterThan(100);
        for (const s of measured)
          expect(s.value, `${courseKey}:${s.skillId}`).toBeCloseTo(
            Math.max(0, rows.get(s.skillId)!),
            6,
          );
      }
    },
  );
});

describe('공략 반영(T08 GuideFile v3, 2단계 계산)', () => {
  it('공략이 있는 목표(11월 챔미 선행): 공략 우선순위가 핵심·순위를 정한다', async () => {
    const g = goal('cm39', '2');
    const [data, guides] = await Promise.all([goalData(g), goalGuides(g)]);
    expect(guides.length).toBeGreaterThan(0);
    const p = buildWithGuide(g, data, guides)!;
    const t = guideTargetsFor(guides, g, { profile: buildGoalProfile(g, data)! })!;
    expect(p.guide?.guideKey).toBe(t.guideKey);
    expect(p.guide?.skillCount).toBe(t.prioritizedSkillIds.length);
    // 순위 앞쪽은 공략 순서(금지·제외된 것은 빠짐)
    const ranked = p.skills.filter((s) => s.rank != null);
    const guided = ranked.filter((s) => s.guideRank != null);
    expect(guided.length).toBeGreaterThan(5);
    expect(ranked.slice(0, guided.length).every((s) => s.guideRank != null)).toBe(true);
    const ranks = guided.map((s) => s.guideRank!);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(guided.every((s) => s.grade === 'core')).toBe(true);
    // 공략에 없는 스킬은 핵심이 아니다
    expect(ranked.filter((s) => s.guideRank == null).some((s) => s.grade === 'core')).toBe(false);
    if (t.accelMin != null)
      expect(p.balance.find((r) => r.kind === 'acceleration')).toMatchObject({
        minCount: t.accelMin,
      });
  });

  it('공략이 없는 목표는 1단계 결과 그대로', async () => {
    const g = goal('cm43', '3');
    const [data, guides] = await Promise.all([goalData(g), goalGuides(g)]);
    expect(guides).toEqual([]);
    expect(buildWithGuide(g, data, guides)).toEqual(buildGoalProfile(g, data));
  });
});

describe('최종 주자(runnerCardId)', () => {
  it('고른 카드의 고유 스킬은 얻을 수 있는 스킬이 된다', async () => {
    const catalog = await client.catalog();
    const card = catalog.cards.find((c) => c.skills.unique.length > 0)!;
    const uniqueId = card.skills.unique[0]!;
    const without = buildGoalProfile(goal('cm39', '2'), await goalData(goal('cm39', '2')))!;
    const g = { ...goal('cm39', '2'), runnerCardId: card.id };
    const data = await goalData(g);
    expect(data.runnerSkillIds).toContain(uniqueId);
    const p = buildGoalProfile(g, data)!;
    expect(valuationOf(without, uniqueId)?.obtainable).toBe(false);
    expect(valuationOf(p, uniqueId)).toMatchObject({ obtainable: true });
    expect(valuationOf(p, uniqueId)!.reasons).toContainEqual({ code: 'runner' });
  });
});

describe('목표 주자의 고유·진화가 요구하는 스킬(D117)', () => {
  /** 스틸 인 러브: 고유와 진화가 '충동'을 쓴 뒤에 발동한다 */
  const STILL = '109701';
  const URGE = '203781';
  const profile = async (g: Goal) => buildGoalProfile(g, await goalData(g))!;

  it('1월 챔미 선입 스틸 인 러브: 충동이 핵심이고 이유가 나온다', async () => {
    const p = await profile({ ...goal('cm40', '3'), runnerCardId: STILL });
    const v = valuationOf(p, URGE)!;
    expect(v.grade).toBe('core');
    expect(v.rank).toBe(1); // 핵심 표(상위 10개)에서 잘리지 않는다
    expect(v.reasons).toContainEqual({
      code: 'runner-trigger',
      skillIds: ['100971', '109701111', '109701211', '109701221'],
      kinds: ['unique', 'evolution'],
    });
    expect(p.skills.filter((s) => s.reasons.some((r) => r.code === 'runner-trigger'))).toEqual([v]);
  });

  it('공략이 있어도 핵심이고, 제외하면 그대로 제외된다', async () => {
    const g = { ...goal('cm40', '3'), runnerCardId: STILL };
    const data = await goalData(g);
    const guide = {
      guideKey: 'k',
      itemId: 'i',
      prioritizedSkillIds: ['200331', '200332'],
      prioritySource: 'guide' as const,
      accelMin: null,
    };
    expect(valuationOf(buildGoalProfile(g, { ...data, guide })!, URGE)!.grade).toBe('core');
    const excluded = { ...g, adjustments: { ...g.adjustments, excluded: [URGE] } };
    expect(valuationOf(buildGoalProfile(excluded, data)!, URGE)!.grade).toBe('none');
  });

  it('주자가 없거나 이 대회·각질에서 쓸 수 없으면 올리지 않는다', async () => {
    for (const g of [
      goal('cm40', '3'),
      { ...goal('cm40', '2'), runnerCardId: STILL }, // 충동은 선입만
      { ...goal('cm41', '3'), runnerCardId: STILL }, // 단거리: 요구하는 효과가 발동하지 않는다
    ]) {
      const v = valuationOf(await profile(g), URGE)!;
      expect(v.grade).not.toBe('core');
      expect(v.reasons.some((r) => r.code === 'runner-trigger')).toBe(false);
    }
  });
});

describe('보유 주자 추천 입력', () => {
  it('목표 대상 → 마장·거리, 공략 주자 id(11월 챔미 선행)', async () => {
    const base = await loadBase();
    expect(targetRace({ kind: 'competition', competitionId: 'cm39' }, base)).toEqual({
      ground: 1,
      distance: 2200,
    });
    expect(
      targetRace({ kind: 'race', courseKey: '10906', season: 0, weather: 0, condition: 0 }, base),
    ).toEqual({ ground: 1, distance: 2200 });
    expect(targetRace({ kind: 'competition', competitionId: 'nope' }, base)).toBeNull();
    const ids = await guideRunnerIds({
      target: { kind: 'competition', competitionId: 'cm39' },
      pace: '2',
    });
    expect(ids.length).toBeGreaterThan(0);
    expect(
      await guideRunnerIds({ target: { kind: 'competition', competitionId: 'cm43' }, pace: '2' }),
    ).toEqual([]);
    // 공략 주자는 적성이 같으면 앞
    const catalog = await client.catalog();
    const top = suggestRunners(
      catalog.cards,
      { ground: 1, distance: 2200, pace: '2', guideRunnerIds: ids },
      5,
    );
    expect(top).toHaveLength(5);
    expect(top[0]!.starsNeeded).not.toBeNull();
  });
});

describe('공략의 분류 참조(D256, D258)', () => {
  /** 회복이 넉넉한 cm39: 낮은 회복 스킬 둘을 공략이 직접 고르고 '힐 스킬'도 적은 경우 */
  it('목표 화면과 덱 화면이 같은 스킬로 펼치고, 얻을 수 없는 스킬은 넣지 않는다', async () => {
    for (const pace of ['1', '2', '3', '4'] as const) {
      const g = goal('cm39', pace);
      const [data, guides] = await Promise.all([goalData(g), goalGuides(goal('cm39', '2'))]);
      const first = buildGoalProfile(g, data)!;
      const low = first.skills
        .filter((s) => s.category === 'recovery' && s.rank != null)
        .slice(-2)
        .map((s) => ({ id: s.skillId, name: s.skillId }));
      expect(low).toHaveLength(2);
      const file = structuredClone(guides[0]!);
      file.runners = [];
      file.groups = [
        {
          ...file.groups[0]!,
          pace,
          priority: [
            ...low,
            { id: null, name: '힐 스킬', category: 'heal' },
            { id: null, name: '초반 가속', category: 'early-accel' },
          ],
        },
      ];
      const p = buildWithGuide(g, data, [file])!;
      const atGoal = guideTargetsFor([file], g, { profile: first })!.prioritizedSkillIds;
      // 덱·스킬 구입은 공략을 반영한 프로필을 넘긴다
      const atDeck = guideTargetsFor([file], g, { profile: p })!.prioritizedSkillIds;
      expect(atDeck).toEqual(atGoal);
      expect(atGoal.length).toBeGreaterThan(4);
      for (const id of atGoal) expect(valuationOf(p, id)!.obtainable, id).toBe(true);
    }
  });
});

describe('목표에 쓸 공략 고르기(Goal.guideKey)', () => {
  const at = async (over: Partial<Goal>) => {
    const g = { ...goal('cm40', '3'), ...over };
    return buildWithGuide(g, await goalData(g), await goalGuides(g))!;
  };
  it('고른 공략으로 순위와 기준 스태미나를 정하고, 프로필에 남겨 다른 기능이 따라 쓴다', async () => {
    const [none, youtube, gone] = await Promise.all([
      at({}),
      at({ guideKey: 'cm40/youtube' }),
      at({ guideKey: 'cm40/지워짐' }),
    ]);
    expect(none.guide?.guideKey).toBe('cm40/campaign');
    expect(none.goal).not.toHaveProperty('guideKey');
    expect(youtube.guide).toMatchObject({ guideKey: 'cm40/youtube', referenceStamina: 1300 });
    expect(youtube.goal.guideKey).toBe('cm40/youtube');
    // 자료에서 없어진 공략이면 기본으로 돌아간다
    expect(gone.guide).toEqual(none.guide);
  });
  it('공략을 바꿔도 사용자가 정한 필수·제외·가중치는 그대로다', async () => {
    const adjustments = { required: ['201592'], excluded: ['203322'], weights: { '200362': 2 } };
    const p = await at({ guideKey: 'cm40/youtube', adjustments });
    expect(p.adjustments).toEqual(adjustments);
    expect(valuationOf(p, '203322')!.grade).toBe('none');
  });
});

it('회복 스킬에 다른 효과가 더해져도 회복으로 남는다(D361)', async () => {
  const { skills } = buildGoalProfile(goal('cm40', '3'), await goalData(goal('cm40', '3')))!;
  const category = new Map(skills.map((s) => [s.skillId, s.category]));
  // 강철 같은 의지, 방패막이, 혜안, 상황 파악, 위기 앞의 저력, U=ma2, 억수로 귀엽데이♪마린 다이브
  for (const id of ['200441', '200442', '200691', '200662', '200761', '100321', '110011'])
    expect(category.get(id), id).toBe('recovery');
  // 속도가 주된 스킬: 영리청징, 기염만장, 멋들어진 달인의 솜씨
  for (const id of ['203141', '202091', '103401221']) expect(category.get(id), id).toBe('speed');
});

it('한국 이름이 없는 스킬은 핵심에 들지 않고, 자리도 차지하지 않는다(D361)', async () => {
  const { index } = await loadBase();
  for (const pace of ['1', '3', '4'] as const) {
    const g = goal('cm43', pace);
    const data = await goalData(g);
    const core = buildGoalProfile(g, data)!.skills.filter((s) => s.grade === 'core');
    // 상위 15개를 이름이 있는 스킬로만 채운다(대회 추천 스킬이 더해질 수 있다)
    expect(core.length).toBeGreaterThanOrEqual(15);
    expect(core.filter((s) => !index.byId(s.skillId)!.localized)).toEqual([]);
  }
  // 직접 필수로 정하면 그대로 필수
  const g = goal('cm43', '4');
  g.adjustments.required = ['204741'];
  expect(valuationOf(buildGoalProfile(g, await goalData(g))!, '204741')!.grade).toBe('required');
});

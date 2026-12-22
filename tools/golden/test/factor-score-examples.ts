/** 목표 적합 점수 예시(factor-score.test.ts·리포트 공용). cm39(한신 잔디 2200, 확정) 선행 목표와 가상 개체 다섯 */
import { buildGoalProfile } from '@uma/domain/goal';
import {
  buildFactorCatalog,
  classifyFactor,
  factorContextFromProfile,
  goalScore,
} from '@uma/domain/factors';
import { guideTargetsFor } from '@uma/domain/guides';
import type { Course, GuideFile, GuidesManifest, MarginsFile } from '@uma/schema/data';
import type { FactorStars } from '@uma/schema/factors';
import type { GoalPace } from '@uma/schema/goal';
import { competitionGoal, competitions, details, index, skillsFile } from './goals.ts';
import { factorFiles, readJson } from './load.ts';

const catalog = buildFactorCatalog({ skills: skillsFile.items, ...factorFiles() });
const goal = competitionGoal('cm39', '2');
const goalData = {
  skills: index.all,
  details,
  competitions,
  course: readJson<{ course: Course }>('packages/data/generated/courses/10906.json').course,
  margins: readJson<MarginsFile>('fixtures/golden/margins-10906-legacy.json'),
};
export const profile = buildGoalProfile(goal, goalData)!;
export const PACES: GoalPace[] = ['escape', '1', '2', '3', '4'];
export const PACE_LABEL: Record<GoalPace, string> = {
  escape: '대도주',
  '1': '도주',
  '2': '선행',
  '3': '선입',
  '4': '추입',
};
/** 1200 초과분을 절반으로 본 값(레이스 보정 스탯, domain/goal STAMINA_SOFT_CAP과 같은 규칙) */
const softCap = (v: number | null) => (v == null || v <= 1200 ? v : 1200 + (v - 1200) / 2);
const ctx = factorContextFromProfile(profile);

// 흰 인자로 쓸 수 있는(사전에 있는 흰 스킬 인자) 목표 스킬: 가치 순 / 발동 불가
const whiteBy = (pred: (score: number, suitable: boolean) => boolean) =>
  profile.skills
    .filter((v) => pred(v.score, v.suitable))
    .map((v) => index.byId(v.skillId)!)
    .filter((s) => s && catalog.get(s.name)?.category === 'skill')
    .map((s) => s.name);
export const topWhite = whiteBy((s, ok) => ok && s > 0);
const badWhite = whiteBy((_, ok) => !ok);
const topUnique = profile.skills
  .filter((v) => v.suitable && v.obtainable)
  .map((v) => index.byId(v.skillId)!)
  .filter((s) => s?.inherited && catalog.get(s.name)?.category === 'unique')
  .map((s) => s.name);

type Spec = [string, string, [string, number][]];
export const specs: Spec[] = [
  [
    '균형형',
    '청3 + 맞는 적2 + 고유2 + 상위 흰 3종 2★',
    [
      ['스피드', 3],
      ['중거리', 2],
      [topUnique[0]!, 2],
      ...topWhite.slice(0, 3).map((n): [string, number] => [n, 2]),
    ],
  ],
  [
    '스킬 몰빵',
    '청1(근성) + 안 맞는 적3(더트) + 상위 흰 8종 3★',
    [['근성', 1], ['더트', 3], ...topWhite.slice(0, 8).map((n): [string, number] => [n, 3])],
  ],
  [
    '적성만',
    '청3(스태미나) + 맞는 적3(잔디)',
    [
      ['스태미나', 3],
      ['잔디', 3],
    ],
  ],
  [
    '엉뚱',
    '청1(지능) + 안 맞는 적3(장거리) + 발동 불가 흰 4종 3★',
    [['지능', 1], ['장거리', 3], ...badWhite.slice(0, 4).map((n): [string, number] => [n, 3])],
  ],
  [
    '고급 부모',
    '청3 + 맞는 적3 + 고유3 + 상위 흰 5종 3★',
    [
      ['스피드', 3],
      ['중거리', 3],
      [topUnique[0]!, 3],
      ...topWhite.slice(0, 5).map((n): [string, number] => [n, 3]),
    ],
  ],
];

export type Options = Parameters<typeof goalScore>[3];
const classify = (factors: [string, number][], c = ctx) =>
  factors.map(([n, s], i) =>
    classifyFactor(
      { id: `${i}`, name: n, stars: s as FactorStars, reviewed: true, sources: ['예시'] },
      catalog,
      c,
    ),
  );
export const scoreOf = (factors: [string, number][], options?: Options) =>
  goalScore(classify(factors), profile, catalog, options);
export const results = specs.map(([name, desc, factors]) => ({
  name,
  desc,
  factors,
  score: scoreOf(factors),
}));
/** 사용자 검토 전 값(45/25/15/15, 스킬 기준 상위 4개) — 변경 전후 비교용 */
export const BEFORE: Options = {
  weights: { skills: 45, aptitude: 25, stats: 15, unique: 15 },
  tuning: { skillTopN: 4 },
};
/** 각질별 목표·공략 값과 예시 개체 점수(코스 추정 / 공략 / 공략 1200 초과 절반) */
export const scoreByPace = () => {
  /** 실제 CM39 공략(T08 GuideFile v3, 생성 데이터) */
  const cm39Guides = readJson<GuidesManifest>('packages/data/generated/guides/manifest.json')
    .items.filter((i) => i.eventId === 'cm39')
    .map((i) => readJson<GuideFile>(`packages/data/generated/${i.file}`));

  return PACES.map((pace) => {
    const p = buildGoalProfile({ ...goal, pace }, goalData)!;
    const c = factorContextFromProfile(p);
    const t = guideTargetsFor(cm39Guides, p.goal);
    const stats = t?.stats ?? null;
    const capped = stats
      ? (Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, softCap(v)])) as typeof stats)
      : null;
    const sc = (factors: [string, number][], guideStats: typeof stats) =>
      goalScore(classify(factors, c), p, catalog, { guideStats });
    return {
      pace,
      stats,
      rows: specs.map(([name, , factors]) => ({
        name,
        course: sc(factors, null),
        guide: sc(factors, stats),
        capped: sc(factors, capped),
      })),
    };
  });
};
/** 흰 스킬만 상위 k종 3★인 개체의 스킬 점수 */
export const whiteOnly = (k: number, options?: Options) =>
  scoreOf(
    topWhite.slice(0, k).map((n): [string, number] => [n, 3]),
    options,
  ).parts.skills.points;

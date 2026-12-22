/**
 * 균형 규칙(GOAL-04): 프리셋과 평가 함수.
 * 소비처: 가계도 목적 함수(PLN), 인자작 덱 카드 점수(DECK), 인자 평가 상한(FAC), 구입장 제약(SPB).
 */
import type {
  AptitudeTarget,
  BalanceRule,
  CourseAnalysis,
  GoalProfile,
  RecoveryEstimate,
  SkillCategory,
} from '@uma/schema/goal';
import type { Pace } from '../race/index.ts';

// 적성·인자 보정 공식은 domain/grades가 단일 출처(T09)
import { GRADE_A, boostFromStars, startGrade } from '../grades/index.ts';
export { GRADE_A, boostFromStars };

/** 인자로 올린 적성(인자로는 A까지, 이미 A 이상이면 그대로) */
export const aptitudeWithFactors = (grade: number, stars: number): number =>
  startGrade(grade, stars);

/**
 * 거리·각질 프리셋.
 * - 회복: 필요 회복량 추정치(0.5% 단위 올림), 필요 없으면 꺼 둔다
 * - 종반 가속: 단거리·마일 2개, 중·장거리 1개
 * - 체감: 속도 분야는 4개(단거리 3개)부터, 포지션은 2개부터 추가 가치가 줄어든다
 * - 적성: 마장·거리·각질 A 이상
 */
export function defaultBalanceRules(
  course: Pick<CourseAnalysis, 'distanceType'>,
  _pace: Pace,
  recovery: Pick<RecoveryEstimate, 'requiredPct'>,
  /** 공략 값: accelMin이 있으면 종반 가속 최소 개수로 쓴다 */
  guide: { accelMin?: number | null } = {},
): BalanceRule[] {
  const short = course.distanceType === 'short' || course.distanceType === 'mile';
  const accelMin = guide.accelMin ?? (short ? 2 : 1);
  const minPct = Math.ceil(recovery.requiredPct * 2) / 2;
  return [
    { kind: 'recovery', id: 'recovery', enabled: minPct > 0, minPct },
    {
      kind: 'acceleration',
      id: 'acceleration',
      enabled: true,
      minCount: Math.min(5, Math.max(0, Math.round(accelMin))),
    },
    {
      kind: 'diminishing',
      id: 'speed-cap',
      enabled: true,
      category: 'speed',
      softCap: course.distanceType === 'short' ? 3 : 4,
      decay: 0.7,
    },
    {
      kind: 'diminishing',
      id: 'position-cap',
      enabled: true,
      category: 'position',
      softCap: 2,
      decay: 0.5,
    },
    { kind: 'aptitude', id: 'aptitude-ground', enabled: true, target: 'ground', minGrade: GRADE_A },
    {
      kind: 'aptitude',
      id: 'aptitude-distance',
      enabled: true,
      target: 'distance',
      minGrade: GRADE_A,
    },
    { kind: 'aptitude', id: 'aptitude-style', enabled: true, target: 'style', minGrade: GRADE_A },
  ];
}

export interface BalanceInput {
  /** 고른 스킬(또는 흰 인자의 스킬) id */
  skillIds?: readonly string[];
  /** 현재 적성 등급(1~8). 목표 마장·거리·각질 기준 */
  aptitudes?: Partial<Record<AptitudeTarget, number>>;
  /** 적인자 별 합계(목표 마장·거리·각질 기준) */
  factorStars?: Partial<Record<AptitudeTarget, number>>;
}

export type RuleStatus = 'pass' | 'fail' | 'skip';

export interface RuleResult {
  ruleId: string;
  kind: BalanceRule['kind'];
  status: RuleStatus;
  /** 실제 값: 회복 %, 가속 개수, 분야 스킬 수, 적성 등급 */
  actual: number;
  /** 기준 값 */
  required: number;
  /** 규칙에 들어간 스킬 */
  skills: readonly string[];
}

export interface BalanceResult {
  /** 켜진 규칙 중 fail이 없음 */
  ok: boolean;
  rules: readonly RuleResult[];
  /**
   * 체감을 적용한 점수 합(score 기준). 후보끼리 비교·정렬하는 목적 함수 값이다.
   * 마신차는 스킬별 참고값이라 합해도 실제 이득 마신이 아니다(MarginsFile "합산 금지") — 화면에 "N마신"으로 보이지 않는다.
   */
  value: number;
  /** 체감 전 점수 합(같은 주의) */
  rawValue: number;
}

type ProfileLike = Pick<GoalProfile, 'skills' | 'index' | 'balance'>;

/**
 * 균형 규칙 평가. 스킬 목록(구입 후보·덱이 주는 스킬·흰 인자)과 적성·적인자를 받아
 * 규칙별 통과 여부와 체감 적용 가치를 돌려준다. 모르는 스킬 id는 무시한다.
 */
export function evaluateBalance(
  input: BalanceInput,
  profile: ProfileLike,
  rules: readonly BalanceRule[] = profile.balance,
): BalanceResult {
  const skills = [...new Set(input.skillIds ?? [])]
    .map((id) => profile.skills[profile.index[id] ?? -1])
    .filter((s): s is ProfileLike['skills'][number] => s != null && s.suitable);
  const results: RuleResult[] = [];
  const caps = new Map<SkillCategory, { softCap: number; decay: number }>();
  for (const rule of rules) {
    if (rule.kind === 'diminishing' && rule.enabled)
      caps.set(rule.category, { softCap: rule.softCap, decay: rule.decay });
  }
  for (const rule of rules) {
    if (!rule.enabled) {
      results.push({
        ruleId: rule.id,
        kind: rule.kind,
        status: 'skip',
        actual: 0,
        required: 0,
        skills: [],
      });
      continue;
    }
    switch (rule.kind) {
      case 'recovery': {
        // 온존 판정 뒤에 발동하는 회복은 온존을 막지 못해 기준에 넣지 않는다. 판정 구간 안 회복은
        // 2초마다 하는 재판정 일부를 막을 수 있어 넣는다(T13 구입장과 같은 기준, 결정 기록 참고)
        const heal = skills.filter((s) => s.recoveryPct > 0 && s.recoveryTiming !== 'after');
        const actual = round1(heal.reduce((n, s) => n + s.recoveryPct, 0));
        results.push({
          ruleId: rule.id,
          kind: rule.kind,
          status: input.skillIds ? (actual >= rule.minPct ? 'pass' : 'fail') : 'skip',
          actual,
          required: rule.minPct,
          skills: heal.map((s) => s.skillId),
        });
        break;
      }
      case 'acceleration': {
        const acc = skills.filter((s) => s.lateAccel);
        results.push({
          ruleId: rule.id,
          kind: rule.kind,
          status: input.skillIds ? (acc.length >= rule.minCount ? 'pass' : 'fail') : 'skip',
          actual: acc.length,
          required: rule.minCount,
          skills: acc.map((s) => s.skillId),
        });
        break;
      }
      case 'diminishing': {
        const same = skills.filter((s) => s.category === rule.category);
        results.push({
          ruleId: rule.id,
          kind: rule.kind,
          // 체감은 막는 규칙이 아니라 가치 계산 규칙이다(넘어도 fail 아님)
          status: input.skillIds ? 'pass' : 'skip',
          actual: same.length,
          required: rule.softCap,
          skills: same.map((s) => s.skillId),
        });
        break;
      }
      case 'aptitude': {
        const grade = input.aptitudes?.[rule.target];
        if (grade == null) {
          results.push({
            ruleId: rule.id,
            kind: rule.kind,
            status: 'skip',
            actual: 0,
            required: rule.minGrade,
            skills: [],
          });
          break;
        }
        const actual = aptitudeWithFactors(grade, input.factorStars?.[rule.target] ?? 0);
        results.push({
          ruleId: rule.id,
          kind: rule.kind,
          status: actual >= rule.minGrade ? 'pass' : 'fail',
          actual,
          required: rule.minGrade,
          skills: [],
        });
        break;
      }
    }
  }
  const rawValue = skills.reduce((n, s) => n + s.score, 0);
  return {
    ok: results.every((r) => r.status !== 'fail'),
    rules: results,
    value: round4(diminishedValue(skills, caps)),
    rawValue: round4(rawValue),
  };
}

/** 분야별로 가치 큰 순으로 놓고, softCap을 넘는 k번째부터 decay^k를 곱한다 */
function diminishedValue(
  skills: readonly { category: SkillCategory; score: number }[],
  caps: ReadonlyMap<SkillCategory, { softCap: number; decay: number }>,
): number {
  const byCat = new Map<SkillCategory, number[]>();
  for (const s of skills) {
    const l = byCat.get(s.category);
    if (l) l.push(s.score);
    else byCat.set(s.category, [s.score]);
  }
  let total = 0;
  for (const [cat, scores] of byCat) {
    const cap = caps.get(cat);
    scores.sort((a, b) => b - a);
    scores.forEach((v, i) => {
      const over = cap ? i - cap.softCap + 1 : 0;
      total += over > 0 ? v * cap!.decay ** over : v;
    });
  }
  return total;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const round4 = (n: number) => Math.round(n * 10000) / 10000;

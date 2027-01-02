/**
 * 화면용 계산(순수 함수): 목표 프로필 + 설정 → 탐색 입력(주자·대회·적인자·목표 스킬·후보).
 */
import type { CardView } from '@uma/data';
import { GRADE_A, type AptitudeKey } from '@uma/domain/grades';
import {
  raceTypes,
  type Draft,
  type IndividualSource,
  type LineageRace,
  type RentalRecord,
} from '@uma/domain/lineage';
import {
  OBJECTIVE_PRESETS,
  resolveRequired,
  type InheritedChoice,
  type ObjectiveWeights,
  type RequiredGroup,
  type TargetSkill,
} from '@uma/domain/lineage-search';
import type { LineageFailure } from '@uma/domain/lineage';
import type { GoalProfile } from '@uma/schema/goal';
import type { PlannerRequest } from '@uma/workers/planner';
import type { PlannerSettings, PlannerState } from './store.ts';

export const DEFAULT_RACE: LineageRace = { surface: 'turf', distance: 2400, pace: '2' };

/** 목표 프로필의 대회 → 가계도 대회 조건 */
export function raceFromProfile(profile: GoalProfile | null): LineageRace | null {
  if (!profile) return null;
  return {
    surface: profile.race.ground === 2 ? 'dirt' : 'turf',
    distance: Math.max(1000, Math.min(4000, profile.race.distance)),
    pace: profile.goal.pace,
  };
}

/** 비어 있는 #0에 목표(또는 설정)의 주자를 넣은 초안 */
export const withRunner = (draft: PlannerState['draft'], runnerId: string | undefined) =>
  runnerId && !draft[0]?.cardId
    ? draft.map((n) => (n.index === 0 ? { ...n, cardId: runnerId } : n))
    : draft;

/** 남길 적인자 자동: 주자가 A가 아닌 첫 대회 종류(없으면 거리) */
export function autoOutput(runner: CardView | null, race: LineageRace): AptitudeKey {
  const types = raceTypes(race);
  return (runner && types.find((t) => runner.aptitudes[t] < GRADE_A)) || types[1];
}

/**
 * 목표 스킬: 목표 프로필의 필수·핵심·있으면 좋음(점수 > 0, 점수 순) 중 가계도로 물려줄 수 있는 것 상위 12개.
 * 계승 고유기(녹인자, 그 의상을 붙인다)와 흰 인자가 되는 스킬만 센다(금색·고유 원본은 인자가 없다).
 */
export function targetSkills(
  profile: GoalProfile | null,
  inherited: readonly InheritedChoice[],
  meta: { name: (id: string) => string; factorEligible: (id: string) => boolean },
  limit = 12,
): TargetSkill[] {
  if (!profile) return [];
  const byId = new Map(inherited.map((s) => [s.id, s]));
  return profile.skills
    .filter(
      (s) =>
        s.grade !== 'none' &&
        s.score > 0 &&
        (byId.has(s.skillId) || meta.factorEligible(s.skillId)),
    )
    .slice(0, limit)
    .map((s) => {
      const inh = byId.get(s.skillId);
      return {
        id: s.skillId,
        name: meta.name(s.skillId),
        value: s.score,
        ...(inh ? { cards: inh.cards } : {}),
      };
    });
}

/** 프리셋 가중치. 직접 조정은 스킬·적인자·새 육성만(상성은 확률 배율로 들어가고 동점일 때만 순서를 가린다) */
export const weightsOf = (s: PlannerSettings): ObjectiveWeights =>
  s.preset === 'custom' ? { ...s.weights, affinity: 0 } : OBJECTIVE_PRESETS[s.preset];

export interface ResolvedInputs {
  runner: CardView | null;
  race: LineageRace;
  output: AptitudeKey;
  targets: TargetSkill[];
  required: RequiredGroup[];
  requiredError: LineageFailure | null;
  rental: RentalRecord | null;
}

export function resolveInputs(
  state: PlannerState,
  ctx: {
    profile: GoalProfile | null;
    card: (id: string) => CardView | undefined;
    inherited: readonly InheritedChoice[];
    hasCard: (id: string) => boolean;
    skillName: (id: string) => string;
    factorEligible: (id: string) => boolean;
  },
): ResolvedInputs {
  const s = state.settings;
  // 트리 #0 > 고급 설정 > 목표의 주자
  const runnerId =
    state.draft.find((n) => n.index === 0)?.cardId ||
    s.runnerId ||
    ctx.profile?.goal.runnerCardId ||
    null;
  const runner = runnerId ? (ctx.card(runnerId) ?? null) : null;
  const race = s.race ?? raceFromProfile(ctx.profile) ?? DEFAULT_RACE;
  const req = resolveRequired(s.required, s.pins, ctx.inherited, ctx.hasCard);
  const rental = s.rentalId
    ? (state.rentals.find((r) => r.id === s.rentalId)?.record ?? null)
    : null;
  return {
    runner,
    race,
    output: s.output && raceTypes(race).includes(s.output) ? s.output : autoOutput(runner, race),
    targets: targetSkills(ctx.profile, ctx.inherited, {
      name: ctx.skillName,
      factorEligible: ctx.factorEligible,
    }),
    required: 'groups' in req ? req.groups : [],
    requiredError: 'error' in req ? req.error : null,
    rental,
  };
}

/**
 * 고를 실제 개체: '계승 전용 개체만'을 켰으면 표시한 것과 사용자가 트리에 고정한 것만(B12).
 * 고정한 개체를 빼면 고정을 지킬 수 없어 설계가 실패한다
 */
export function candidateIndividuals(
  individuals: readonly IndividualSource[],
  state: Pick<PlannerState, 'settings' | 'draft'>,
  isInheritOnly: (id: string) => boolean,
): readonly IndividualSource[] {
  if (!state.settings.inheritOnlyOnly) return individuals;
  const pinned = new Set(state.draft.map((n) => n.mode !== 'auto' && n.individualId));
  return individuals.filter((x) => isInheritOnly(x.id) || pinned.has(x.id));
}

/** Worker 요청(직렬화 가능) */
export function buildRequest(
  inputs: ResolvedInputs,
  state: PlannerState,
  owned: readonly string[],
  individuals: readonly IndividualSource[],
): PlannerRequest | null {
  if (!inputs.runner) return null;
  const w = weightsOf(state.settings);
  const affinityOnly = w.skill === 0 && w.red === 0 && w.newTraining === 0 && w.affinity === 1;
  return {
    runnerId: inputs.runner.id,
    owned,
    race: inputs.race,
    output: inputs.output,
    required: inputs.required,
    rental: inputs.rental,
    draft: state.draft as Draft,
    individuals: state.settings.useIndividuals ? individuals : [],
    objective: affinityOnly ? null : { weights: w, targets: inputs.targets },
  };
}

/** 탐색 입력 서명(입력이 바뀌면 결과를 버린다) */
export const requestSignature = (r: PlannerRequest | null) => (r ? JSON.stringify(r) : '');
/** 트리를 뺀 설계 조건의 서명. 끝난 결과는 트리에 반영되므로 트리는 따로 견준다(`treeShows`) */
export const conditionSignature = (r: PlannerRequest | null) =>
  r ? JSON.stringify({ ...r, draft: [] }) : '';

/** 부모·조부모 6칸 가운데 빈 칸 수. 실제 개체의 윗세대처럼 채우지 않는 칸은 세지 않는다 */
export const emptySlots = (draft: PlannerState['draft'], hidden: ReadonlySet<number>) =>
  draft.filter((n) => n.index >= 1 && n.index <= 6 && !n.cardId && !hidden.has(n.index)).length;

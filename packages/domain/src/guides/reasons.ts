/**
 * 공략 스킬의 이유와 근거(GDE-05). 공략 순위와 목표 프로필이 이미 계산한 값(분류, 발동 구간, 회복 시점,
 * 주자의 고유·진화에 필요한지)만 말한다. 말할 근거가 없으면 null이고, 원문에 없는 이유를 지어내지 않는다.
 */
import type { Competition, Course, GuideFile, SkillDetail } from '@uma/schema/data';
import type {
  CourseAnalysis,
  Goal,
  GoalProfile,
  SkillCategory,
  SkillValuation,
  Span,
} from '@uma/schema/goal';
import {
  buildGoalProfile,
  intersectSpans,
  mergeSpans,
  spanLength,
  type GoalSkill,
} from '../goal/index.ts';
import type { GuideItem } from './items.ts';

/** 이유 한 줄의 최대 글자 수(공백 포함). 버블에서 한 번에 읽히는 길이다 */
export const REASON_MAX = 40;

const KIND: Record<SkillCategory, string | null> = {
  speed: '속도 스킬이에요',
  acceleration: '가속 스킬이에요',
  recovery: '회복 스킬이에요',
  position: '포지션 스킬이에요',
  stat: '스탯을 올리는 스킬이에요',
  debuff: '다른 주자를 방해하는 스킬이에요',
  other: null,
};

/** 초반·중반·종반. 마지막 구간(3)은 종반에 넣는다 */
const PHASE_NAMES = ['초반', '중반', '종반', '종반'];

/**
 * 발동 구간 → 코스 위 자리. 코스 전체면 null: 위치 조건이 없는 것인지 계산이 읽지 못한 조건인지 알 수 없어
 * 자리를 말하지 않는다
 */
function placeOf(zones: readonly Span[], course: CourseAnalysis): string | null {
  const total = spanLength(zones);
  if (total === 0 || total >= course.distance - 1) return null;
  if (course.lastStraight && spanLength(intersectSpans(zones, [course.lastStraight])) >= total - 1)
    return '최종 직선';
  const names = new Set(
    course.phases
      .filter((p) => spanLength(intersectSpans(zones, [p])) >= 1)
      .map((p) => PHASE_NAMES[p.id]!),
  );
  return names.size > 2 ? '여러 곳' : [...names].join('과 ');
}

const meters = (zones: readonly Span[]) => {
  const spans = mergeSpans(zones);
  return spans.length === 1 ? `(${Math.round(spans[0]!.start)}~${Math.round(spans[0]!.end)}m)` : '';
};

/** 계산에서 나온 이유. 자세한 것부터 */
function computedReasons(v: SkillValuation, course: CourseAnalysis): string[] {
  const trigger = v.reasons.find((r) => r.code === 'runner-trigger');
  if (trigger) {
    const names = trigger.kinds.map((k) => (k === 'unique' ? '고유' : '진화')).join('와 ');
    return [`이 주자의 ${names} 스킬이 발동하려면 필요해요`];
  }
  if (v.category === 'recovery' && v.recoveryTiming && v.recoveryPct > 0) {
    const pct = `HP를 ${v.recoveryPct}%`;
    return [
      {
        before: `지구력 온존 판정 전에 ${pct} 회복해요`,
        inside: `지구력 온존 판정 중에 ${pct} 회복할 수 있어요`,
        after: `지구력 온존 판정 뒤에 ${pct} 회복해요`,
      }[v.recoveryTiming],
    ];
  }
  // 가속도 함께 주는 속도 스킬은 분류가 속도 하나라, 공략이 가속기로 고른 이유가 빠진다
  const kind = v.lateAccel && v.category === 'speed' ? '속도와 가속 스킬이에요' : KIND[v.category];
  if (!kind) return [];
  const place = placeOf(v.zones, course);
  if (!place) return [kind];
  const at = place === '여러 곳' ? '에서' : '에';
  return [
    `이 코스 ${place}${meters(v.zones)}${at} 발동하는 ${kind}`,
    `이 코스 ${place}${at} 발동하는 ${kind}`,
  ];
}

export interface SkillReasonInput {
  /** 공략이 정한 우선순위(1부터). 순위를 따로 보여 주는 목록이거나 공략이 순서를 정하지 않았으면 null */
  rank: number | null;
  /** 이 공략의 대회·각질·주자로 계산한 값. 없으면 순위만 말한다 */
  valuation?: SkillValuation | null;
  course?: CourseAnalysis | null;
}

/** 스킬의 이유 한 줄(REASON_MAX자까지). 근거가 없으면 null */
export function skillReason({ rank, valuation, course }: SkillReasonInput): string | null {
  const ranked = rank != null ? `공략 ${rank}위예요` : null;
  // 앱 계산과 어긋나는 스킬은 skillConflict가 알린다. 발동하지 않는 스킬의 효과를 이유로 말하지 않는다
  const computed =
    valuation && course && !skillConflict(valuation) ? computedReasons(valuation, course) : [];
  const lines = [
    ...(ranked ? computed.map((c) => `${ranked}. ${c}`) : []),
    ...computed,
    ...(ranked ? [ranked] : []),
  ];
  return lines.find((l) => l.length <= REASON_MAX) ?? null;
}

/**
 * 공략의 추천과 앱의 판정이 어긋나는 이유.
 * banned = 대회 금지, mismatch = 거리·마장·각질 등 대회 조건이 맞지 않음, no-zone = 이 코스에 발동할 구간이 없음
 */
export type SkillConflict = 'banned' | 'mismatch' | 'no-zone';

export function skillConflict(v: SkillValuation): SkillConflict | null {
  if (v.judgement.verdict === 'banned') return 'banned';
  if (v.judgement.verdict === 'ng') return 'mismatch';
  return spanLength(v.zones) > 0 ? null : 'no-zone';
}

/** 공략이 정한 스킬 순위(id → 1부터). 공략에 우선순위가 없으면 빈 목록(목록 순서를 순위로 말하지 않는다) */
export function guideRanks(item: GuideItem): ReadonlyMap<string, number> {
  const list = item.runner?.priority.length ? item.runner.priority : item.group.priority;
  const out = new Map<string, number>();
  list.forEach((s, i) => {
    if (s.id != null && !out.has(s.id)) out.set(s.id, i + 1);
  });
  return out;
}

export interface GuideProfileData {
  skills: readonly GoalSkill[];
  details: ReadonlyMap<string, Pick<SkillDetail, 'groups'>>;
  competitions: readonly Competition[];
  /** 대회 코스. 없으면 계산하지 않는다(거리 비율 추정으로 구간을 말하지 않는다) */
  course: Course | null;
  /** 공략 주자 카드의 고유·진화 스킬 id */
  runnerSkillIds: readonly string[];
}

/**
 * 공략 칸의 대회·각질·주자로 만든 목표 프로필. 지금 목표와 상관없이 그 공략의 코스로 판정한다.
 * 공략에 나온 스킬과 주자의 고유·진화만 계산해서 가볍다. 대신 순위와 등급은 쓰지 않는다.
 */
export function guideProfile(item: GuideItem, data: GuideProfileData): GoalProfile | null {
  if (!data.course) return null;
  const { group, runner } = item;
  const ids = new Set(data.runnerSkillIds);
  for (const list of [
    group.required,
    group.recommended,
    group.conditional,
    group.parentSkills,
    group.priority,
    runner?.priority ?? [],
  ])
    for (const s of list) if (s.id != null) ids.add(s.id);
  const goal: Goal = {
    id: item.id,
    name: item.id.slice(0, 40),
    target: { kind: 'competition', competitionId: item.guide.eventId },
    pace: group.pace,
    runnerCardId: runner?.cardId ?? null,
    adjustments: { required: [], excluded: [], weights: {} },
    balance: null,
    valuator: 'heuristic',
    createdAt: '',
    updatedAt: '',
  };
  return buildGoalProfile(goal, {
    skills: data.skills.filter((s) => ids.has(s.id)),
    details: data.details,
    competitions: data.competitions,
    course: data.course,
    margins: null,
    runnerSkillIds: data.runnerSkillIds,
  });
}

export interface GuideEvidence {
  /** 공략이 출처로 단 글의 수(주소가 같으면 한 번) */
  articles: number;
  /** 공략이 기준으로 한 서버. 모르면 null */
  server: 'jp' | 'kr' | null;
  checkedAt: string | null;
}

/** 공략의 근거: 참고한 글의 수, 기준 서버, 확인한 날짜 */
export function guideEvidence(guide: GuideFile): GuideEvidence {
  const presets = [...guide.groups, ...guide.runners].flatMap((x) => x.presets);
  const urls = [
    ...guide.links.map((l) => l.url),
    ...guide.groups.map((g) => g.source),
    ...guide.runners.map((r) => r.conditionSource),
    ...presets.map((p) => p.source),
  ];
  return {
    articles: new Set(urls.filter(Boolean)).size,
    server: guide.sourceServer ?? null,
    checkedAt: guide.checkedAt,
  };
}

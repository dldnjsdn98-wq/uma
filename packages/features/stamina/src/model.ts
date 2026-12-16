/** 입력 폼 ↔ domain 계산 입력(순수 함수) */
import type { Pace } from '@uma/domain/race';
import type { StaminaInput } from '@uma/domain/goal';
import type { Course, CoursesIndex } from '@uma/schema/data';
import type { GoalProfile } from '@uma/schema/goal';
import type { StaminaForm } from './store.ts';

/** 코스 데이터의 경사(만분율)를 %로 */
export function toStaminaInput(form: StaminaForm, course: Course): StaminaInput {
  return {
    course: {
      distance: course.length,
      ground: course.terrain,
      statThresholds: course.statThresholds,
      slopes: course.slopes.map((s) => ({ start: s.start, end: s.end, grade: s.slope / 10000 })),
    },
    condition: form.condition,
    pace: (form.pace === 'escape' ? 'escape' : Number(form.pace)) as Pace,
    stats: form.stats,
    bonus: form.bonus,
    aptitude: form.aptitude,
    mood: form.mood,
    recoveries: form.recoveries,
    debuffs: form.debuffs,
    positionKeep: form.positionKeep,
    downhill: form.downhill,
    temptation: form.temptation,
    mode: form.mode,
  };
}

/**
 * 현재 목표로 채우기: 코스·대회·마장·각질·온존 모드, 스태미나·근성은 목표의 기준 스탯
 * (공략 목표 스탯 → 온존 컷 → 거리 프리셋). 다른 스탯·적성·회복 개수는 그대로 둔다.
 * courseFilled = 목표 코스를 특정해 채웠는지(아니면 거리·마장은 이전 코스 그대로).
 */
export function formFromGoal(
  form: StaminaForm,
  profile: GoalProfile,
): { form: StaminaForm; courseFilled: boolean } {
  const c = profile.race.condition;
  // 직접 입력 목표처럼 코스 데이터를 특정하지 못하면 코스는 그대로 두고 알린다
  const courseFilled = profile.course.courseKey != null;
  const next: StaminaForm = {
    ...form,
    courseKey: profile.course.courseKey ?? form.courseKey,
    competitionId: profile.race.competitionId,
    condition: c === 1 || c === 2 || c === 3 || c === 4 ? c : form.condition,
    pace: profile.goal.pace,
    stats: {
      ...form.stats,
      stamina: clamp(profile.recovery.referenceStamina),
      guts: clamp(profile.recovery.referenceGuts),
    },
    mode: profile.recovery.conserveMode ?? 'normal',
  };
  return { form: next, courseFilled };
}

const clamp = (n: number) => Math.min(2500, Math.max(1, Math.round(n)));

/** 개수 표 바꾸기(0이면 지운다) */
export function setCount(
  counts: Readonly<Record<string, number>>,
  rate: number,
  n: number,
): Record<string, number> {
  const next = { ...counts };
  const v = Math.max(0, Math.min(20, Math.round(n)));
  if (v === 0) delete next[String(rate)];
  else next[String(rate)] = v;
  return next;
}

/** 합계(최대 HP %) */
export function totalRate(counts: Readonly<Record<string, number>>): number {
  return Math.round(Object.entries(counts).reduce((n, [r, c]) => n + Number(r) * c, 0) * 100) / 100;
}

const INOUT: Record<number, string> = { 2: '내', 3: '외', 4: '외→내' };

/** "도쿄 잔디 2400m", "한신 잔디 2200m 내" */
export function courseLabel(
  item: CoursesIndex['items'][number],
  tracks: ReadonlyMap<string, string>,
  grounds: Readonly<Record<number, string>>,
): string {
  const inout = INOUT[item.inout];
  return `${tracks.get(item.trackId) ?? item.trackId} ${grounds[item.terrain] ?? ''} ${item.length}m${inout ? ` ${inout}` : ''}`;
}

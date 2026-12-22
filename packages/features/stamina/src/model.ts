/** 입력 폼 ↔ domain 계산 입력(순수 함수) */
import type { Pace } from '@uma/domain/race';
import type { StaminaInput } from '@uma/domain/goal';
import type { Course, CoursesIndex } from '@uma/schema/data';
import type { GoalProfile } from '@uma/schema/goal';
import { m } from './messages.ts';
import { DEFAULT_FORM, type StaminaForm } from './store.ts';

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

/** 목표에서 가져오는 레이스 값: 코스·대회·마장·각질 */
function raceFields(form: StaminaForm, profile: GoalProfile) {
  const c = profile.race.condition;
  return {
    courseKey: profile.course.courseKey ?? form.courseKey,
    competitionId: profile.race.competitionId,
    condition: c === 1 || c === 2 || c === 3 || c === 4 ? c : form.condition,
    pace: profile.goal.pace,
    filledFrom: fillKey(profile),
  };
}

/** 목표가 바뀌었는지 가리는 값: 목표와 raceFields가 채우는 값 전부 */
const fillKey = (p: GoalProfile) =>
  [p.goal.id, p.goal.pace, p.course.courseKey, p.race.competitionId, p.race.condition].join('|');

/**
 * 화면을 열 때 목표의 코스·각질을 자동으로 채운다. 같은 목표로는 한 번만 채워 사용자가 고친 값을 덮지 않는다.
 * 채울 것이 없으면(이미 채움, 코스를 못 찾음) null
 */
export function autoFillFromGoal(form: StaminaForm, profile: GoalProfile): StaminaForm | null {
  if (profile.course.courseKey == null || form.filledFrom === fillKey(profile)) return null;
  return { ...form, ...raceFields(form, profile) };
}

/** 접힌 '자세히 조정'에서 기본값과 다른 것만(접혀 있어도 결과에 영향을 주는 값이 보이게) */
export function detailChanges(form: StaminaForm): string[] {
  const d = DEFAULT_FORM;
  const heal = totalRate(form.recoveries);
  const debuff = totalRate(form.debuffs);
  return [
    form.aptitude.distance !== d.aptitude.distance &&
      `${m.stats.distance} ${form.aptitude.distance}`,
    form.aptitude.style !== d.aptitude.style && `${m.stats.style} ${form.aptitude.style}`,
    form.mood !== d.mood && `${m.stats.mood} ${m.moods[form.mood]}`,
    form.bonus.speed > 0 && `${m.stats.speed} +${form.bonus.speed}`,
    form.bonus.stamina > 0 && `${m.stats.stamina} +${form.bonus.stamina}`,
    heal > 0 && m.detail.recovery(heal),
    debuff > 0 && m.detail.debuff(debuff),
    ...(['positionKeep', 'downhill', 'temptation'] as const).map(
      (k) => form[k] !== d[k] && `${m.random[k]} ${m.random[form[k]]}`,
    ),
    form.mode !== d.mode && m.random.extreme,
  ].filter((x) => x !== false);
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
  // 직접 입력 목표처럼 코스 데이터를 특정하지 못하면 코스는 그대로 두고 알린다
  const courseFilled = profile.course.courseKey != null;
  const next: StaminaForm = {
    ...form,
    ...raceFields(form, profile),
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

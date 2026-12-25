/**
 * 북마크·필수(SKL-03)의 순수 계산. 저장 형식은 store.ts(v2) 참고.
 * - 목표 없음: base의 북마크·필수.
 * - 목표 있음: 필수 = 목표의 adjustments.required, 북마크 = byGoal[목표].bookmarks ?? base.bookmarks.
 */
import { toggleId, type Marks, type SkillPrefs } from './store.ts';

/** 현재 목표(없으면 null): id와 그 목표의 필수·제외 */
export interface ActiveGoalMarks {
  goalId: string;
  required: readonly string[];
  excluded: readonly string[];
}

export function effectiveMarks(prefs: SkillPrefs, goal: ActiveGoalMarks | null): Marks {
  if (!goal) return prefs.base;
  return {
    bookmarks: prefs.byGoal[goal.goalId]?.bookmarks ?? prefs.base.bookmarks,
    required: [...goal.required],
  };
}

/** 북마크 켜고 끄기. 목표가 있으면 그 목표의 북마크(처음 고칠 때 base를 복사) */
export function setBookmark(
  prefs: SkillPrefs,
  goalId: string | null,
  skillId: string,
  on: boolean,
): SkillPrefs {
  if (!goalId)
    return {
      ...prefs,
      base: { ...prefs.base, bookmarks: toggleId(prefs.base.bookmarks, skillId, on) },
    };
  const current = prefs.byGoal[goalId]?.bookmarks ?? prefs.base.bookmarks;
  return {
    ...prefs,
    byGoal: { ...prefs.byGoal, [goalId]: { bookmarks: toggleId(current, skillId, on) } },
  };
}

/** 목표가 없을 때의 필수 켜고 끄기(목표가 있으면 intent goal.setSkillRequired를 쓴다) */
export function setBaseRequired(prefs: SkillPrefs, skillId: string, on: boolean): SkillPrefs {
  return {
    ...prefs,
    base: { ...prefs.base, required: toggleId(prefs.base.required, skillId, on) },
  };
}

export interface SeedPlan {
  /** 목표의 필수에 더할 스킬(base.required 중 아직 없고, 목표에서 제외하지 않은 것) */
  addRequired: string[];
  /** 항목을 만들고(시드 표시) 남길 목표가 아닌 항목은 지운 다음 상태 */
  next: SkillPrefs;
}

/**
 * 목표를 처음 볼 때 한 번: base.required를 그 목표의 필수에 더하고(결정: 새 목표의 필수 시작값 = base.required)
 * byGoal에 항목(북마크 null = base 따름)을 만든다. 이미 본 목표면 null.
 * keepGoalIds를 주면 거기 없는 목표의 항목을 정리한다(예전에 지운 목표의 남은 항목).
 */
export function seedGoal(
  prefs: SkillPrefs,
  goal: ActiveGoalMarks,
  keepGoalIds?: ReadonlySet<string>,
): SeedPlan | null {
  if (prefs.byGoal[goal.goalId]) return null;
  const byGoal = Object.fromEntries(
    Object.entries(prefs.byGoal).filter(([id]) => !keepGoalIds || keepGoalIds.has(id)),
  );
  byGoal[goal.goalId] = { bookmarks: null };
  const decided = new Set([...goal.required, ...goal.excluded]);
  return {
    addRequired: prefs.base.required.filter((id) => !decided.has(id)),
    next: { ...prefs, byGoal },
  };
}

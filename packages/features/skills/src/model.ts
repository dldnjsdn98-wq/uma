/**
 * 화면 상태 → 목록 행(순수). 테스트는 model.test.ts.
 */
import { normalizeText } from '@uma/core';
import {
  conditionContext,
  isSuitable,
  judgeWithContext,
  type SkillJudgement,
} from '@uma/domain/conditions';
import {
  conditionStyle,
  customRace,
  raceContext,
  type Pace,
  type RaceContext,
} from '@uma/domain/race';
import {
  guideNames,
  remainingConditions,
  sortSkills,
  type RankedSkill,
  type RemainingConditions,
  type SkillEntry,
  type SkillIndex,
  type SkillKind,
  type SkillSort,
} from '@uma/domain/skills';
import type { Competition, FileMeta } from '@uma/schema/data';
import type { GoalProfile } from '@uma/schema/goal';
import type { Marks, SkillPrefs } from './store.ts';

export const toPace = (p: SkillPrefs['pace']): Pace =>
  p === 'escape' ? 'escape' : (Number(p) as 1 | 2 | 3 | 4);

const startOf = (c: Competition) => c.dates.krDate ?? c.dates.krEstimated ?? c.dates.jpDate ?? '';
const endOf = (c: Competition) => c.endKr ?? startOf(c);

/** 자동 선택 대회: 진행 중 → 가장 가까운 다음 대회 → 가장 최근 대회 */
export function defaultCompetition(
  list: readonly Competition[],
  today: string,
): Competition | null {
  const sorted = [...list].sort((a, b) => startOf(a).localeCompare(startOf(b)));
  return (
    sorted.find((c) => startOf(c) <= today && today <= endOf(c)) ??
    sorted.find((c) => startOf(c) > today) ??
    sorted.at(-1) ??
    null
  );
}

/** 대회 목록(최근 시작 먼저) */
export function sortedCompetitions(list: readonly Competition[]): Competition[] {
  return [...list].sort((a, b) => startOf(b).localeCompare(startOf(a)));
}

export const competitionStart = startOf;
export const isEnded = (c: Competition, today: string) => endOf(c) < today;

export interface ActiveRace {
  context: RaceContext;
  /** 데이터 대회. 직접 입력이면 null */
  competition: Competition | null;
  /** 코스 거리(지속시간 보정) */
  distance: number;
  /** 판정 각질 */
  pace: SkillPrefs['pace'];
  /** 수집 마신차를 찾을 코스 키(없으면 null) */
  courseKey: string | null;
  /** 현재 목표(T06)에서 온 조건이면 그 목표 이름과 경기장 이름 */
  goal: { name: string; trackName: string | null } | null;
}

/** 판정할 레이스를 정하는 설정. 북마크처럼 판정과 상관없는 값은 넣지 않는다 */
export type RacePrefs = Pick<SkillPrefs, 'raceId' | 'useCustom' | 'custom' | 'pace'>;

/**
 * 판정할 레이스. 현재 목표(activeGoalProfile)가 있으면 목표의 대회·각질을 쓰고(GOAL-01: 모든 탭이 공유),
 * 없으면 이 화면의 임시 선택(대회·직접 입력)을 쓴다.
 */
export function activeRace(
  prefs: RacePrefs,
  list: readonly Competition[],
  today: string,
  goal: GoalProfile | null = null,
): ActiveRace | null {
  if (goal) {
    const comp = goal.race.competitionId
      ? (list.find((c) => c.id === goal.race.competitionId) ?? null)
      : null;
    return {
      context: raceContext(goal.race),
      competition: comp,
      distance: goal.race.distance,
      pace: goal.goal.pace,
      courseKey: goal.course.courseKey ?? comp?.courseKey ?? null,
      goal: { name: goal.goal.name, trackName: goal.course.trackName },
    };
  }
  if (prefs.useCustom) {
    const c = prefs.custom;
    return {
      context: customRace({ ...c, trackId: c.trackId || null }),
      competition: null,
      distance: c.distance,
      pace: prefs.pace,
      courseKey: null,
      goal: null,
    };
  }
  const comp =
    (prefs.raceId && list.find((c) => c.id === prefs.raceId)) || defaultCompetition(list, today);
  if (!comp) return null;
  return {
    context: raceContext(comp),
    competition: comp,
    distance: comp.distance,
    pace: prefs.pace,
    courseKey: comp.courseKey,
    goal: null,
  };
}

export interface SkillRow extends RankedSkill {
  entry: SkillEntry;
  kind: SkillKind;
  /** 판정이 dynamic이면 레이스 중에 정해지는 남은 조건. 조건 데이터가 없으면 null */
  remaining: RemainingConditions | null;
  /** 검색용 */
  searchKey: string;
}

/** 판정까지만 한 행. 북마크·필수·목표 가치는 withMarks가 붙인다 */
export type JudgedRow = Omit<SkillRow, 'required' | 'bookmarked' | 'value'>;

/** 모든 스킬을 판정한다. 무거운 계산이라 스킬 자료나 대회 조건이 바뀔 때만 부른다 */
export function judgeRows(index: SkillIndex, race: ActiveRace): JudgedRow[] {
  const pace = toPace(race.pace);
  const guides = guideNames(race.competition?.recommendedByStyle, conditionStyle(pace));
  const ctx = conditionContext(race.context, pace);
  return index.all.map((s) => {
    const judgement: SkillJudgement = judgeWithContext(s, ctx, race.context.rules);
    return {
      id: s.id,
      name: s.name,
      rarity: s.rarity,
      cost: s.cost,
      localized: s.localized,
      judgement,
      guide: guides.has(normalizeText(s.name)),
      eventOnly: s.eventOnly,
      entry: s,
      kind: s.kind,
      remaining: judgement.verdict === 'dynamic' ? remainingConditions(s, ctx) : null,
      searchKey: s.searchKey,
    };
  });
}

/**
 * 판정한 행에 북마크·필수와 목표 가치를 붙인다(정렬 전).
 * values: 현재 목표의 스킬 가치(skillId → 값). 있으면 추천순이 목표 가치를 따른다(UIUX #15).
 */
export function withMarks(
  rows: readonly JudgedRow[],
  marks: Marks,
  values: ReadonlyMap<string, number> | null = null,
): SkillRow[] {
  const bookmarks = new Set(marks.bookmarks);
  const required = new Set(marks.required);
  return rows.map((r) => ({
    ...r,
    required: required.has(r.id),
    bookmarked: bookmarks.has(r.id),
    value: values?.get(r.id) ?? null,
  }));
}

export interface RowFilters {
  query: string;
  suitableOnly: boolean;
  savedOnly: boolean;
  includeUnlocalized: boolean;
  kind: SkillKind | 'all';
  sort: SkillSort;
}

export const DEFAULT_FILTERS: RowFilters = {
  query: '',
  suitableOnly: false,
  savedOnly: false,
  includeUnlocalized: false,
  kind: 'all',
  sort: 'recommended',
};

export function filterRows(rows: readonly SkillRow[], f: RowFilters): SkillRow[] {
  const q = normalizeText(f.query);
  const out = rows.filter(
    (r) =>
      (f.includeUnlocalized || r.localized) &&
      (f.kind === 'all' || r.kind === f.kind) &&
      (!f.savedOnly || r.bookmarked || r.required) &&
      (!f.suitableOnly || isSuitable(r.judgement)) &&
      (!q || r.searchKey.includes(q)),
  );
  return sortSkills(out, f.sort);
}

/** 붙잡아 둔 순서(id)대로 지금의 행을 준다. 그 사이 필터에서 벗어난 행도 남긴다(D475) */
export function keepOrder(rows: readonly SkillRow[], ids: readonly string[]): SkillRow[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

export interface SourceLink {
  label: string;
  url: string;
  checkedAt: string | null;
}

const isWebUrl = (u: string | null | undefined): u is string => !!u && /^https?:\/\//.test(u);

/**
 * 스킬 상세의 출처 링크(SKL-04): 스킬 데이터 출처(파일 meta), 금지 스킬이면 공식 금지 안내.
 * http(s) 주소만, 같은 주소는 한 번만.
 */
export function skillSourceLinks(
  meta: FileMeta | null | undefined,
  competition: Competition | null,
  banned: boolean,
  banLabel: string,
): SourceLink[] {
  const out: SourceLink[] = [];
  const seen = new Set<string>();
  const add = (label: string, url: string | null | undefined, checkedAt?: string | null) => {
    if (!isWebUrl(url) || seen.has(url)) return;
    seen.add(url);
    out.push({ label, url, checkedAt: checkedAt ?? null });
  };
  if (banned && competition) {
    const p = competition.banPolicy;
    add(banLabel, p?.source ?? competition.source, p?.checkedAt);
  }
  for (const s of meta?.sources ?? []) add(s.name, s.url, s.checkedAt);
  return out;
}

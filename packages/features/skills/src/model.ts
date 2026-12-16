/**
 * 화면 상태 → 목록 행(순수). 테스트는 model.test.ts.
 */
import { normalizeText } from '@uma/core';
import { judgeSkill, type SkillJudgement } from '@uma/domain/conditions';
import {
  conditionStyle,
  customRace,
  raceContext,
  type Pace,
  type RaceContext,
} from '@uma/domain/race';
import {
  guideNames,
  sortSkills,
  type RankedSkill,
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

/**
 * 판정할 레이스. 현재 목표(activeGoalProfile)가 있으면 목표의 대회·각질을 쓰고(GOAL-01: 모든 탭이 공유),
 * 없으면 이 화면의 임시 선택(대회·직접 입력)을 쓴다.
 */
export function activeRace(
  prefs: SkillPrefs,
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
  /** 검색용 */
  searchKey: string;
}

/** 모든 스킬을 판정해 행으로 만든다(정렬 전) */
/**
 * values: 현재 목표의 스킬 가치(skillId → 값). 있으면 추천순이 목표 가치를 따른다(UIUX #15).
 */
export function buildRows(
  index: SkillIndex,
  race: ActiveRace,
  marks: Marks,
  values: ReadonlyMap<string, number> | null = null,
): SkillRow[] {
  const pace = toPace(race.pace);
  const guides = guideNames(race.competition?.recommendedByStyle, conditionStyle(pace));
  const bookmarks = new Set(marks.bookmarks);
  const required = new Set(marks.required);
  return index.all.map((s) => {
    const judgement: SkillJudgement = judgeSkill(s, race.context, pace);
    return {
      id: s.id,
      name: s.name,
      rarity: s.rarity,
      cost: s.cost,
      localized: s.localized,
      judgement,
      required: required.has(s.id),
      bookmarked: bookmarks.has(s.id),
      guide: guides.has(normalizeText(s.name)),
      value: values?.get(s.id) ?? null,
      eventOnly: s.eventOnly,
      entry: s,
      kind: s.kind,
      searchKey: s.searchKey,
    };
  });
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
      (!f.suitableOnly || r.judgement.verdict === 'ok' || r.judgement.verdict === 'dynamic') &&
      (!q || r.searchKey.includes(q)),
  );
  return sortSkills(out, f.sort);
}

const STAT_NAMES: Record<number, string> = {
  1: '스피드',
  2: '스태미나',
  3: '파워',
  4: '근성',
  5: '지능',
  6: '스킬 Pt',
  7: '무작위 능력치',
  61: '스피드 상한',
  62: '스태미나 상한',
  63: '파워 상한',
  64: '근성 상한',
  65: '지능 상한',
};
const APTITUDES: Record<number, string> = {
  11: '잔디',
  12: '더트',
  21: '도주',
  22: '선행',
  23: '선입',
  24: '추입',
  31: '단거리',
  32: '마일',
  33: '중거리',
  34: '장거리',
};

/** 인자 효과 원본 → 문장(별 수별 후보 값, 확률 아님) */
export function factorEffectLines(
  effects: readonly { type: number; value1: readonly number[]; value2: readonly number[] }[],
  skillName: (id: string) => string | undefined,
): string[] {
  return effects.map((e) => {
    const values = [...new Set(e.value1)];
    if (STAT_NAMES[e.type]) return `${STAT_NAMES[e.type]} +${values.join(', ')}`;
    if (APTITUDES[e.type]) return `${APTITUDES[e.type]} 적성 +${values.join(', ')}단계`;
    if (e.type === 41 || e.type === 51) {
      const names = values.map((id) => skillName(String(id)) ?? `스킬 ${id}`);
      return `${names.join(', ')} 힌트 Lv ${[...new Set(e.value2)].join(', ')}`;
    }
    return `특수 효과 ${e.type}(${values.join(', ')})`;
  });
}

/** 인자 데이터의 분류 → 인자 색(정보 색) */
export function factorColor(f: {
  kind: string | null;
  category: string;
}): 'blue' | 'red' | 'green' | 'white' | undefined {
  if (f.kind === 'blue') return 'blue';
  if (f.kind === 'pink') return 'red';
  if (f.kind === 'skill') return 'white';
  if (f.category === '녹인자') return 'green';
  return undefined;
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

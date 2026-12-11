/** 이 기능이 쓰는 데이터(T01 로더). 한 번 불러와 캐시한다. */
import { createDataClient, fetchFromBaseUrl, findCourse, type DataClient } from '@uma/data';
import { DATA_BASE } from '@uma/runtime';
import { buildSkillIndex, type SkillIndex } from '@uma/domain/skills';
import { targetCourseKey, type GoalData } from '@uma/domain/goal';
import { guideItems } from '@uma/domain/guides';
import type { Competition, CoursesIndex, GuideFile, SkillDetail } from '@uma/schema/data';
import type { Goal } from '@uma/schema/goal';

let client: DataClient | null = null;
export function data(): DataClient {
  client ??= createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) });
  return client;
}
/** 테스트용: 다른 fetcher로 바꾼다 */
export function setDataClient(c: DataClient | null) {
  client = c;
  base = null;
}

export interface BaseData {
  index: SkillIndex;
  details: ReadonlyMap<string, Pick<SkillDetail, 'groups'>>;
  competitions: readonly Competition[];
  courses: CoursesIndex;
}

let base: Promise<BaseData> | null = null;
/** 스킬(상세 포함)·대회·코스 목록 */
export function loadBase(): Promise<BaseData> {
  base ??= Promise.all([
    data().load('skillIndex'),
    data().load('skillDetails'),
    data().load('competitions'),
    data().load('coursesIndex'),
  ])
    .then(([idx, details, comps, courses]) => ({
      index: buildSkillIndex(idx, details),
      details: new Map(details.items.map((d) => [d.id, d])),
      competitions: comps.items,
      courses,
    }))
    .catch((e: unknown) => {
      base = null;
      throw e;
    });
  return base;
}

/** 목표가 쓰는 코스 키(직접 입력은 경기장·거리·마장으로 찾는다) */
export function courseKeyFor(goal: Goal, b: BaseData): string | null {
  const t = goal.target;
  if (t.kind === 'custom')
    return (
      findCourse(b.courses, { trackId: t.trackId, distance: t.distance, ground: t.ground })
        ?.courseKey ?? null
    );
  return targetCourseKey(t, b.competitions);
}

export const trackName = (b: BaseData, trackId: string | number | null) =>
  trackId == null
    ? null
    : (b.courses.tracks.find((t) => t.trackId === String(trackId))?.name ?? null);

/** 목표 하나를 계산할 데이터(코스 형상·수집 마신차는 없으면 null) */
export async function goalData(goal: Goal): Promise<GoalData> {
  const b = await loadBase();
  const key = courseKeyFor(goal, b);
  const [course, margins] = key
    ? await Promise.all([
        data()
          .course(key)
          .then((f) => f.course)
          .catch(() => null),
        data()
          .margins(key)
          .catch(() => null),
      ])
    : [null, null];
  const trackId = goal.target.kind === 'custom' ? goal.target.trackId || null : null;
  const runnerSkillIds = goal.runnerCardId
    ? await data()
        .catalog()
        .then((c) => {
          const card = c.card(goal.runnerCardId!);
          return card ? [...card.skills.unique, ...card.skills.evolution] : null;
        })
        .catch(() => null)
    : null;
  return {
    runnerSkillIds,
    skills: b.index.all,
    details: b.details,
    competitions: b.competitions,
    course,
    margins,
    trackName: trackName(b, trackId),
  };
}

/**
 * 목표 대회의 공략 파일(T08 GuideFile v3). 대회 목표가 아니거나 못 읽으면 빈 목록
 * (공략이 없으면 목표 프로필은 계산 가치만으로 만든다).
 */
export async function goalGuides(goal: Goal): Promise<GuideFile[]> {
  if (goal.target.kind !== 'competition') return [];
  return data()
    .guides(goal.target.competitionId)
    .catch(() => []);
}

/** 목표 공략(같은 대회·각질)에 주자로 나오는 카드 id(보유 주자 추천용). 대회 목표가 아니면 빈 목록 */
export async function guideRunnerIds(goal: Pick<Goal, 'target' | 'pace'>): Promise<string[]> {
  if (goal.target.kind !== 'competition') return [];
  const files = await data()
    .guides(goal.target.competitionId)
    .catch(() => []);
  return guideItems(files)
    .filter((i) => i.group.pace === goal.pace && i.runner)
    .map((i) => i.runner!.cardId);
}

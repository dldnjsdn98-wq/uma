/**
 * 코스 찾기(T06 보강): 경기장·거리·마장으로 코스 키를 찾는다.
 * 직접 입력 목표(DECK-04)처럼 courseKey 없이 들어온 레이스에 코스 형상을 붙일 때 쓴다.
 */
import type { CoursesIndex } from '@uma/schema/data';

export type CourseIndexItem = CoursesIndex['items'][number];

export interface CourseQuery {
  trackId: string | number | null;
  distance: number;
  /** 1=잔디, 2=더트 */
  ground: number;
}

/**
 * 같은 경기장·거리·마장의 코스. 여러 개(내·외 코스)면 코스 키가 작은 것.
 * 경기장 미확인(null·0)이거나 맞는 코스가 없으면 null.
 */
export function findCourse(index: CoursesIndex, q: CourseQuery): CourseIndexItem | null {
  if (q.trackId == null || q.trackId === '' || Number(q.trackId) === 0) return null;
  const track = String(q.trackId);
  const hits = index.items
    .filter((c) => c.trackId === track && c.length === q.distance && c.terrain === q.ground)
    .sort((a, b) => Number(a.courseKey) - Number(b.courseKey));
  return hits[0] ?? null;
}

/** 경기장별 코스 목록(거리순) — 레이스 목표 선택용 */
export function coursesByTrack(index: CoursesIndex): Map<string, CourseIndexItem[]> {
  const out = new Map<string, CourseIndexItem[]>();
  for (const c of [...index.items].sort((a, b) => a.length - b.length || a.terrain - b.terrain)) {
    const l = out.get(c.trackId);
    if (l) l.push(c);
    else out.set(c.trackId, [c]);
  }
  return out;
}

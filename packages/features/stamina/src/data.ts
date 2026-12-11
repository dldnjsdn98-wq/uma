/** 이 기능이 쓰는 데이터(T01 로더): 코스 목록·대회·코스 형상 */
import { createDataClient, fetchFromBaseUrl, type DataClient } from '@uma/data';
import { DATA_BASE } from '@uma/runtime';
import type { Competition, Course, CoursesIndex } from '@uma/schema/data';

let client: DataClient | null = null;
function data(): DataClient {
  client ??= createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) });
  return client;
}

export interface StaminaBase {
  courses: CoursesIndex;
  competitions: readonly Competition[];
}

let base: Promise<StaminaBase> | null = null;
export function loadBase(): Promise<StaminaBase> {
  base ??= Promise.all([data().load('coursesIndex'), data().load('competitions')])
    .then(([courses, comps]) => ({ courses, competitions: comps.items }))
    .catch((e: unknown) => {
      base = null;
      throw e;
    });
  return base;
}

export async function loadCourse(courseKey: string): Promise<Course> {
  return (await data().course(courseKey)).course;
}

/** 미래시 데이터 로딩(지연·한 번). 앱은 빌드 때 만든 JSON만 읽는다(외부 사이트 접근 없음). */
import { signal } from '@preact/signals';
import { createDataClient, fetchFromBaseUrl } from '@uma/data';
import type { CoursesIndex } from '@uma/schema/data';
import { DATA_BASE } from '@uma/runtime';
import type { FutureData } from './model.ts';

export const futureData = signal<FutureData | null>(null);
export const futureLoadError = signal<boolean>(false);

let pending: Promise<void> | null = null;

export function loadFutureData(): Promise<void> {
  if (futureData.value) return Promise.resolve();
  if (pending) return pending;
  futureLoadError.value = false;
  const client = createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) });
  pending = Promise.all([
    client.load('futureIncome'),
    client.load('futureBanners'),
    client.load('futureEvents'),
    client.load('gachaRules'),
    client.load('krJpOffset'),
  ])
    .then(([income, banners, events, gachaRules, offset]) => {
      futureData.value = { income, banners, events, gachaRules, offset };
    })
    .catch(() => {
      futureLoadError.value = true;
    })
    .finally(() => {
      pending = null;
    });
  return pending;
}

let courses: Promise<CoursesIndex> | null = null;
/** 코스 목록(대회를 목표로 보낼 때 경기장·거리로 코스를 찾는다, T06 연동) */
export function loadCoursesIndex(): Promise<CoursesIndex> {
  courses ??= createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) })
    .load('coursesIndex')
    .catch((e: unknown) => {
      courses = null;
      throw e;
    });
  return courses;
}

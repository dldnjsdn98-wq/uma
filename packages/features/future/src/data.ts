/** 미래시 데이터 로딩(지연·한 번). 앱은 빌드 때 만든 JSON만 읽는다(외부 사이트 접근 없음). */
import { signal } from '@preact/signals';
import { createDataClient, fetchFromBaseUrl } from '@uma/data';
import type { Competition, CoursesIndex, FutureOpinionsFile } from '@uma/schema/data';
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

/** 픽업 대상 카드의 정식 이름(도감 표시명). 시트 약칭 대신 보여 준다(UI 점검 #23) */
export interface PickupNames {
  card(id: string): string | undefined;
  support(id: string): string | undefined;
}
export const pickupNames = signal<PickupNames | null>(null);
let names: Promise<void> | null = null;
export function loadPickupNames(): Promise<void> {
  names ??= createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) })
    .catalog()
    .then((c) => {
      pickupNames.value = {
        card: (id) => c.card(id)?.display.name,
        support: (id) => c.support(id)?.display.name,
      };
    })
    .catch(() => {
      // 이름을 못 읽으면 시트 이름을 그대로 쓴다
      names = null;
    });
  return names;
}

/** 유튜버 의견. 없어도 화면은 그대로 쓴다(드로어를 열 때 읽는다) */
export const futureOpinions = signal<FutureOpinionsFile | null>(null);
let opinions: Promise<void> | null = null;
export function loadOpinions(): Promise<void> {
  opinions ??= createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) })
    .load('futureOpinions')
    .then((f) => void (futureOpinions.value = f))
    .catch(() => {
      // 다음에 드로어를 열 때 다시 읽는다
      opinions = null;
    });
  return opinions;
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

let competitions: Promise<Competition[]> | null = null;
/** 목표의 대회 목록(대회를 목표로 보낼 때 같은 대회를 찾는다) */
export function loadCompetitions(): Promise<Competition[]> {
  competitions ??= createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) })
    .load('competitions')
    .then((f) => f.items)
    .catch((e: unknown) => {
      competitions = null;
      throw e;
    });
  return competitions;
}

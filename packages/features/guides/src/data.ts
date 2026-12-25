/** 이 기능이 쓰는 데이터(T01 로더 + 공략 로더). 한 번 불러와 캐시한다. */
import { signal } from '@preact/signals';
import { buildSkillIndex } from '@uma/domain/skills';
import { guideProfile, type GuideItem } from '@uma/domain/guides';
import type { GoalProfile } from '@uma/schema/goal';
import { createDataClient, fetchFromBaseUrl, type CatalogView, type DataClient } from '@uma/data';
import { DATA_BASE } from '@uma/runtime';
import type { Competition, GuideFile, ScenarioGimmick, TrainingScenario } from '@uma/schema/data';

let client: DataClient | null = null;
function data(): DataClient {
  client ??= createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) });
  return client;
}

export interface GuidesData {
  guides: GuideFile[];
  competitions: readonly Competition[];
  catalog: CatalogView;
}

/** 한 번 읽은 결과를 화면끼리 같이 쓴다. 실패하면 비워서 다음에 부를 때 다시 읽는다 */
function cached<T>(load: () => Promise<T>): () => Promise<T> {
  let loaded: Promise<T> | null = null;
  return () =>
    (loaded ??= load().catch((e: unknown) => {
      loaded = null;
      throw e;
    }));
}

/** 모든 공략 본문(매니페스트 순서)·대회·카탈로그 */
export const loadGuidesData = cached(async (): Promise<GuidesData> => {
  const [guides, comps, catalog] = await Promise.all([
    data().guides(),
    data().load('competitions'),
    data().catalog(),
  ]);
  return { guides, competitions: comps.items, catalog };
});

/** 스킬 판정과 발동 구간 계산에 쓰는 데이터. 공략 상세를 열 때 처음 읽는다 */
const loadSkills = cached(async () => {
  const [index, details] = await Promise.all([
    data().load('skillIndex'),
    data().load('skillDetails'),
  ]);
  return {
    skills: buildSkillIndex(index, details).all,
    details: new Map(details.items.map((d) => [d.id, d])),
  };
});

/** 공략 칸의 대회 코스·각질·주자로 계산한 목표 프로필(GDE-05). 코스를 모르면 null */
export async function loadGuideProfile(
  item: GuideItem,
  { competitions, catalog }: Pick<GuidesData, 'competitions' | 'catalog'>,
): Promise<GoalProfile | null> {
  const key = competitions.find((c) => c.id === item.guide.eventId)?.courseKey;
  if (!key) return null;
  const [skills, { course }] = await Promise.all([loadSkills(), data().course(key)]);
  const card = item.runner && catalog.card(item.runner.cardId);
  return guideProfile(item, {
    ...skills,
    competitions,
    course,
    runnerSkillIds: card ? [...card.skills.unique, ...card.skills.evolution] : [],
  });
}

/** 실패 뒤 다시 읽기까지 기다리는 시간(ms): 2초부터 두 배씩, 최대 1분 */
export function retryDelay(failures: number): number {
  return Math.min(60_000, 2_000 * 2 ** Math.max(0, failures - 1));
}

/**
 * selector가 처음 읽을 때 불러오는 값. 실패하면 잠시 뒤 다시 읽는다:
 * `request()`가 재시도 신호를 읽으므로, 그 신호가 바뀌면 부른 computed가 다시 계산되어 다시 요청한다.
 */
function lazyLoad<T>(load: () => Promise<T>) {
  const value = signal<T | null>(null);
  const retry = signal(0);
  let requested = false;
  let failures = 0;
  function request(): void {
    void retry.value; // 구독: 재시도 때 다시 계산
    if (requested) return;
    requested = true;
    load().then(
      (v) => {
        failures = 0;
        value.value = v;
      },
      () => {
        failures++;
        setTimeout(() => {
          requested = false;
          retry.value++;
        }, retryDelay(failures));
      },
    );
  }
  return { value, request };
}

/** 공략 본문만(selector용, 카탈로그 없이). 읽은 뒤 guidesLoaded에 넣는다 */
const guidesLazy = lazyLoad(() => data().guides());
export const guidesLoaded = guidesLazy.value;
export const requestGuides = guidesLazy.request;

/** 시나리오 기믹 공략(GDE-04, selector용). 읽은 뒤 gimmicksLoaded에 넣는다 */
const gimmicksLazy = lazyLoad(() =>
  data()
    .load('scenarioGimmicks')
    .then((f) => f.items),
);
export const gimmicksLoaded = gimmicksLazy.value;
export const requestGimmicks = gimmicksLazy.request;

export interface ScenarioData {
  scenarios: readonly TrainingScenario[];
  gimmicks: readonly ScenarioGimmick[];
}

/** "시나리오" 탭: 시나리오 목록(TRN-01, T15)과 기믹 공략 */
export const loadScenarioData = cached(async (): Promise<ScenarioData> => {
  const [s, g] = await Promise.all([data().load('scenarios'), data().load('scenarioGimmicks')]);
  return { scenarios: s.items, gimmicks: g.items };
});

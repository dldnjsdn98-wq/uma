/** 이 기능이 쓰는 데이터(T01 로더). 한 번 불러와 캐시한다. */
import { createDataClient, fetchFromBaseUrl, type CatalogView, type DataClient } from '@uma/data';
import { DATA_BASE } from '@uma/runtime';
import { buildSkillIndex, type SkillIndex } from '@uma/domain/skills';
import type { GuideFile, SupportPerformanceSlim } from '@uma/schema/data';

let client: DataClient | null = null;
function data(): DataClient {
  client ??= createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) });
  return client;
}

export interface DeckData {
  catalog: CatalogView;
  index: SkillIndex;
  performance: readonly SupportPerformanceSlim[];
  /** 공략(목표에 맞는 공략의 스킬 우선순위를 덱 대상으로 쓴다). 못 읽으면 빈 목록 */
  guides: readonly GuideFile[];
}

let cached: Promise<DeckData> | null = null;
/** 카탈로그(카드·서포트)·스킬 인덱스·서포트 성능(슬림본)·공략 */
export function loadDeckData(): Promise<DeckData> {
  cached ??= Promise.all([
    data().catalog(),
    data().load('skillIndex'),
    data().load('supportPerformance'),
    // 공략은 덱 계산의 보조 입력이라 못 읽어도 덱은 보여 준다
    data()
      .guides()
      .catch(() => [] as GuideFile[]),
  ])
    .then(([catalog, idx, perf, guides]) => ({
      catalog,
      index: buildSkillIndex(idx),
      performance: perf.items,
      guides,
    }))
    .catch((e: unknown) => {
      cached = null;
      throw e;
    });
  return cached;
}

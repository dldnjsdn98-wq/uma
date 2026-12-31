/** 이 기능이 쓰는 데이터(T01 로더). 한 번 불러와 캐시한다. */
import { signal } from '@preact/signals';
import { createDataClient, fetchFromBaseUrl, type CatalogView, type DataClient } from '@uma/data';
import { DATA_BASE } from '@uma/runtime';
import { buildSkillIndex, type SkillIndex } from '@uma/domain/skills';
import type {
  GuideFile,
  SkillDetail,
  SupportPerformanceSlim,
  SupportSkillBonus,
  TrainingEvent,
  TrainingEventsFile,
} from '@uma/schema/data';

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
  /** 이벤트 선택지가 갈리는 카드 → 함께 얻는 스킬 묶음들. 없는 카드는 이벤트 스킬을 모두 함께 얻는다 */
  skillOptions: ReadonlyMap<string, readonly (readonly string[])[]>;
  /** 가진 스킬의 수만큼 강해지는 카드(그런 카드만). 못 읽으면 빈 목록 */
  skillBonus: ReadonlyMap<string, SupportSkillBonus>;
}

/** 읽어 둔 카탈로그·스킬 인덱스. 읽기 전이거나 못 읽었으면 null */
export const deckBase = signal<Pick<DeckData, 'catalog' | 'index'> | null>(null);
let base: Promise<Pick<DeckData, 'catalog' | 'index'>> | null = null;
/** 카탈로그·스킬 인덱스만 읽는다. 덱 화면 없이 쓰는 selector용. 못 읽었으면 다음에 부를 때 다시 읽는다 */
export function loadDeckBase() {
  base ??= Promise.all([data().catalog(), data().load('skillIndex')])
    .then(([catalog, idx]) => (deckBase.value = { catalog, index: buildSkillIndex(idx) }))
    .catch((e: unknown) => {
      base = null;
      throw e;
    });
  return base;
}

let cached: Promise<DeckData> | null = null;
/** 카탈로그(카드·서포트)·스킬 인덱스·서포트 성능(슬림본)·이벤트 스킬 묶음·공략 */
export function loadDeckData(): Promise<DeckData> {
  cached ??= Promise.all([
    loadDeckBase(),
    data().load('supportPerformance'),
    data().load('supportSkillOptions'),
    // 공략은 덱 계산의 보조 입력이라 못 읽어도 덱은 보여 준다
    data()
      .guides()
      .catch(() => [] as GuideFile[]),
    // 알림 한 줄에만 쓴다
    data()
      .load('supportSkillBonus')
      .then((f) => f.items)
      .catch(() => [] as SupportSkillBonus[]),
  ])
    .then(([{ catalog, index }, perf, options, guides, bonus]) => ({
      catalog,
      index,
      performance: perf.items,
      skillOptions: new Map(options.items.map((o) => [o.id, o.options])),
      guides,
      skillBonus: new Map(bonus.map((b) => [b.supportId, b])),
    }))
    .catch((e: unknown) => {
      cached = null;
      throw e;
    });
  return cached;
}

let details: Promise<ReadonlyMap<string, SkillDetail>> | null = null;
/** 스킬 상세(효과). 크므로 쓰는 화면이 부를 때만 읽는다 */
export function loadSkillDetails() {
  details ??= data()
    .load('skillDetails')
    .then((f) => new Map(f.items.map((d) => [d.id, d])))
    .catch((e: unknown) => {
      details = null;
      throw e;
    });
  return details;
}

export interface SupportEvents {
  /** 카드 id → 이벤트. 자료가 없는 카드는 없다 */
  byCard: ReadonlyMap<string, readonly TrainingEvent[]>;
  /** 화면에 그대로 보여 줄 출처. 읽은 자료가 없으면 null */
  attribution: string | null;
}

/** 읽은 카드의 이벤트. 자료가 없는 카드는 null. 다시 쓸 때 기다리지 않게 둔다 */
const readEvents = new Map<string, TrainingEventsFile | null>();

/** 서포트 카드들의 이벤트 선택지(DECK-14). 아직 읽지 않은 카드가 있으면 null */
export function knownSupportEvents(ids: readonly string[]): SupportEvents | null {
  if (!ids.every((id) => readEvents.has(id))) return null;
  const found = ids.flatMap((id) => {
    const f = readEvents.get(id);
    return f ? [{ id, f }] : [];
  });
  return {
    byCard: new Map(found.map(({ id, f }) => [id, f.items])),
    attribution: found[0]?.f.attribution.text ?? null,
  };
}

/** 이벤트 선택지를 읽는다. 하나라도 못 읽으면 실패한다 */
export async function loadSupportEvents(ids: readonly string[]): Promise<SupportEvents> {
  const files = await Promise.all(ids.map((id) => data().trainingEvents('support', id)));
  files.forEach((f, i) => readEvents.set(ids[i]!, f));
  return knownSupportEvents(ids)!;
}

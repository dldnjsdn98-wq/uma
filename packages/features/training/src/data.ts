/**
 * 육성 도우미가 읽는 데이터: 도감(이름), 스킬 사전, 덱 이벤트 대조표. `@uma/data` 로더만 쓴다(직접 fetch 금지).
 * 이벤트 데이터는 `client.trainingEvents`가 유일한 입구다(출처 표기 attribution 포함).
 */
import { signal } from '@preact/signals';
import { createDataClient, fetchFromBaseUrl, type CatalogView, type DataClient } from '@uma/data';
import {
  buildEventIndex,
  buildSkillDictionary,
  buildOwnerLookup,
  buildTitleLookup,
  distinctEvents,
  resolveScenario,
  scenarioEventsOf,
  type SeenOwner,
  type TitleOwner,
  type EventIndex,
  type SkillDictionary,
  type TrainingDeck,
} from '@uma/domain/training';
import type { Race, TrainingScenario } from '@uma/schema/data';
import { buildSkillIndex, type SkillIndex } from '@uma/domain/skills';
import { factorNamesOf } from '@uma/capture';
import { DATA_BASE } from '@uma/runtime';
import { skillBonusData } from './skill-bonus-data.ts';

let client: DataClient | null = null;
const dataClient = () => (client ??= createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) }));

export const catalog = signal<CatalogView | null>(null);
export const skills = signal<SkillDictionary | null>(null);
/** 육성 시나리오(이름·출시일, DOM-08). 덱 설정의 시나리오 선택지 */
export const scenarios = signal<readonly TrainingScenario[]>([]);
/** 육성 일정이 있는 레이스(추천의 레이스, TRN-13). 못 읽었으면 빈 목록 */
export const races = signal<readonly Race[]>([]);
/** 스킬 계열(상위·하위 단계): 힌트 표 필요 Pt를 구입장(T13)과 같은 규칙으로 계산할 때 쓴다 */
export const tiers = signal<SkillIndex | null>(null);
/** 결과 인자의 이름을 맞춰 볼 사전: 스킬에 청·적·특수·시나리오·레이스 인자를 더한 것(D504) */
export const skillNames = signal<string[]>([]);

/** 못 불러온 자료(화면에 알리고 `retryLoad`로 다시 읽는다) */
export const loadFailed = signal<{ base: boolean; events: boolean }>({
  base: false,
  events: false,
});
const setFailed = (x: Partial<typeof loadFailed.value>) => {
  loadFailed.value = { ...loadFailed.value, ...x };
};

let base: Promise<void> | null = null;
export function loadBase(): Promise<void> {
  base ??= Promise.all([
    dataClient().catalog(),
    dataClient().load('skillIndex'),
    dataClient()
      .load('scenarios')
      .catch(() => null),
    // 상세(harm 분류): 상위 단계 필요 Pt에 ×(디버프·페널티) 하위 단계를 더하지 않는 데 쓴다(T13 #157, 리뷰 I1).
    // 못 읽어도 힌트 표는 보인다(그때는 × 구분 없이)
    dataClient()
      .load('skillDetails')
      .catch(() => undefined),
    // 못 읽으면 레이스를 추천하지 않을 뿐이다
    dataClient()
      .load('races')
      .catch(() => null),
    dataClient()
      .load('supportSkillBonus')
      .catch(() => null),
    // 못 읽으면 특수·시나리오·레이스 인자의 이름만 모른다
    dataClient()
      .load('factorCatalog')
      .catch(() => null),
    dataClient()
      .load('factorDetails')
      .catch(() => null),
  ])
    .then(([view, index, scenarioFile, details, raceFile, bonusFile, factorFile, effects]) => {
      if (raceFile) races.value = raceFile.items.filter((r) => r.schedule.length);
      if (scenarioFile) scenarios.value = scenarioFile.items;
      catalog.value = view;
      const skillIndex = buildSkillIndex(index, details);
      tiers.value = skillIndex;
      if (details && bonusFile) {
        const byId = new Map(details.items.map((d) => [d.id, d]));
        skillBonusData.value = {
          byCard: new Map(bonusFile.items.map((b) => [b.supportId, b])),
          index: skillIndex,
          detailOf: (id) => byId.get(id),
        };
      }
      skills.value = buildSkillDictionary(
        index.items.map((s) => ({ id: s.id, name: s.name, cost: s.cost })),
      );
      skillNames.value = factorNamesOf(
        index.items.filter((s) => s.localized),
        { items: factorFile?.items ?? [], raceNames: factorFile?.raceNames ?? [] },
        effects?.items,
      );
      // 시나리오만 못 읽어도 알린다(덱 설정의 선택지가 빈다)
      setFailed({ base: !scenarioFile });
    })
    .catch(() => {
      base = null;
      setFailed({ base: true });
    });
  return base;
}

export interface DeckEvents {
  key: string;
  index: EventIndex;
  attribution: string | null;
}

export const deckEvents = signal<DeckEvents | null>(null);

/** 덱 밖에서 제목으로 찾은 이벤트 주인(덱이 비었거나 덱에 없는 카드). 대조표에 더 넣는다 */
export interface ExtraOwners {
  supports: readonly string[];
  chara: string | null;
  /** 같은 제목이 여러 카드에 있어 주인을 모르는 이벤트. 그 이벤트만 더 넣는다 */
  shared: readonly TitleOwner[];
}
const NO_EXTRA: ExtraOwners = { supports: [], chara: null, shared: [] };

const deckKey = (d: TrainingDeck, x: ExtraOwners) =>
  [
    d.trainee ?? x.chara ?? '',
    ...d.supports.map((s) => s ?? ''),
    ...x.supports,
    ...x.shared.map((o) => o.eventId),
    d.scenario ?? '',
  ].join('|');

/** 덱(+ 제목으로 찾은 주인)의 이벤트 대조표를 읽는다. 일부를 못 읽었으면 나머지로 만들고 `failed` */
export async function readDeckEvents(
  deck: TrainingDeck,
  extra: ExtraOwners,
): Promise<DeckEvents & { failed: boolean }> {
  const c = dataClient();
  // 파일이 없는 카드는 null로 온다. 던지는 것은 읽기 실패다: 나머지로 대조표를 만들고 알린다
  let failed = false;
  const orNull = <T>(p: Promise<T>): Promise<T | null> =>
    p.catch(() => {
      failed = true;
      return null;
    });
  const trainee = deck.trainee ?? extra.chara;
  const supportIds = [
    ...deck.supports,
    ...extra.supports.filter((id) => !deck.supports.includes(id)),
  ];
  const [supports, chara, common, scenario, shared] = await Promise.all([
    Promise.all(
      supportIds.map(async (id) =>
        id ? { id, file: await orNull(c.trainingEvents('support', id)) } : null,
      ),
    ),
    trainee
      ? orNull(c.trainingEvents('chara', trainee).then((file) => ({ id: trainee, file })))
      : Promise.resolve(null),
    orNull(c.trainingEvents('common')),
    orNull(c.trainingEvents('scenario')),
    Promise.all(
      extra.shared.map(async (o) =>
        (await orNull(c.trainingEvents(o.kind, o.id)))?.items.find((e) => e.id === o.eventId),
      ),
    ),
  ]);
  const attribution =
    common?.attribution.text ??
    supports.find((s) => s?.file)?.file?.attribution.text ??
    chara?.file?.attribution.text ??
    null;
  const index = buildEventIndex({
    supports,
    chara,
    common,
    scenario: scenarioEventsOf(
      scenario?.items ?? [],
      resolveScenario(deck.scenario, scenarios.value)?.id ?? null,
    ),
    shared: distinctEvents(shared.filter((e) => !!e)),
  });
  return { key: deckKey(deck, extra), index, attribution, failed };
}

/**
 * 덱(+ 제목으로 찾은 주인)이 바뀌면 이벤트 대조표를 다시 만든다(같으면 그대로). 덱이 비어도 공통 이벤트는 넣는다
 * (실기기: 시작 화면을 못 읽어 덱이 비면 대조표가 없어 모든 이벤트가 0건이었다)
 */
let requested = '';
let lastRequest: [TrainingDeck, ExtraOwners] | null = null;
export async function loadDeckEvents(
  deck: TrainingDeck,
  extra: ExtraOwners = NO_EXTRA,
  /** 같은 덱이어도 다시 읽는다(일부를 못 읽었을 때) */
  force = false,
): Promise<void> {
  const key = deckKey(deck, extra);
  if (!force && (deckEvents.value?.key === key || requested === key)) return;
  requested = key;
  lastRequest = [deck, extra];
  try {
    const { failed, ...events } = await readDeckEvents(deck, extra);
    // 그 사이 덱이 또 바뀌었으면 버린다
    if (requested !== key) return;
    deckEvents.value = events;
    setFailed({ events: failed });
  } catch {
    if (requested !== key) return;
    requested = '';
    setFailed({ events: true });
  }
}

/** 못 불러온 자료만 다시 읽는다 */
export async function retryLoad(): Promise<void> {
  const { base: baseFailed, events } = loadFailed.value;
  if (baseFailed) base = null;
  if (events) requested = '';
  await Promise.all([
    baseFailed ? loadBase() : null,
    events && lastRequest ? loadDeckEvents(...lastRequest, true) : null,
  ]);
}

/** 제목 색인(덱 밖 이벤트 주인 찾기). 처음 필요할 때 한 번 불러온다 */
export const titleLookup = signal<((raw: string | null) => TitleOwner[]) | null>(null);
let titles: Promise<void> | null = null;
/** 못 읽어도 던지지 않는다(`titleLookup`이 null로 남고, 다음에 부르면 다시 읽는다) */
export function loadTitleLookup(): Promise<void> {
  titles ??= dataClient()
    .load('eventTitles')
    .then((f) => {
      titleLookup.value = buildTitleLookup(f.items);
    })
    .catch(() => {
      titles = null;
    });
  return titles;
}

/** 이벤트 제목의 주인이 뚜렷한지(TRN-18). 이어받은 육성에서만 쓴다 */
export const ownerLookup = signal<((raw: string | null) => SeenOwner | null) | null>(null);
let owners: Promise<void> | null = null;
export function loadOwnerLookup(): Promise<void> {
  const c = dataClient();
  owners ??= Promise.all([
    c.load('eventTitles'),
    c.trainingEvents('common'),
    c.trainingEvents('scenario'),
  ])
    .then(([titles, common, scenario]) => {
      const find = buildOwnerLookup(
        titles.items,
        [...common.items, ...scenario.items].map((e) => e.nameKo),
      );
      // 제목마다 색인 전체를 견준다: 육성 한 번의 제목은 수십 개다
      const memo = new Map<string | null, SeenOwner | null>();
      ownerLookup.value = (raw) => {
        if (!memo.has(raw)) memo.set(raw, find(raw));
        return memo.get(raw)!;
      };
    })
    .catch(() => {
      owners = null;
    });
  return owners;
}

/** 이름 찾기(오버레이·표 표시용) */
export const names = {
  card: (id: string) => catalog.value?.card(id)?.display.label,
  support: (id: string) => catalog.value?.support(id)?.display.label,
  cardName: (id: string) => catalog.value?.card(id)?.display.name,
  supportName: (id: string) => catalog.value?.support(id)?.display.name,
};

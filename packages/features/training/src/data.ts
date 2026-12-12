/**
 * 육성 도우미가 읽는 데이터: 도감(이름), 스킬 사전, 덱 이벤트 대조표. `@uma/data` 로더만 쓴다(직접 fetch 금지).
 * 이벤트 데이터는 `client.trainingEvents`가 유일한 입구다(출처 표기 attribution 포함).
 */
import { signal } from '@preact/signals';
import { createDataClient, fetchFromBaseUrl, type CatalogView, type DataClient } from '@uma/data';
import {
  buildEventIndex,
  buildSkillDictionary,
  type EventIndex,
  type SkillDictionary,
  type TrainingDeck,
} from '@uma/domain/training';
import type { TrainingScenario } from '@uma/schema/data';
import { buildSkillIndex, type SkillIndex } from '@uma/domain/skills';
import { DATA_BASE } from '@uma/runtime';

let client: DataClient | null = null;
const dataClient = () => (client ??= createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) }));

export const catalog = signal<CatalogView | null>(null);
export const skills = signal<SkillDictionary | null>(null);
/** 육성 시나리오(이름·출시일, DOM-08). 덱 설정의 시나리오 선택지 */
export const scenarios = signal<readonly TrainingScenario[]>([]);
/** 스킬 계열(상위·하위 단계): 힌트 표 필요 Pt를 구입장(T13)과 같은 규칙으로 계산할 때 쓴다 */
export const tiers = signal<SkillIndex | null>(null);
/** 스킬 이름 목록(결과 인자 OCR 보정에도 쓴다) */
export const skillNames = signal<string[]>([]);
export const dataError = signal(false);

let base: Promise<void> | null = null;
export function loadBase(): Promise<void> {
  base ??= Promise.all([
    dataClient().catalog(),
    dataClient().load('skillIndex'),
    dataClient()
      .load('scenarios')
      .catch(() => null),
  ])
    .then(([view, index, scenarioFile]) => {
      if (scenarioFile) scenarios.value = scenarioFile.items;
      catalog.value = view;
      tiers.value = buildSkillIndex(index);
      skills.value = buildSkillDictionary(
        index.items.map((s) => ({ id: s.id, name: s.name, cost: s.cost })),
      );
      skillNames.value = index.items.filter((s) => s.localized).map((s) => s.name);
    })
    .catch(() => {
      base = null;
      dataError.value = true;
    });
  return base;
}

export interface DeckEvents {
  key: string;
  index: EventIndex;
  attribution: string | null;
}

export const deckEvents = signal<DeckEvents | null>(null);

const deckKey = (d: TrainingDeck) => [d.trainee ?? '', ...d.supports.map((s) => s ?? '')].join('|');

/** 덱이 바뀌면 이벤트 대조표를 다시 만든다(같은 덱이면 그대로) */
let requested = '';
export async function loadDeckEvents(deck: TrainingDeck): Promise<void> {
  const key = deckKey(deck);
  if (deckEvents.value?.key === key || requested === key) return;
  requested = key;
  const c = dataClient();
  try {
    const [supports, chara, common] = await Promise.all([
      Promise.all(
        deck.supports.map(async (id) =>
          id ? { id, file: await c.trainingEvents('support', id).catch(() => null) } : null,
        ),
      ),
      deck.trainee
        ? c
            .trainingEvents('chara', deck.trainee)
            .then((file) => ({ id: deck.trainee!, file }))
            .catch(() => null)
        : Promise.resolve(null),
      c.trainingEvents('common').catch(() => null),
    ]);
    const attribution =
      common?.attribution.text ??
      supports.find((s) => s?.file)?.file?.attribution.text ??
      chara?.file?.attribution.text ??
      null;
    // 그 사이 덱이 또 바뀌었으면 버린다
    if (requested !== key) return;
    deckEvents.value = { key, index: buildEventIndex({ supports, chara, common }), attribution };
  } catch {
    if (requested === key) requested = '';
    dataError.value = true;
  }
}

/** 이름 찾기(오버레이·표 표시용) */
export const names = {
  card: (id: string) => catalog.value?.card(id)?.display.label,
  support: (id: string) => catalog.value?.support(id)?.display.label,
  cardName: (id: string) => catalog.value?.card(id)?.display.name,
  supportName: (id: string) => catalog.value?.support(id)?.display.name,
};

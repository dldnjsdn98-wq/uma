/**
 * 보유 selector(DOM-07). 다른 기능은 `@uma/feature-collection/selectors`로만 읽는다(읽기 전용).
 * 시그널을 읽으므로 computed·컴포넌트 안에서 부르면 보유가 바뀔 때 다시 계산된다.
 */
import { computed } from '@preact/signals';
import type { LimitBreak } from '@uma/schema';
import { todayKst, type CardView, type CatalogView, type SupportView } from '@uma/data';
import { isListed } from '@uma/domain/kr-release';
import { krDates } from '@uma/feature-shell/selectors';
import { persisted } from '@uma/runtime';
import { isAssumedOwned } from './assumed.ts';
import {
  collectionData,
  collectionDataError,
  loadCollectionData,
  retryCollectionData,
} from './data.ts';
import { levelOf, supportStatus } from './ownership.ts';
import { CARD_ALIASES } from './search.ts';
import { ownershipStore } from './store.ts';

const store = persisted(ownershipStore);
const cardSet = computed(() => new Set(store.value.value.ownedCards));
/** 보유로 치는 R·SR 목록(글자). 내용이 같으면 바뀌지 않은 것으로 본다 */
const assumedKey = computed(() =>
  (collectionData.value?.catalog.supports ?? [])
    .filter(isAssumedOwned)
    .map((s) => s.id)
    .join(),
);
const ssrMap = computed(() => {
  // 쓰는 쪽은 all()의 Set·Map이 새 객체인지로 보유가 바뀐 것을 안다. 나온 R·SR이 달라져도(날짜, 늦게 읽은
  // 일정 보정) 다시 계산하도록 여기서 함께 읽는다
  void assumedKey.value;
  return new Map<string, LimitBreak>(
    store.value.value.ownedSupports.map((s) => [s.id, s.limitBreak]),
  );
});

export interface OwnershipSnapshot {
  /** 보유한 육성 카드 id */
  cards: ReadonlySet<string>;
  /** 보유한 SSR 서포트 id → 돌파(null = 미입력). R·SR은 들어 있지 않다(`hasSupport`로 본다) */
  ssr: ReadonlyMap<string, LimitBreak>;
}

function supportOf(id: string): SupportView | undefined {
  const d = collectionData.value;
  if (!d) void loadCollectionData().catch(() => undefined);
  return d?.catalog.support(id);
}

/** 보유 화면의 supportStatus와 같은 규칙. 카탈로그를 읽기 전에는 등록한 SSR만 안다 */
function statusOf(id: string) {
  const s = supportOf(id);
  return supportStatus({ id }, ssrMap.value, !!s && isAssumedOwned(s));
}

export const ownership = {
  /**
   * 저장된 보유 목록과 카탈로그를 모두 불러왔는지. 처음 읽을 때 카탈로그 불러오기를 시작한다
   * (다른 조회 없이 ready부터 기다리는 화면도 끝나게). 앱 시작 때도 setup이 미리 불러온다.
   */
  ready: computed(() => {
    const loaded = collectionData.value !== null;
    if (!loaded) void loadCollectionData().catch(() => undefined);
    return store.loaded.value && loaded;
  }),
  /**
   * 보유 데이터(카탈로그·돌파 레벨표) 불러오기 오류. 없으면 null.
   * 실패하면 ready는 false로 남으므로, 화면은 이것을 보고 오류와 [다시 시도]를 띄운다.
   */
  error: computed<unknown | null>(() => collectionDataError.value),
  /** 실패 뒤 새로 불러온다. 누르면 error가 바로 null이 되고, 성공하면 ready가 true가 된다. */
  retry: retryCollectionData,
  /** 육성 카드 보유 */
  hasCard(id: string): boolean {
    return cardSet.value.has(String(id));
  },
  /** 서포트 보유: 한국에 나온 R·SR은 true(안 나온 것은 false), SSR은 체크한 것만 */
  hasSupport(id: string): boolean {
    return statusOf(String(id)) !== undefined;
  },
  /** 서포트 돌파: 미보유 undefined, SSR 미입력 null, 나온 R·SR은 4(풀돌 가정) */
  supportLB(id: string): LimitBreak | undefined {
    return statusOf(String(id))?.limitBreak;
  },
  /** 계산용 레벨 상한: 미보유·모르는 카드 undefined, SSR 미입력은 0돌 레벨 */
  level(id: string): number | undefined {
    const d = collectionData.value;
    const s = supportOf(String(id));
    const lb = ownership.supportLB(id);
    return !d || !s || lb === undefined ? undefined : levelOf(s.rarity, lb, d.limitBreak);
  },
  /** 보유 전체 */
  all(): OwnershipSnapshot {
    return { cards: cardSet.value, ssr: ssrMap.value };
  },
};

/** 육성 카드 별명 표(COL-05): 카드 id → 별명. 보유 검색과 같은 표 */
export { CARD_ALIASES };

/**
 * 카드 별명(수스즈·터보 등). Picker의 keywords에 더해 쓴다:
 * `keywords: [c.nameJa, c.id, ...cardAliases(c.id)]`. 없으면 빈 배열(순수 함수, 시그널 아님)
 */
export function cardAliases(id: string): readonly string[] {
  return CARD_ALIASES[String(id)] ?? [];
}

export interface ListedOptions {
  /** '미출시 포함' 설정 */
  includeUpcoming: boolean;
  /** 오늘(KST). 없으면 지금 KST 날짜 */
  today?: string | undefined;
}

/**
 * 목록·Picker에 보일 육성 카드(DOM-08): 출시·출시(추정) + **보유한 카드는 항상**.
 * `catalog.visibleCards` 대신 쓴다. 보유 시그널을 읽으므로 보유가 바뀌면 다시 계산된다.
 */
export function listedCards(catalog: Pick<CatalogView, 'cards'>, opts: ListedOptions): CardView[] {
  const owned = cardSet.value;
  const base = { includeUpcoming: opts.includeUpcoming, today: opts.today ?? todayKst() };
  // 한국 서버 일정 보정(설정)을 반영한 예상일로 판정한다
  return catalog.cards.filter((c) =>
    isListed(krDates(c.dates), { ...base, owned: owned.has(c.id) }),
  );
}

/** 목록·Picker에 보일 서포트 카드: 출시·출시(추정) + 보유로 등록한 SSR은 항상 */
export function listedSupports(
  catalog: Pick<CatalogView, 'supports'>,
  opts: ListedOptions,
): SupportView[] {
  const owned = ssrMap.value;
  const base = { includeUpcoming: opts.includeUpcoming, today: opts.today ?? todayKst() };
  return catalog.supports.filter((s) =>
    isListed(krDates(s.dates), { ...base, owned: owned.has(s.id) }),
  );
}

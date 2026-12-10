/** 보유 화면이 쓰는 데이터(카탈로그·돌파 레벨표). 처음 필요할 때 한 번 불러온다. */
import { signal } from '@preact/signals';
import { createDataClient, fetchFromBaseUrl, type CatalogView } from '@uma/data';
import type { LimitBreakRow } from '@uma/schema/data';
import { DATA_BASE } from '@uma/runtime';

export interface CollectionData {
  catalog: CatalogView;
  limitBreak: readonly LimitBreakRow[];
}

/** 불러온 데이터(전에는 null) */
export const collectionData = signal<CollectionData | null>(null);
export const collectionDataError = signal<unknown>(null);

let loader: () => Promise<CollectionData> = async () => {
  const client = createDataClient({ fetchJson: fetchFromBaseUrl(DATA_BASE) });
  const [catalog, limitBreak] = await Promise.all([client.catalog(), client.load('limitBreak')]);
  return { catalog, limitBreak: limitBreak.items };
};
let pending: Promise<CollectionData> | null = null;

/** 데이터를 불러온다(같은 요청은 합친다, 실패하면 다음에 다시 시도). */
export function loadCollectionData(): Promise<CollectionData> {
  if (collectionData.value) return Promise.resolve(collectionData.value);
  pending ??= loader().then(
    (d) => {
      collectionData.value = d;
      collectionDataError.value = null;
      return d;
    },
    (e: unknown) => {
      pending = null;
      collectionDataError.value = e;
      throw e;
    },
  );
  return pending;
}

/** 테스트용: 불러오는 함수를 바꾸고 캐시를 비운다. */
export function setCollectionDataLoader(next: () => Promise<CollectionData>): void {
  loader = next;
  pending = null;
  collectionData.value = null;
  collectionDataError.value = null;
}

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

function request(): Promise<CollectionData> {
  const mine: Promise<CollectionData> = loader().then(
    (d) => {
      // 다시 시도 전후의 요청이 둘 다 성공하면 먼저 온 것을 쓴다(같은 파일)
      collectionData.value ??= d;
      collectionDataError.value = null;
      return collectionData.value;
    },
    (e: unknown) => {
      // 다시 시도한 뒤에 온 이전 실패는 화면에 알리지 않는다
      if (pending === mine) {
        pending = null;
        if (!collectionData.value) collectionDataError.value = e;
      }
      throw e;
    },
  );
  return mine;
}

/** 데이터를 불러온다(같은 요청은 합친다, 실패하면 다음에 다시 시도). */
export function loadCollectionData(): Promise<CollectionData> {
  if (collectionData.value) return Promise.resolve(collectionData.value);
  return (pending ??= request());
}

/** 사용자가 누른 다시 시도: 진행 중인 요청에 합치지 않고 새로 불러온다. 오류를 바로 비워 로딩으로 바꾼다. */
export function retryCollectionData(): void {
  if (collectionData.value) return;
  collectionDataError.value = null;
  pending = request();
  pending.catch(() => undefined);
}

/** 테스트용: 불러오는 함수를 바꾸고 캐시를 비운다. */
export function setCollectionDataLoader(next: () => Promise<CollectionData>): void {
  loader = next;
  pending = null;
  collectionData.value = null;
  collectionDataError.value = null;
}

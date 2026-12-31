/**
 * 실행 환경 연결: 저장소·media·Worker, 화면 시그널, intent 왕복.
 */
import { computed, signal } from '@preact/signals';
import { createLogger } from '@uma/core';
import type { IntentResult, MediaId, RoutePath } from '@uma/schema';
import { getStorage, intents, navigate, onRuntimeReady } from '@uma/runtime';
import { mediaOf } from '@uma/storage';
import { visionWorker } from '@uma/workers/vision';
import {
  addMedia,
  createWork,
  deleteWork,
  ensureActive,
  linkFor,
  sortWorks,
  type AddResult,
} from './actions.ts';
import { decodeImage, encodePng, probeImage } from './image-io.ts';
import { stateStore, worksStore, type ReceiptsState, type WorkEntry } from './store.ts';
import type { ReceiptsDeps } from './work-store.ts';

const log = createLogger('receipts');

export const ROUTE = '/receipts';

/** 저장소마다 하나(같은 객체여야 work-store의 저장 순서 잠금이 공유된다) */
const cache = new WeakMap<object, ReceiptsDeps>();

export const deps = (): ReceiptsDeps => {
  const storage = getStorage();
  let d = cache.get(storage);
  if (!d) {
    d = {
      works: storage.keyed(worksStore),
      state: storage.single(stateStore),
      media: mediaOf(storage),
      probe: probeImage,
      decode: decodeImage,
      encode: encodePng,
      stitch: (inputs, opts, signal) =>
        visionWorker().call(
          'stitch',
          { inputs, opts },
          { signal, transfer: inputs.map((i) => i.image.data.buffer as ArrayBuffer) },
        ),
    };
    cache.set(storage, d);
  }
  return d;
};

/** 모든 작업(최근에 고친 순) */
export const works = signal<readonly WorkEntry[]>([]);
const appState = signal<ReceiptsState>({ active: null, receiptNumber: 0 });
export const loaded = signal(false);
export const activeWork = computed(
  () => works.value.find((w) => w.id === appState.value.active) ?? null,
);

let version = 0;
async function reload() {
  const v = ++version;
  const storage = getStorage();
  const [list, state] = await Promise.all([
    storage.keyed(worksStore).list(),
    storage.single(stateStore).get(),
  ]);
  if (v !== version) return;
  works.value = sortWorks(list);
  appState.value = state;
  loaded.value = true;
}

onRuntimeReady((ctx) => {
  const safe = () => {
    if (ctx.storage.isRegistered(worksStore.name) && ctx.storage.isRegistered(stateStore.name))
      reload().catch((e) => log.error('영수증 작업을 불러오지 못했습니다', e));
  };
  ctx.storage.subscribe(worksStore.name, safe);
  ctx.storage.subscribe(stateStore.name, safe);
  safe();
});

// ─── intent 왕복(receipts.openWithImages) ──────────────

type Result = IntentResult<'receipts.openWithImages'>;
/** 작업 id → 보낸 쪽이 기다리는 결과. 앱을 다시 열면 사라진다(그때는 경로 쿼리로 돌려준다) */
const pending = new Map<string, (r: Result) => void>();

/** 넘겨받은 사진으로 새 작업을 연다. 결과는 사용자가 [보내기]·[돌아가기]를 누를 때 돌아간다. */
export async function openWithImages(
  images: readonly MediaId[],
  returnTo?: RoutePath,
  individualName?: string,
): Promise<{ result: Promise<Result>; added: AddResult }> {
  const d = deps();
  const id = await createWork(d, linkFor(returnTo, individualName));
  const added = await addMedia(d, id, images);
  if (!added.added) {
    // 하나도 읽지 못했으면 빈 작업을 남기지 않고 보낸 쪽에 실패로 알린다
    await deleteWork(d, id);
    throw new Error('넘겨받은 사진을 읽지 못했습니다');
  }
  const result = new Promise<Result>((resolve) => pending.set(id, resolve));
  navigate(ROUTE);
  return { result, added };
}

/** 넘겨받은 작업 끝내기: 합성본을 돌려주고(없으면 빈 결과) 원래 화면으로 */
export function finishLinked(workId: string, returnTo: RoutePath, composite?: MediaId): void {
  const resolve = pending.get(workId);
  pending.delete(workId);
  if (resolve) {
    resolve(composite ? { composite } : {});
    navigate(returnTo);
  } else if (composite) {
    // 앱을 다시 연 뒤라 기다리는 쪽이 없다: 경로 쿼리로 알린다
    navigate(returnTo, { query: { receiptComposite: composite } });
  } else navigate(returnTo);
}

/** 작업 삭제(기다리는 쪽이 있으면 빈 결과로 끝낸다) */
export async function removeWork(workId: string): Promise<void> {
  pending.get(workId)?.({});
  pending.delete(workId);
  await deleteWork(deps(), workId);
}

/** 화면을 열 때: 열린 작업이 없으면 빈 독립 작업을 만든다 */
export const ensureWork = () => ensureActive(deps());

/** 인자 평가(factors.addIndividual)가 등록돼 있는지 */
export const canSendToFactors = () => intents.has('factors.addIndividual');

const FACTORS_NAME = '영수증에서 가져온 개체';

/**
 * 독립 작업의 합성본을 인자 평가에 새 개체로 넣고 그 개체 화면으로 이동한다(RCP-04).
 * 합성본 한 장만 보낸다(T12 결정: 합성본이 있으면 합성본 한 장으로 인식). 이름은 현행과 같다.
 */
export async function sendToFactors(composite: MediaId): Promise<string> {
  const { individualId } = await intents.send('factors.addIndividual', {
    images: [composite],
    source: 'receipts',
    name: FACTORS_NAME,
  });
  navigate(`/factors/${encodeURIComponent(individualId)}`);
  return individualId;
}

/**
 * 영수증 작업 저장의 바탕: 주입받는 것(ReceiptsDeps), 변경 잠금, 결과 무효화, 사진 참조 놓기, 작업에서 읽는 값.
 * 이미 있는 작업을 고칠 때는 `mutate`(잠금 안이면 `mutateLocked`)를 쓴다.
 */
import { createLogger } from '@uma/core';
import type { MediaId } from '@uma/schema';
import type { KeyedStore, MediaStore, SingleStore } from '@uma/storage';
import type { RgbaImage, StitchInput, StitchOptions, StitchResult } from '@uma/vision';
import {
  ownerOf,
  workSchema,
  type Entry,
  type ReceiptsState,
  type StitchSummary,
  type Work,
} from './store.ts';

const log = createLogger('receipts');

export interface ProbeResult {
  width: number;
  height: number;
  /** 자동 감지 위치(presets.PROBE_POINT)의 RGB. 읽지 못하면 null */
  rgb: number[] | null;
}

export interface ReceiptsDeps {
  works: KeyedStore<Work>;
  state: SingleStore<ReceiptsState>;
  media: MediaStore;
  /** 원본 화면 자동 감지용 픽셀 */
  probe(blob: Blob): Promise<ProbeResult>;
  /** 원본 해상도 RGBA */
  decode(blob: Blob): Promise<RgbaImage>;
  /** 합성본 → PNG */
  encode(image: RgbaImage): Promise<Blob>;
  /** 이어붙이기 엔진(@uma/vision stitch, 보통 Worker) */
  stitch(inputs: StitchInput[], opts: StitchOptions, signal?: AbortSignal): Promise<StitchResult>;
  now?: () => Date;
}

export const stamp = (deps: ReceiptsDeps) => (deps.now ?? (() => new Date()))().toISOString();

const queues = new WeakMap<object, Promise<unknown>>();

/**
 * 같은 store에 대한 변경을 한 줄로 세운다(입력칸을 빠르게 고쳐도 덮어쓰기 없음).
 * 잠금은 `deps.works` 객체 기준이라 호출하는 쪽은 같은 deps 객체를 재사용해야 한다(state.ts `deps()`).
 */
export function serial<T>(deps: ReceiptsDeps, task: () => Promise<T>): Promise<T> {
  const prev = queues.get(deps.works) ?? Promise.resolve();
  const next = prev.then(task, task);
  queues.set(
    deps.works,
    next.catch(() => undefined),
  );
  return next;
}

/** 사진 구성(사진·영역·제외 여부와 순서) */
const layoutOf = (w: Work) => w.entries.map((e) => [e.mediaId, e.crop, e.skip]);

export const sameLayout = (a: Work, b: Work) =>
  JSON.stringify(layoutOf(a)) === JSON.stringify(layoutOf(b));

/** 합성 결과를 무효로 만드는 입력(사진·영역·순서·모드·보정) */
export const signature = (w: Work) => JSON.stringify([layoutOf(w), w.mode, w.cuts]);

interface MutateOptions {
  /** 사진 구성이 바뀌어도 보정 값을 지우지 않는다(fn이 직접 정함) */
  keepCuts?: boolean;
  /** 입력이 바뀌어도 결과를 남긴다(같은 합성을 뜻하는 변경) */
  keepResult?: boolean;
}

/** 바뀐 입력에 맞춰 보정 값과 결과를 정리한 작업(mutate의 규칙) */
function settle(cur: Work, changed: Work, opts: MutateOptions = {}): Work {
  const next = { ...changed };
  if (!opts.keepCuts && !sameLayout(next, cur)) next.cuts = [];
  if (!opts.keepResult && signature(next) !== signature(cur)) next.result = null;
  return next;
}

/** 작업의 사진이나 합성본 가운데 alive에 없는 것이 있는지 */
export const lostMedia = (w: Work, alive: ReadonlySet<MediaId>) =>
  mediaOfWork(w).some((id) => !alive.has(id));

/** 사라진 사진·합성본을 뺀 작업. 사진이 빠지면 보정 값과 결과도 무효다 */
export function dropLost(w: Work, alive: ReadonlySet<MediaId>): Work {
  return settle(w, {
    ...w,
    entries: w.entries.filter((e) => alive.has(e.mediaId)),
    result: w.result && alive.has(w.result.mediaId) ? w.result : null,
  });
}

/**
 * 작업 하나를 고친다. 입력이 바뀌면 결과를 지우고 합성본 참조를 놓는다.
 * 수동 모드에서 사진 구성·영역이 바뀌면 보정 값도 지운다(기준 위치가 달라지므로).
 */
export function mutate(
  deps: ReceiptsDeps,
  workId: string,
  fn: (w: Work) => Work | null,
  opts: MutateOptions = {},
): Promise<Work | null> {
  return serial(deps, () => mutateLocked(deps, workId, fn, opts));
}

/** 잠금 안에서만 부른다(serial 안에서 다시 serial을 부르면 서로 기다린다) */
export async function mutateLocked(
  deps: ReceiptsDeps,
  workId: string,
  fn: (w: Work) => Work | null,
  opts: MutateOptions = {},
): Promise<Work | null> {
  const cur = await deps.works.get(workId);
  if (!cur) return null;
  const changed = fn(structuredClone(cur));
  if (!changed) return cur;
  const next: Work = { ...settle(cur, changed, opts), updatedAt: stamp(deps) };
  await deps.works.put(workId, workSchema.parse(next));
  if (cur.result && !next.result) await releaseQuiet(deps, cur.result.mediaId, workId);
  return next;
}

/** 작업의 사진 참조를 놓는다. 실패해도 던지지 않는다(남은 참조는 앱 시작 때 정리한다) */
export async function releaseQuiet(deps: ReceiptsDeps, id: MediaId, workId: string) {
  await deps.media.release(id, ownerOf(workId)).catch((e: unknown) => {
    log.warn('사진 참조를 놓지 못했습니다', (e as Error).message);
    return false;
  });
}

/** 작업이 소유한 media id(원본 + 합성본) */
export function mediaOfWork(w: Work): MediaId[] {
  const ids = w.entries.map((e) => e.mediaId);
  if (w.result) ids.push(w.result.mediaId);
  return [...new Set(ids)];
}

/** 합성에 쓰는 사진(수동 모드는 제외 표시를 뺀 목록 순서) */
export function usedEntries(w: Work): Entry[] {
  return w.mode === 'manual' ? w.entries.filter((e) => !e.skip) : w.entries;
}

/** 잘라 낸 원본 높이 합(“Npx 중복 제거”) */
export const removedPixels = (r: StitchSummary) => r.cuts.reduce((a, b) => a + b, 0);

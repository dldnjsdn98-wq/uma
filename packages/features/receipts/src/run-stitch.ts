/**
 * 겹침 검사와 이어붙이기 실행(RCP-03): 원본 읽기 → 엔진 → PNG → 작업에 기록.
 */
import { createLogger } from '@uma/core';
import type { MediaId } from '@uma/schema';
import type { StitchErrorCode, StitchInput, StitchOptions, StitchResult } from '@uma/vision';
import { ownerOf, workSchema, type Entry, type StitchSummary, type Work } from './store.ts';
import { releaseQuiet, serial, signature, stamp, type ReceiptsDeps } from './work-store.ts';

const log = createLogger('receipts');

/** 합성에 쓰는 사진(수동 모드는 제외 표시를 뺀 목록 순서) */
export function usedEntries(w: Work): Entry[] {
  return w.mode === 'manual' ? w.entries.filter((e) => !e.skip) : w.entries;
}

export type RunErrorCode = StitchErrorCode | 'missing' | 'stale' | 'aborted' | 'failed';

export type RunResult =
  { ok: true; result: StitchSummary } | { ok: false; code: RunErrorCode; entries: MediaId[] };

type RunFailure = Extract<RunResult, { ok: false }>;

const failed = (code: RunErrorCode, entries: MediaId[] = []): RunFailure => ({
  ok: false,
  code,
  entries,
});

/**
 * 겹침 검사 후 이어붙이기(RCP-03). 원본을 읽어 엔진에 넘기고, 성공하면 합성본 PNG를 media에 넣어 작업에 기록한다.
 * 실행 중에 작업이 바뀌었으면 결과를 버린다(stale).
 */
export async function runStitch(
  deps: ReceiptsDeps,
  workId: string,
  signal?: AbortSignal,
): Promise<RunResult> {
  const work = await deps.works.get(workId);
  if (!work) return failed('stale');
  const used = usedEntries(work);
  if (used.length < 2)
    return failed(
      'too-few',
      used.map((e) => e.mediaId),
    );
  const sig = signature(work);
  const inputs = await readInputs(deps, used, signal);
  if (!Array.isArray(inputs)) return inputs;
  const opts: StitchOptions =
    work.mode === 'manual' ? { order: used.map((_, i) => i), cuts: work.cuts } : {};
  let r: StitchResult;
  try {
    r = await deps.stitch(inputs, opts, signal);
  } catch (e) {
    if (signal?.aborted) return failed('aborted');
    log.warn('이어붙이기 실패', (e as Error).message);
    return failed('failed');
  }
  if (!r.ok)
    return failed(
      r.code,
      (r.images ?? []).map((i) => used[i]?.mediaId).filter((x): x is string => !!x),
    );
  let png: Blob;
  try {
    png = await deps.encode(r.image);
  } catch (e) {
    log.warn('합성본을 PNG로 바꾸지 못했습니다', (e as Error).message);
    return failed('failed');
  }
  if (signal?.aborted) return failed('aborted');
  const summary = summarize(r, used);
  try {
    const result = await saveComposite(deps, workId, sig, png, summary);
    return result ? { ok: true, result } : failed('stale');
  } catch (e) {
    log.warn('합성본을 저장하지 못했습니다', (e as Error).message);
    return failed('failed');
  }
}

/** 원본을 차례로 읽는다. 읽지 못했거나 취소했으면 실패를 돌려준다 */
async function readInputs(
  deps: ReceiptsDeps,
  used: readonly Entry[],
  signal?: AbortSignal,
): Promise<StitchInput[] | RunFailure> {
  const inputs: StitchInput[] = [];
  for (const e of used) {
    const blob = await deps.media.get(e.mediaId);
    if (!blob) return failed('missing', [e.mediaId]);
    try {
      inputs.push({ image: await deps.decode(blob), crop: e.crop });
    } catch {
      return failed('missing', [e.mediaId]);
    }
    if (signal?.aborted) return failed('aborted');
  }
  return inputs;
}

type NewSummary = Omit<StitchSummary, 'mediaId'>;

/** 엔진 결과의 사진 번호를 media id로 바꾼 요약 */
function summarize(r: Extract<StitchResult, { ok: true }>, used: readonly Entry[]): NewSummary {
  return {
    order: r.order.map((i) => used[i]!.mediaId),
    cuts: r.seams.map((s) => s.cut),
    manual: r.seams.map((s) => !!s.manual),
    duplicates: r.duplicates.map((d) => used[d.index]!.mediaId),
    width: r.width,
    height: r.height,
    resultCrop: r.resultCrop,
    preserve: r.preserve,
  };
}

/**
 * 합성본을 media에 넣고 작업에 기록한다. 실행 중에 작업이 바뀌었으면(sig가 다름) 넣지 않고 null.
 * 넣기·기록을 한 잠금 안에서: 기록에 실패하면 넣은 합성본을 바로 놓는다.
 */
function saveComposite(
  deps: ReceiptsDeps,
  workId: string,
  sig: string,
  png: Blob,
  summary: NewSummary,
): Promise<StitchSummary | null> {
  return serial(deps, async () => {
    const cur = await deps.works.get(workId);
    if (!cur || signature(cur) !== sig) return null;
    const info = await deps.media.put(png, { owner: ownerOf(workId) });
    const next = { ...summary, mediaId: info.id };
    try {
      await deps.works.put(
        workId,
        workSchema.parse({ ...cur, result: next, updatedAt: stamp(deps) }),
      );
    } catch (e) {
      await releaseQuiet(deps, info.id, workId);
      throw e;
    }
    if (cur.result && cur.result.mediaId !== info.id)
      await releaseQuiet(deps, cur.result.mediaId, workId);
    return next;
  });
}

/** 잘라 낸 원본 높이 합(“Npx 중복 제거”) */
export const removedPixels = (r: StitchSummary) => r.cuts.reduce((a, b) => a + b, 0);

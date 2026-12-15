/**
 * 영수증 작업 동작(RCP-01~04). 저장소·media·이미지 입출력·이어붙이기 엔진을 주입받아 테스트에서 바꿔 끼운다.
 * 모든 변경은 바로 store에 쓴다(자동 저장). 사진은 media 저장소에 두고 `receipts:<작업 id>`로 소유한다.
 */
import { createId, createLogger } from '@uma/core';
import type { BackupPayload, BackupSlice, MediaId } from '@uma/schema';
import type { KeyedStore, MediaStore, SingleStore } from '@uma/storage';
import type {
  RgbaImage,
  StitchErrorCode,
  StitchInput,
  StitchOptions,
  StitchResult,
} from '@uma/vision';
import { PRESETS, detectCrop, type PresetId } from './presets.ts';
import {
  ENTRIES_MAX,
  NAME_MAX,
  OWNER_PREFIX,
  ownerOf,
  stateSchema,
  workSchema,
  type Crop,
  type Entry,
  type ReceiptsState,
  type StitchSummary,
  type Work,
  type WorkEntry,
} from './store.ts';

const log = createLogger('receipts');

/** 한 장 상한 */
export const MAX_BYTES = 40 * 1024 * 1024;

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

const stamp = (deps: ReceiptsDeps) => (deps.now ?? (() => new Date()))().toISOString();

// ─── 작업 ───────────────────────────────────────────────

function emptyWork(deps: ReceiptsDeps, link: Work['link']): Work {
  const at = stamp(deps);
  return {
    createdAt: at,
    updatedAt: at,
    link,
    entries: [],
    mode: 'auto',
    cuts: [],
    result: null,
  };
}

/**
 * 같은 store에 대한 변경을 한 줄로 세운다(입력칸을 빠르게 고쳐도 덮어쓰기 없음).
 * 잠금은 `deps.works` 객체 기준이라 호출하는 쪽은 같은 deps 객체를 재사용해야 한다(state.ts `deps()`).
 */
const queues = new WeakMap<object, Promise<unknown>>();
function serial<T>(deps: ReceiptsDeps, task: () => Promise<T>): Promise<T> {
  const prev = queues.get(deps.works) ?? Promise.resolve();
  const next = prev.then(task, task);
  queues.set(
    deps.works,
    next.catch(() => undefined),
  );
  return next;
}

/** 합성 결과를 무효로 만드는 입력(사진·영역·순서·모드·보정) */
const signature = (w: Work) =>
  JSON.stringify([w.entries.map((e) => [e.mediaId, e.crop, e.skip]), w.mode, w.cuts]);

/**
 * 작업 하나를 고친다. 입력이 바뀌면 결과를 지우고 합성본 참조를 놓는다.
 * 수동 모드에서 사진 구성·영역이 바뀌면 보정 값도 지운다(기준 위치가 달라지므로).
 */
interface MutateOptions {
  /** 사진 구성이 바뀌어도 보정 값을 지우지 않는다(fn이 직접 정함) */
  keepCuts?: boolean;
  /** 입력이 바뀌어도 결과를 남긴다(같은 합성을 뜻하는 변경) */
  keepResult?: boolean;
}

function mutate(
  deps: ReceiptsDeps,
  workId: string,
  fn: (w: Work) => Work | null,
  opts: MutateOptions = {},
): Promise<Work | null> {
  return serial(deps, () => mutateLocked(deps, workId, fn, opts));
}

/** 잠금 안에서만 부른다(serial 안에서 다시 serial을 부르면 서로 기다린다) */
async function mutateLocked(
  deps: ReceiptsDeps,
  workId: string,
  fn: (w: Work) => Work | null,
  opts: MutateOptions = {},
): Promise<Work | null> {
  const cur = await deps.works.get(workId);
  if (!cur) return null;
  const changed = fn(structuredClone(cur));
  if (!changed) return cur;
  const next: Work = { ...changed, updatedAt: stamp(deps) };
  const layoutChanged =
    JSON.stringify(next.entries.map((e) => [e.mediaId, e.crop, e.skip])) !==
    JSON.stringify(cur.entries.map((e) => [e.mediaId, e.crop, e.skip]));
  if (layoutChanged && !opts.keepCuts) next.cuts = [];
  const stale = !opts.keepResult && cur.result && signature(next) !== signature(cur);
  if (stale) next.result = null;
  await deps.works.put(workId, workSchema.parse(next));
  if (stale && cur.result) await releaseQuiet(deps, cur.result.mediaId, workId);
  return next;
}

async function releaseQuiet(deps: ReceiptsDeps, id: MediaId, workId: string) {
  await deps.media.release(id, ownerOf(workId)).catch((e: unknown) => {
    log.warn('사진 참조를 놓지 못했습니다', (e as Error).message);
    return false;
  });
}

/** 돌아갈 경로가 있을 때만 연결한다. 이름은 다듬어(공백·길이) 비면 뺀다 */
export function linkFor(returnTo?: string, individualName?: string): Work['link'] {
  if (!returnTo) return null;
  const name = individualName?.trim().slice(0, NAME_MAX);
  return name ? { returnTo, individualName: name } : { returnTo };
}

/** 새 작업을 만들고 연다 */
export async function createWork(deps: ReceiptsDeps, link: Work['link'] = null): Promise<string> {
  const id = createId('r');
  await deps.works.put(id, emptyWork(deps, link));
  await deps.state.update((s) => ({ ...s, active: id }));
  return id;
}

/** 열린 작업 id. 없거나 지워졌으면 빈 독립 작업을 만든다 */
export async function ensureActive(deps: ReceiptsDeps): Promise<string> {
  const { active } = await deps.state.get();
  if (active && (await deps.works.get(active))) return active;
  return createWork(deps);
}

/** "새 영수증 작업": 지금 작업은 목록에 남기고 빈 독립 작업을 연다(이미 빈 독립 작업이면 그대로) */
export async function newWork(deps: ReceiptsDeps): Promise<string> {
  const { active } = await deps.state.get();
  const cur = active ? await deps.works.get(active) : undefined;
  if (active && cur && !cur.link && cur.entries.length === 0) return active;
  return createWork(deps);
}

export async function openWork(deps: ReceiptsDeps, id: string): Promise<boolean> {
  if (!(await deps.works.get(id))) return false;
  await deps.state.update((s) => ({ ...s, active: id }));
  return true;
}

/** 작업을 지우고 사진 참조를 놓는다. 열린 작업이었으면 가장 최근 작업을 연다 */
export async function deleteWork(deps: ReceiptsDeps, id: string): Promise<void> {
  await serial(deps, async () => {
    const w = await deps.works.get(id);
    await deps.works.delete(id);
    if (w) for (const mid of mediaOfWork(w)) await releaseQuiet(deps, mid, id);
  });
  const { active } = await deps.state.get();
  if (active === id) {
    const rest = sortWorks(await deps.works.list());
    await deps.state.update((s) => ({ ...s, active: rest[0]?.id ?? null }));
  }
}

/** 작업이 소유한 media id(원본 + 합성본) */
export function mediaOfWork(w: Work): MediaId[] {
  const ids = w.entries.map((e) => e.mediaId);
  if (w.result) ids.push(w.result.mediaId);
  return [...new Set(ids)];
}

/** 최근에 고친 순 */
export function sortWorks(list: readonly WorkEntry[]): WorkEntry[] {
  return [...list].sort((a, b) => b.value.updatedAt.localeCompare(a.value.updatedAt));
}

// ─── 사진 ───────────────────────────────────────────────

export interface AddResult {
  added: number;
  /** 이미지가 아니거나 읽지 못함 */
  rejected: number;
  tooLarge: number;
  /** 작업에 이미 있음 */
  duplicate: number;
  /** 작업 사진 수 상한 초과 */
  full: number;
}

const emptyAdd = (): AddResult => ({ added: 0, rejected: 0, tooLarge: 0, duplicate: 0, full: 0 });

const GENERIC_NAME = /^(image|clipboard|screenshot)?\.?(png|jpe?g|webp|gif|bmp)?$/i;
const displayName = (b: Blob) => {
  const name = (b as File).name ?? '';
  return GENERIC_NAME.test(name) ? '' : name.slice(0, NAME_MAX);
};

async function probeCrop(deps: ReceiptsDeps, blob: Blob, w: number, h: number): Promise<Crop> {
  try {
    const p = await deps.probe(blob);
    return detectCrop(p.width || w, p.height || h, p.rgb);
  } catch {
    return detectCrop(w, h, null);
  }
}

async function appendLocked(deps: ReceiptsDeps, workId: string, entries: Entry[]) {
  let appended: Entry[] = [];
  await mutateLocked(deps, workId, (w) => {
    const have = new Set(w.entries.map((e) => e.mediaId));
    appended = entries.filter((e) => !have.has(e.mediaId)).slice(0, ENTRIES_MAX - w.entries.length);
    if (!appended.length) return null;
    return { ...w, entries: [...w.entries, ...appended] };
  });
  return appended;
}

/** 파일을 작업에 더한다(media에 넣고 원본 화면이면 프리셋을 적용). */
export async function addFiles(
  deps: ReceiptsDeps,
  workId: string,
  files: readonly Blob[],
): Promise<AddResult> {
  const r = emptyAdd();
  const work = await deps.works.get(workId);
  if (!work) return { ...r, rejected: files.length };
  let room = ENTRIES_MAX - work.entries.length;
  const owner = ownerOf(workId);
  for (const file of files) {
    if (!file.type.startsWith('image/')) {
      r.rejected++;
      continue;
    }
    if (file.size > MAX_BYTES) {
      r.tooLarge++;
      continue;
    }
    if (room <= 0) {
      r.full++;
      continue;
    }
    // 넣기·목록 추가를 한 잠금 안에서(시작 때 정리와 겹쳐 참조를 잃지 않게)
    const outcome = await serial(deps, async (): Promise<keyof AddResult> => {
      let mediaId: MediaId | null = null;
      try {
        const info = await deps.media.put(file, { owner });
        mediaId = info.id;
        const crop = await probeCrop(deps, file, info.width, info.height);
        const added = await appendLocked(deps, workId, [
          {
            mediaId,
            name: displayName(file),
            width: info.width,
            height: info.height,
            crop,
            skip: false,
          },
        ]);
        if (added.length) return 'added';
        await releaseQuiet(deps, mediaId, workId);
        return 'duplicate';
      } catch (e) {
        log.warn('사진을 추가하지 못했습니다', (e as Error).message);
        if (mediaId) await releaseQuiet(deps, mediaId, workId);
        return 'rejected';
      }
    });
    if (outcome === 'added') room--;
    r[outcome]++;
  }
  return r;
}

/** 다른 기능이 넘긴 사진을 작업에 더한다: retain 후 읽고, 못 읽으면 바로 release */
export async function addMedia(
  deps: ReceiptsDeps,
  workId: string,
  ids: readonly MediaId[],
): Promise<AddResult> {
  const r = emptyAdd();
  const owner = ownerOf(workId);
  for (const id of [...new Set(ids)]) {
    // 확인·retain·추가를 한 잠금 안에서(같은 사진을 동시에 넣어도 참조를 잘못 놓지 않게)
    const outcome = await serial(deps, async (): Promise<keyof AddResult> => {
      const work = await deps.works.get(workId);
      if (!work) return 'rejected';
      if (work.entries.some((e) => e.mediaId === id)) return 'duplicate';
      if (work.entries.length >= ENTRIES_MAX) return 'full';
      try {
        await deps.media.retain(id, owner);
      } catch (e) {
        log.warn('넘겨받은 사진이 없습니다', (e as Error).message);
        return 'rejected';
      }
      try {
        const [info, blob] = await Promise.all([deps.media.info(id), deps.media.get(id)]);
        if (!info || !blob) throw new Error('사진을 읽지 못했습니다');
        const crop = await probeCrop(deps, blob, info.width, info.height);
        await appendLocked(deps, workId, [
          { mediaId: id, name: '', width: info.width, height: info.height, crop, skip: false },
        ]);
        return 'added';
      } catch (e) {
        log.warn('넘겨받은 사진을 읽지 못했습니다', (e as Error).message);
        await releaseQuiet(deps, id, workId);
        return 'rejected';
      }
    });
    r[outcome]++;
  }
  return r;
}

export async function removeEntry(deps: ReceiptsDeps, workId: string, mediaId: MediaId) {
  let removed = false;
  await mutate(deps, workId, (w) => {
    if (!w.entries.some((e) => e.mediaId === mediaId)) return null;
    removed = true;
    return { ...w, entries: w.entries.filter((e) => e.mediaId !== mediaId) };
  });
  // 합성본이 같은 사진일 수는 없으므로 원본 참조만 놓는다
  if (removed) await releaseQuiet(deps, mediaId, workId);
}

/** 목록에서 앞(-1)·뒤(+1)로 옮긴다 */
export function moveEntry(deps: ReceiptsDeps, workId: string, mediaId: MediaId, delta: -1 | 1) {
  return mutate(deps, workId, (w) => {
    const i = w.entries.findIndex((e) => e.mediaId === mediaId);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= w.entries.length) return null;
    const entries = [...w.entries];
    [entries[i], entries[j]] = [entries[j]!, entries[i]!];
    return { ...w, entries };
  });
}

/** 영역을 고친다. 바뀐 칸만 받아 저장된 최신 값에 합친다(빠르게 여러 칸을 고쳐도 서로 덮지 않게) */
export function setCrop(
  deps: ReceiptsDeps,
  workId: string,
  mediaId: MediaId,
  patch: Partial<Crop>,
) {
  return mutate(deps, workId, (w) => {
    const e = w.entries.find((x) => x.mediaId === mediaId);
    if (!e) return null;
    const crop = { ...e.crop, ...patch };
    if (JSON.stringify(e.crop) === JSON.stringify(crop)) return null;
    e.crop = crop;
    return w;
  });
}

/** 모든 사진에 프리셋 영역을 적용한다 */
export function applyPreset(deps: ReceiptsDeps, workId: string, preset: PresetId) {
  return mutate(deps, workId, (w) => ({
    ...w,
    entries: w.entries.map((e) => ({ ...e, crop: { ...PRESETS[preset] } })),
  }));
}

export function setSkip(deps: ReceiptsDeps, workId: string, mediaId: MediaId, skip: boolean) {
  return mutate(deps, workId, (w) => {
    const e = w.entries.find((x) => x.mediaId === mediaId);
    if (!e || e.skip === skip) return null;
    e.skip = skip;
    return w;
  });
}

/**
 * 모드 전환. 자동 결과가 있는 상태에서 수동으로 바꾸면 그 순서로 목록을 다시 놓고
 * 같은 사진은 제외로 표시하고, 이음매 보정 칸에 자동으로 찾은 값을 채운다(그대로 고쳐 쓰게).
 */
export function setMode(deps: ReceiptsDeps, workId: string, mode: Work['mode']) {
  return mutate(
    deps,
    workId,
    (w) => {
      if (w.mode === mode) return null;
      // 자동은 제외 표시를 쓰지 않으므로 지운다(화면과 합성 입력이 어긋나지 않게)
      if (mode === 'auto')
        return { ...w, mode, cuts: [], entries: w.entries.map((e) => ({ ...e, skip: false })) };
      const r = w.result;
      if (!r) return { ...w, mode, cuts: [] };
      const byId = new Map(w.entries.map((e) => [e.mediaId, e]));
      const ordered = r.order.map((id) => byId.get(id)).filter((e): e is Entry => !!e);
      const rest = w.entries
        .filter((e) => !r.order.includes(e.mediaId))
        .map((e) => ({ ...e, skip: true }));
      return {
        ...w,
        mode,
        entries: [...ordered.map((e) => ({ ...e, skip: false })), ...rest],
        cuts: [...r.cuts],
      };
    },
    // 수동으로 바꿀 때는 결과 순서·찾은 값을 그대로 채우므로 같은 합성이다: 결과를 남긴다
    { keepCuts: true, keepResult: mode === 'manual' },
  );
}

/** 수동 모드 k번째 이음매 보정(px). null이면 자동으로 찾기 */
export function setCut(deps: ReceiptsDeps, workId: string, seam: number, cut: number | null) {
  return mutate(deps, workId, (w) => {
    if (w.mode !== 'manual') return null;
    const seams = Math.max(0, w.entries.filter((e) => !e.skip).length - 1);
    if (seam < 0 || seam >= seams) return null;
    const cuts = Array.from({ length: seams }, (_, k) => w.cuts[k] ?? null);
    const v = cut === null ? null : Math.max(0, Math.round(cut));
    if (cuts[seam] === v) return null;
    cuts[seam] = v;
    return { ...w, cuts };
  });
}

/** 합성에 쓰는 사진(수동 모드는 제외 표시를 뺀 목록 순서) */
export function usedEntries(w: Work): Entry[] {
  return w.mode === 'manual' ? w.entries.filter((e) => !e.skip) : w.entries;
}

// ─── 이어붙이기 ─────────────────────────────────────────

export type RunErrorCode = StitchErrorCode | 'missing' | 'stale' | 'aborted' | 'failed';

export type RunResult =
  { ok: true; result: StitchSummary } | { ok: false; code: RunErrorCode; entries: MediaId[] };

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
  if (!work) return { ok: false, code: 'stale', entries: [] };
  const used = usedEntries(work);
  if (used.length < 2) return { ok: false, code: 'too-few', entries: used.map((e) => e.mediaId) };
  const sig = signature(work);
  const inputs: StitchInput[] = [];
  for (const e of used) {
    const blob = await deps.media.get(e.mediaId);
    if (!blob) return { ok: false, code: 'missing', entries: [e.mediaId] };
    try {
      inputs.push({ image: await deps.decode(blob), crop: e.crop });
    } catch {
      return { ok: false, code: 'missing', entries: [e.mediaId] };
    }
    if (signal?.aborted) return { ok: false, code: 'aborted', entries: [] };
  }
  const opts: StitchOptions =
    work.mode === 'manual' ? { order: used.map((_, i) => i), cuts: work.cuts } : {};
  let r: StitchResult;
  try {
    r = await deps.stitch(inputs, opts, signal);
  } catch (e) {
    if (signal?.aborted) return { ok: false, code: 'aborted', entries: [] };
    log.warn('이어붙이기 실패', (e as Error).message);
    return { ok: false, code: 'failed', entries: [] };
  }
  if (!r.ok) {
    return {
      ok: false,
      code: r.code,
      entries: (r.images ?? []).map((i) => used[i]?.mediaId).filter((x): x is string => !!x),
    };
  }
  let blob: Blob;
  try {
    blob = await deps.encode(r.image);
  } catch (e) {
    log.warn('합성본을 PNG로 바꾸지 못했습니다', (e as Error).message);
    return { ok: false, code: 'failed', entries: [] };
  }
  if (signal?.aborted) return { ok: false, code: 'aborted', entries: [] };
  const summary: Omit<StitchSummary, 'mediaId'> = {
    order: r.order.map((i) => used[i]!.mediaId),
    cuts: r.seams.map((s) => s.cut),
    manual: r.seams.map((s) => !!s.manual),
    duplicates: r.duplicates.map((d) => used[d.index]!.mediaId),
    width: r.width,
    height: r.height,
    resultCrop: r.resultCrop,
    preserve: r.preserve,
  };
  const owner = ownerOf(workId);
  let saved: StitchSummary | null;
  try {
    // 넣기·기록을 한 잠금 안에서: 기록에 실패하면 넣은 합성본을 바로 놓는다
    saved = await serial(deps, async () => {
      const cur = await deps.works.get(workId);
      if (!cur || signature(cur) !== sig) return null;
      const info = await deps.media.put(blob, { owner });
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
  } catch (e) {
    log.warn('합성본을 저장하지 못했습니다', (e as Error).message);
    return { ok: false, code: 'failed', entries: [] };
  }
  if (!saved) return { ok: false, code: 'stale', entries: [] };
  return { ok: true, result: saved };
}

/** 잘라 낸 원본 높이 합(“Npx 중복 제거”) */
export const removedPixels = (r: StitchSummary) => r.cuts.reduce((a, b) => a + b, 0);

// ─── PNG 저장 번호 ───────────────────────────────────────

export async function nextReceiptName(deps: ReceiptsDeps): Promise<string> {
  const { receiptNumber } = await deps.state.get();
  return `영수증${receiptNumber + 1}.png`;
}

/** 저장에 성공하면 번호를 올린다 */
export async function commitReceiptNumber(deps: ReceiptsDeps): Promise<void> {
  await deps.state.update((s) => ({ ...s, receiptNumber: s.receiptNumber + 1 }));
}

// ─── 정리 ───────────────────────────────────────────────

/**
 * 앱 시작 때: 작업이 없는 영수증 참조를 놓고, 사진이 사라진 항목·결과를 작업에서 뺀다.
 * 지난 실행에서 끊긴 삭제·합성이 남긴 찌꺼기를 치운다.
 */
export function reconcileReceipts(deps: ReceiptsDeps): Promise<number> {
  // 사진 넣기·합성 기록과 같은 잠금 안에서: 막 넣은 사진의 참조를 놓지 않게
  return serial(deps, () => reconcileLocked(deps));
}

async function reconcileLocked(deps: ReceiptsDeps): Promise<number> {
  const works = await deps.works.list();
  const owned = new Map(works.map((w) => [ownerOf(w.id), new Set(mediaOfWork(w.value))]));
  let fixed = 0;
  const infos = await deps.media.list();
  const alive = new Set(infos.map((i) => i.id));
  for (const info of infos)
    for (const owner of info.owners)
      if (owner.startsWith(OWNER_PREFIX) && !owned.get(owner)?.has(info.id)) {
        await deps.media.release(info.id, owner);
        fixed++;
      }
  for (const { id, value } of works) {
    const lost = value.entries.some((e) => !alive.has(e.mediaId));
    const lostResult = value.result && !alive.has(value.result.mediaId);
    if (!lost && !lostResult) continue;
    fixed++;
    await mutateLocked(deps, id, (w) => ({
      ...w,
      entries: w.entries.filter((e) => alive.has(e.mediaId)),
      result: lostResult ? null : w.result,
    }));
  }
  return fixed;
}

// ─── 백업 ───────────────────────────────────────────────

const EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/avif': 'avif',
};

interface BackupDataV1 {
  state: ReceiptsState;
  works: { id: string; value: Work }[];
  /** media id → 백업 안 경로 */
  media: Record<string, string>;
}

function parseBackup(payload: BackupPayload): BackupDataV1 {
  if (payload.version !== 1) throw new Error(`알 수 없는 영수증 백업 형식(v${payload.version})`);
  const data = payload.data as Partial<BackupDataV1> | null;
  if (!data || !Array.isArray(data.works) || typeof data.media !== 'object' || !data.media)
    throw new Error('영수증 백업 형식이 잘못됐습니다');
  const paths = new Set((payload.media ?? []).map((m) => m.path));
  const ids = new Set<string>();
  const works = data.works.map((row, i) => {
    if (!row || typeof row.id !== 'string' || !row.id || ids.has(row.id))
      throw new Error(`영수증 백업 ${i + 1}번째 작업의 id가 잘못됐습니다`);
    ids.add(row.id);
    const value = workSchema.parse(row.value);
    for (const mid of mediaOfWork(value)) {
      const p = data.media![mid];
      if (typeof p !== 'string' || !paths.has(p))
        throw new Error(`영수증 백업 ${i + 1}번째 작업의 사진이 없습니다`);
    }
    return { id: row.id, value };
  });
  const state = stateSchema.parse(data.state);
  return {
    state: { ...state, active: state.active && ids.has(state.active) ? state.active : null },
    works,
    media: data.media as Record<string, string>,
  };
}

/** BackupSlice `receipts`: 작업·번호는 data, 원본·합성본은 media/receipts/<mediaId>.<확장자> */
export function receiptsBackupSlice(getDeps: () => ReceiptsDeps): BackupSlice {
  return {
    id: 'receipts',
    title: '영수증 작업',
    version: 1,
    async export() {
      const deps = getDeps();
      const works: BackupDataV1['works'] = [];
      const paths: Record<string, string> = {};
      const media: NonNullable<BackupPayload['media']> = [];
      for (const { id, value } of await deps.works.list()) {
        let complete = true;
        for (const mid of mediaOfWork(value)) {
          if (paths[mid]) continue;
          const blob = await deps.media.get(mid);
          if (!blob) {
            complete = false;
            break;
          }
          paths[mid] = `${mid}.${EXT[blob.type] ?? 'bin'}`;
          media.push({ path: paths[mid], blob });
        }
        if (complete) works.push({ id, value });
      }
      const state = await deps.state.get();
      return { version: 1, data: { state, works, media: paths } satisfies BackupDataV1, media };
    },
    async validate(payload) {
      parseBackup(payload);
    },
    async import(payload) {
      const deps = getDeps();
      const data = parseBackup(payload);
      const blobs = new Map((payload.media ?? []).map((m) => [m.path, m.blob]));
      await serial(deps, async () => {
        await deps.works.clear();
        await deps.media.releaseOwners(OWNER_PREFIX);
        for (const { id, value } of data.works) {
          try {
            for (const mid of mediaOfWork(value))
              await deps.media.put(blobs.get(data.media[mid]!)!, { id: mid, owner: ownerOf(id) });
            await deps.works.put(id, value);
          } catch (e) {
            log.warn(`영수증 작업을 복원하지 못했습니다: ${id}`, (e as Error).message);
            for (const mid of mediaOfWork(value)) await releaseQuiet(deps, mid, id);
          }
        }
      });
      await deps.state.set(data.state);
    },
  };
}

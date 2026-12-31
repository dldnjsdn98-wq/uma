/**
 * 영수증 작업 동작(RCP-01·02·04): 작업 만들기·열기·지우기, 사진 넣기·영역·순서·모드, PNG 번호, 정리.
 * 모든 변경은 바로 store에 쓴다(자동 저장). 사진은 media 저장소에 두고 `receipts:<작업 id>`로 소유한다.
 */
import { createId, createLogger } from '@uma/core';
import type { MediaId } from '@uma/schema';
import { PRESETS, detectCrop, type PresetId } from './presets.ts';
import {
  ENTRIES_MAX,
  NAME_MAX,
  OWNER_PREFIX,
  ownerOf,
  type Crop,
  type Entry,
  type Work,
  type WorkEntry,
} from './store.ts';
import {
  dropLost,
  mediaOfWork,
  mutate,
  mutateLocked,
  releaseQuiet,
  sameLayout,
  serial,
  stamp,
  usedEntries,
  type ReceiptsDeps,
} from './work-store.ts';

const log = createLogger('receipts');

/** 한 장 상한 */
const MAX_BYTES = 40 * 1024 * 1024;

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
        // 넣은 사진은 늘 새 id라 중복일 수 없다: 그사이 정원이 찼거나 작업이 지워졌다
        await releaseQuiet(deps, mediaId, workId);
        return (await deps.works.get(workId)) ? 'full' : 'rejected';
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

/** 수동 모드 k번째 이음매 보정(px)을 저장된 최신 작업에서 정한 값으로 바꾼다(undefined면 그대로) */
function updateCut(
  deps: ReceiptsDeps,
  workId: string,
  seam: number,
  pick: (w: Work) => number | null | undefined,
) {
  return mutate(deps, workId, (w) => {
    if (w.mode !== 'manual') return null;
    const seams = Math.max(0, usedEntries(w).length - 1);
    if (seam < 0 || seam >= seams) return null;
    const cuts = Array.from({ length: seams }, (_, k) => w.cuts[k] ?? null);
    const cut = pick(w);
    if (cut === undefined) return null;
    const v = cut === null ? null : Math.max(0, Math.round(cut));
    if (cuts[seam] === v) return null;
    cuts[seam] = v;
    return { ...w, cuts };
  });
}

/** k번째 이음매 보정을 정한다. null이면 자동으로 찾기 */
export function setCut(deps: ReceiptsDeps, workId: string, seam: number, cut: number | null) {
  return updateCut(deps, workId, seam, () => cut);
}

/**
 * k번째 이음매 보정을 delta만큼 늘리거나 줄인다. 보정이 없으면 지난 결과에서 찾은 값부터 센다.
 * 저장된 최신 값에 더하므로 저장이 끝나기 전에 연달아 눌러도 누른 만큼 바뀐다.
 * 그사이 사진 구성이 화면(shown)과 달라졌으면 보정의 기준이 없어졌으니 그대로 둔다.
 */
export function nudgeCut(deps: ReceiptsDeps, shown: WorkEntry, seam: number, delta: number) {
  return updateCut(deps, shown.id, seam, (w) =>
    sameLayout(w, shown.value) ? (w.cuts[seam] ?? w.result?.cuts[seam] ?? 0) + delta : undefined,
  );
}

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

/** 잠금 안에서만 부른다 */
export async function reconcileLocked(deps: ReceiptsDeps): Promise<number> {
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
    if (mediaOfWork(value).every((mid) => alive.has(mid))) continue;
    fixed++;
    await mutateLocked(deps, id, (w) => dropLost(w, alive));
  }
  return fixed;
}

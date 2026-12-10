/**
 * 사진 등록 화면 상태(모듈 수준 시그널 — 화면을 오가도 작업이 남는다. 새로고침하면 사라진다).
 */
import { batch, computed, signal } from '@preact/signals';
import { createId } from '@uma/core';
import { ASSET_BASE, intents } from '@uma/runtime';
import { absoluteAssetBase, visionWorker, type VisionProgress } from '@uma/workers/vision';
import { isAbort } from '@uma/workers';
import type { ImportKind } from './catalog.ts';
import { cropTooSmall, decodeImage, preparePhoto, type PhotoCrop } from './image-io.ts';
import { m } from './messages.ts';
import {
  addPhoto,
  clearResults,
  emptyReview,
  removePhoto as removeFromReview,
  selectedIds,
  setPhotoResult,
  type ReviewState,
} from './review.ts';

export interface Photo {
  id: string;
  name: string;
  source: ImageBitmap;
  crop: PhotoCrop;
  /** 마지막 대조에 쓴 자르고 줄인 그림(후보 썸네일) */
  matched?: ImageBitmap;
  /** 마지막 대조의 자르기(바뀌면 다시 대조 필요) */
  matchedCrop?: PhotoCrop;
}

export const kind = signal<ImportKind>('cards');
export const photos = signal<Photo[]>([]);
export const activePhoto = signal<string | null>(null);
export const review = signal<ReviewState>(emptyReview());
export const status = signal<{ text: string; tone?: 'error' } | null>(null);
export const progress = signal<{ value?: number; max?: number } | null>(null);
export const running = signal(false);
export const showDetail = signal(false);

export const selectedCount = computed(() => selectedIds(review.value).length);
export const photoIndex = (id: string | null): number =>
  photos.value.findIndex((p) => p.id === id) + 1;

let controller: AbortController | null = null;

export async function addFiles(files: readonly File[]): Promise<void> {
  const added: Photo[] = [];
  let failed = false;
  for (const f of files) {
    if (!f.type.startsWith('image/')) continue;
    try {
      const source = await decodeImage(f);
      added.push({
        id: createId('photo'),
        name: f.name || m.photo.photoN(photos.value.length + added.length + 1),
        source,
        crop: { top: 0, bottom: 0 },
      });
    } catch {
      failed = true;
    }
  }
  batch(() => {
    if (added.length) {
      photos.value = [...photos.value, ...added];
      activePhoto.value = added[0]!.id;
      let r = review.value;
      for (const p of added) r = addPhoto(r, p.id);
      review.value = r;
    }
    status.value = failed ? { text: m.photo.unreadable, tone: 'error' } : null;
  });
}

export function setCrop(id: string, crop: PhotoCrop): void {
  photos.value = photos.value.map((p) => (p.id === id ? { ...p, crop } : p));
}

/** 사진 하나를 뺀다: 그 사진의 결과만 지운다(IMP-01 개선) */
export function removePhoto(id: string): void {
  if (running.value) return;
  const p = photos.value.find((x) => x.id === id);
  p?.source.close();
  p?.matched?.close();
  batch(() => {
    const rest = photos.value.filter((x) => x.id !== id);
    photos.value = rest;
    review.value = removeFromReview(review.value, id);
    if (activePhoto.value === id) activePhoto.value = rest[0]?.id ?? null;
  });
}

export function setKind(k: ImportKind): void {
  if (running.value || k === kind.value) return;
  batch(() => {
    kind.value = k;
    review.value = clearResults(review.value);
    for (const p of photos.value) delete p.matchedCrop;
    status.value = null;
  });
}

const sameCrop = (a?: PhotoCrop, b?: PhotoCrop) =>
  !!a && !!b && a.top === b.top && a.bottom === b.bottom;

/** 아직 대조하지 않았거나 자르기가 바뀐 사진 */
export const stalePhotos = computed(() =>
  photos.value.filter((p) => !sameCrop(p.crop, p.matchedCrop)),
);

/** 대조: 바뀐 사진만 한 장씩 Worker로 보낸다(Worker·템플릿은 재사용) */
export async function run(): Promise<void> {
  const list = stalePhotos.value;
  if (running.value || !list.length) return;
  if (list.some((p) => cropTooSmall(p.crop))) {
    status.value = { text: m.photo.tooSmall, tone: 'error' };
    return;
  }
  controller = new AbortController();
  const signal_ = controller.signal;
  running.value = true;
  const started = performance.now();
  const assetBase = absoluteAssetBase(ASSET_BASE);
  try {
    for (let i = 0; i < list.length; i++) {
      const p = list[i]!;
      status.value = { text: m.photo.preparing(i + 1, list.length) };
      progress.value = {};
      const prepared = await preparePhoto(p.source, p.crop);
      const r = await visionWorker().call(
        'matchOwnership',
        { image: prepared.image, kind: kind.value, assetBase },
        {
          signal: signal_,
          transfer: [prepared.image.data.buffer as ArrayBuffer],
          onProgress: (d) => {
            const pr = d as VisionProgress;
            if (pr.stage === 'templates')
              status.value = { text: m.photo.templates(i + 1, list.length) };
            if (pr.stage === 'match') {
              status.value = { text: m.photo.matching(i + 1, list.length, pr.done, pr.total) };
              progress.value = { value: pr.done, max: pr.total };
            }
          },
        },
      );
      batch(() => {
        p.matched?.close();
        const updated: Photo = { ...p, matched: prepared.bitmap, matchedCrop: { ...p.crop } };
        photos.value = photos.value.map((x) => (x.id === p.id ? updated : x));
        review.value = setPhotoResult(review.value, p.id, r.groups);
      });
    }
    const sec = ((performance.now() - started) / 1000).toFixed(1);
    status.value = { text: m.photo.done(sec, countVisible()) };
  } catch (e) {
    if (isAbort(e)) status.value = { text: m.photo.cancelled };
    else {
      const code = (e as { code?: string }).code ?? '';
      status.value = {
        text: code.startsWith('templates') ? m.photo.templatesFailed : m.photo.failed,
        tone: 'error',
      };
    }
  } finally {
    running.value = false;
    progress.value = null;
    controller = null;
  }
}

function countVisible(): number {
  const seen = new Set(review.value.rows.map((r) => r.id));
  return seen.size;
}

export function cancel(): void {
  controller?.abort();
}

/** 선택한 항목을 보유에 반영(합집합). 서포트 돌파는 모름(null) */
export async function apply(): Promise<{ ok: true; added: number } | { ok: false; text: string }> {
  const ids = selectedIds(review.value);
  if (!ids.length) return { ok: false, text: '' };
  if (!intents.has('collection.applyOwnership')) return { ok: false, text: m.review.noCollection };
  try {
    const payload =
      kind.value === 'cards'
        ? { cards: ids, supports: [] }
        : { cards: [], supports: ids.map((id) => ({ id, limitBreak: null })) };
    const r = await intents.send('collection.applyOwnership', payload);
    return { ok: true, added: r.added + r.changed };
  } catch {
    return { ok: false, text: m.review.applyFailed };
  }
}

/** 화면을 완전히 비운다(사진 메모리 해제) */
export function resetAll(): void {
  cancel();
  for (const p of photos.value) {
    p.source.close();
    p.matched?.close();
  }
  batch(() => {
    photos.value = [];
    activePhoto.value = null;
    review.value = emptyReview();
    status.value = null;
  });
}

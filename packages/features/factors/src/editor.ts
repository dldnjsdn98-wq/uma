/**
 * 개체 편집 규칙(FAC-03~06, 순수). 화면은 이 함수로 새 개체 값을 만들고 저장은 actions가 한다.
 * - 인자가 바뀌면 "전체 목록 확인"(complete)을 푼다
 * - 사진 인식은 이전 인식 행만 바꾸고 직접 넣은 행은 둔다
 * - 확인(reviewed)은 이름이 있고 별이 1~3이며 충돌이 없을 때만 켤 수 있다
 */
import { createId } from '@uma/core';
import {
  isValidStars,
  mergeFactors,
  parseFactorText,
  suggestFactorName,
  type FactorCatalog,
} from '@uma/domain/factors';
import type { FactorCrop, FactorEntry, FactorIndividual } from '@uma/schema/factors';
import type { RecognizedRow } from './recognize/recognize.ts';

const touched = (ind: FactorIndividual, factors: FactorEntry[]): FactorIndividual => ({
  ...ind,
  factors,
  complete: false,
});

const isOcr = (f: FactorEntry) =>
  f.origin === 'ocr' || f.sources.some((s) => s.startsWith('사진 '));

/** 인식 결과 반영: 이전 인식 행을 새 후보로 바꾸고 한 개체 안에서 합친다 */
export function applyRecognized(
  ind: FactorIndividual,
  rows: readonly RecognizedRow[],
  catalog: FactorCatalog,
): { individual: FactorIndividual; duplicates: number; added: number } {
  const kept = ind.factors.filter((f) => !isOcr(f));
  const fresh = rows.map((r) => suggestFactorName({ ...r, id: createId('r') }, catalog));
  const { factors, duplicates } = mergeFactors([...kept, ...fresh], catalog);
  return { individual: touched(ind, factors), duplicates, added: fresh.length };
}

/** 인식한 줄을 더하기만 한다(누구 것인지 물어본 사진, D167) */
export const addRecognized = (
  ind: FactorIndividual,
  rows: readonly RecognizedRow[],
  catalog: FactorCatalog,
): FactorIndividual => {
  const fresh = rows.map((r) => suggestFactorName({ ...r, id: createId('r') }, catalog));
  return touched(ind, mergeFactors([...ind.factors, ...fresh], catalog).factors);
};

/** 텍스트 줄 추가(FAC-04) */
export function addText(
  ind: FactorIndividual,
  text: string,
  catalog: FactorCatalog,
): { individual: FactorIndividual; added: number } {
  const rows = parseFactorText(text, { source: '텍스트', makeId: () => createId('r') }).map((r) =>
    suggestFactorName(r, catalog),
  );
  if (!rows.length) return { individual: ind, added: 0 };
  return {
    individual: touched(ind, mergeFactors([...ind.factors, ...rows], catalog).factors),
    added: rows.length,
  };
}

/** 직접 입력할 빈 줄 */
export const blankEntry = (): FactorEntry => ({
  id: createId('r'),
  name: '',
  stars: null,
  reviewed: false,
  sources: ['직접 입력'],
  origin: 'manual',
});

export function addBlank(ind: FactorIndividual): { individual: FactorIndividual; id: string } {
  const row = blankEntry();
  return { individual: touched(ind, [...ind.factors, row]), id: row.id };
}

export type EntryPatch = Partial<Pick<FactorEntry, 'name' | 'stars' | 'category' | 'reviewed'>> & {
  /** 분류를 자동으로 되돌림 */
  autoCategory?: boolean;
};

/** 칩 수정(FAC-05): 이름·별·분류를 바꾸면 충돌 표시를 지운다. 확인은 유효할 때만 */
export function updateEntry(
  ind: FactorIndividual,
  id: string,
  patch: EntryPatch,
): FactorIndividual {
  return touched(
    ind,
    ind.factors.map((f) => {
      if (f.id !== id) return f;
      const next: FactorEntry = { ...f };
      const changed =
        (patch.name !== undefined && patch.name !== f.name) ||
        (patch.stars !== undefined && patch.stars !== f.stars) ||
        (patch.category !== undefined && patch.category !== f.category) ||
        patch.autoCategory === true;
      if (patch.name !== undefined) next.name = patch.name.trim().slice(0, 200);
      if (patch.stars !== undefined) next.stars = patch.stars;
      if (patch.autoCategory) delete next.category;
      else if (patch.category !== undefined) next.category = patch.category;
      if (changed || patch.stars !== undefined) {
        delete next.conflict;
        delete next.variants;
      }
      const want = patch.reviewed ?? (changed ? false : f.reviewed);
      next.reviewed = want && !!next.name && isValidStars(next.stars) && !next.conflict;
      return next;
    }),
  );
}

export function removeEntry(ind: FactorIndividual, id: string): FactorIndividual {
  return touched(
    ind,
    ind.factors.filter((f) => f.id !== id),
  );
}

/** 이름이 있고 별이 유효하며 충돌이 없는 행을 모두 확인(FAC-06). 개체 완료는 따로 */
export function confirmAll(ind: FactorIndividual): { individual: FactorIndividual; count: number } {
  let count = 0;
  const factors = ind.factors.map((f) => {
    if (f.reviewed || !f.name.trim() || !isValidStars(f.stars) || f.conflict) return f;
    count++;
    return { ...f, reviewed: true };
  });
  return { individual: count ? { ...ind, factors } : ind, count };
}

/** 사진이 바뀌면 합성본을 버리고 "전체 목록 확인"을 푼다 */
const withImages = (ind: FactorIndividual, images: string[]): FactorIndividual => ({
  ...ind,
  images,
  composite: null,
  complete: false,
});

/** 첫 사진이고 아직 자르지 않았으면 자동 자르기를 해 본다 */
export const wantsAutoCrop = (ind: FactorIndividual) =>
  ind.images.length === 0 && Object.values(ind.imageSettings.crop).every((v) => v === 0);

/** 사진을 끝에 더한다. crop이 있으면 자르기도 바꾼다 */
export function withPhoto(
  ind: FactorIndividual,
  id: string,
  crop: FactorCrop | null,
): FactorIndividual {
  const next = withImages(ind, [...ind.images, id]);
  return crop ? { ...next, imageSettings: { ...ind.imageSettings, crop } } : next;
}

export const withoutPhoto = (ind: FactorIndividual, id: string) =>
  withImages(
    ind,
    ind.images.filter((x) => x !== id),
  );

/** 자르기 일부를 바꾼다. 남는 영역이 없으면 null(바꾸지 않음) */
export function patchCrop(
  ind: FactorIndividual,
  patch: Partial<FactorCrop>,
): FactorIndividual | null {
  const crop = { ...ind.imageSettings.crop, ...patch };
  if (crop.top + crop.bottom >= 100 || crop.left + crop.right >= 100) return null;
  return { ...ind, imageSettings: { ...ind.imageSettings, crop } };
}

/**
 * 사진 한 장을 다른 개체로 분리(FAC-02). 새 개체는 그 사진만 갖고, 지금 개체는 사진을 빼고
 * 모든 인자를 다시 확인하게 한다(어느 사진의 인자인지 섞였을 수 있음).
 */
export function splitPhoto(
  ind: FactorIndividual,
  mediaId: string,
  make: (init: Partial<FactorIndividual>) => FactorIndividual,
): { current: FactorIndividual; split: FactorIndividual } {
  const index = ind.images.indexOf(mediaId);
  const split = make({
    name: `${ind.name} · 분리 ${index + 1}`.slice(0, 200),
    images: [mediaId],
    imageSettings: ind.imageSettings,
    source: ind.source,
  });
  const current: FactorIndividual = {
    ...withoutPhoto(ind, mediaId),
    factors: ind.factors.map((f) => ({ ...f, reviewed: false })),
  };
  return { current, split };
}

/** 저장 전 정리: 빈 이름 행을 빼고 한 개체 안에서 합친다 */
export function normalizeForSave(
  ind: FactorIndividual,
  catalog: FactorCatalog | null,
): FactorIndividual {
  const rows = ind.factors.filter((f) => f.name.trim());
  const factors = catalog ? mergeFactors(rows, catalog).factors : rows;
  return { ...ind, name: ind.name.trim() || '새 개체', factors };
}

/** 영수증으로 보낼 때 함께 넘기는 개체 이름(RCP-01 "평가 개체: {이름}"). 비어 있으면 넘기지 않는다 */
export function receiptsIndividualName(ind: Pick<FactorIndividual, 'name'>): string | undefined {
  return ind.name.trim() || undefined;
}

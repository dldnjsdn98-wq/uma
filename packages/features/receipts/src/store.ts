import { z } from 'zod';
import { defineStore } from '@uma/storage';

/** 자르기 상한(%): 한쪽에서 90%까지 */
export const CROP_MAX = 90;
export const NAME_MAX = 120;
/** 한 작업에 넣을 수 있는 사진 수(같은 사진 포함). 합성은 서로 다른 사진 10장까지 */
export const ENTRIES_MAX = 20;

export const cropSchema = z.object({
  top: z.number().min(0).max(CROP_MAX),
  bottom: z.number().min(0).max(CROP_MAX),
  left: z.number().min(0).max(CROP_MAX),
  right: z.number().min(0).max(CROP_MAX),
});
export type Crop = z.infer<typeof cropSchema>;

export const entrySchema = z.object({
  /** `@uma/storage` media id(작업 안에서 유일) */
  mediaId: z.string().min(1),
  /** 파일 이름(붙여넣기·보관함 사진은 빈 문자열) */
  name: z.string().max(NAME_MAX),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  crop: cropSchema,
  /** 수동 모드에서 합성에 쓰지 않음 */
  skip: z.boolean(),
});
export type Entry = z.infer<typeof entrySchema>;

/** 마지막으로 성공한 합성 */
export const resultSchema = z.object({
  /** 합성본 PNG(media) */
  mediaId: z.string().min(1),
  /** 위→아래 사진(media id) */
  order: z.array(z.string()),
  /** 이음매별 아래 사진에서 잘라 낸 원본 높이(px) */
  cuts: z.array(z.number().int().nonnegative()),
  /** 이음매별 수동 보정 여부 */
  manual: z.array(z.boolean()),
  /** 같은 사진이라 뺀 사진(media id) */
  duplicates: z.array(z.string()),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  /** 합성본 안에서 목록이 차지하는 영역(%) — 인자 인식으로 넘길 때 쓴다 */
  resultCrop: cropSchema,
  /** 헤더·푸터를 한 번씩 남겼는지(모든 사진의 원본 폭이 같을 때) */
  preserve: z.boolean(),
});
export type StitchSummary = z.infer<typeof resultSchema>;

/** 다른 기능에서 넘어온 작업(receipts.openWithImages) */
export const linkSchema = z.object({
  /** 끝나면 돌아갈 경로 */
  returnTo: z.string().max(500),
  /** 넘긴 쪽의 평가 개체 이름(receipts.openWithImages `individualName`). 없으면 "넘겨받은 작업" */
  individualName: z.string().max(NAME_MAX).optional(),
});

export const workSchema = z.object({
  /** ISO 시각(UTC) */
  createdAt: z.string(),
  updatedAt: z.string(),
  link: linkSchema.nullable(),
  entries: z.array(entrySchema).max(ENTRIES_MAX),
  /** auto: 순서·겹침 자동 / manual: 목록 순서 + 이음매별 보정 */
  mode: z.enum(['auto', 'manual']),
  /** 수동 모드 이음매별 보정(잘라 낼 원본 높이 px). null = 자동으로 찾기 */
  cuts: z.array(z.number().int().nonnegative().nullable()),
  result: resultSchema.nullable(),
});
export type Work = z.infer<typeof workSchema>;
export interface WorkEntry {
  id: string;
  value: Work;
}

/** 영수증 작업(키 = 작업 id). 고칠 때마다 바로 저장한다(RCP 자동 저장). */
export const worksStore = defineStore<Work>({
  kind: 'keyed',
  name: 'receipts.works',
  version: 1,
  schema: workSchema,
});

export const stateSchema = z.object({
  /** 화면에 열린 작업 */
  active: z.string().nullable(),
  /** 마지막으로 저장한 PNG 번호(`영수증{N}.png`) */
  receiptNumber: z.number().int().nonnegative(),
});
export type ReceiptsState = z.infer<typeof stateSchema>;

export const stateStore = defineStore<ReceiptsState>({
  name: 'receipts',
  version: 1,
  schema: stateSchema,
  defaults: () => ({ active: null, receiptNumber: 0 }),
});

/** media 소유자 이름 */
export const OWNER_PREFIX = 'receipts:';
export const ownerOf = (workId: string) => `${OWNER_PREFIX}${workId}`;

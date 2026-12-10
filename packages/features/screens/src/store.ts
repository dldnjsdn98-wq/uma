import { z } from 'zod';
import { defineStore } from '@uma/storage';

/** 어디서 들어왔는지(정렬·필터용이 아니라 기록용) */
export const SCREEN_SOURCES = ['file', 'paste', 'drop', 'folder', 'backup'] as const;
export type ScreenSource = (typeof SCREEN_SOURCES)[number];

export const TAG_MAX = 24;
export const TAGS_PER_ITEM = 12;
export const MEMO_MAX = 500;
export const NAME_MAX = 120;

export const screenItemSchema = z.object({
  /** `@uma/storage` media id. 원본·썸네일은 media 저장소에 있다 */
  mediaId: z.string().min(1),
  name: z.string().max(NAME_MAX),
  /** ISO 시각(UTC). 표시는 KST */
  createdAt: z.string(),
  tags: z.array(z.string().min(1).max(TAG_MAX)).max(TAGS_PER_ITEM),
  memo: z.string().max(MEMO_MAX),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  size: z.number().int().nonnegative(),
  source: z.enum(SCREEN_SOURCES),
});
export type ScreenItem = z.infer<typeof screenItemSchema>;
export interface ScreenEntry {
  id: string;
  value: ScreenItem;
}

/** 보관한 사진 레코드(키 = 항목 id). 사진 하나 = 레코드 하나(배열 통째 쓰기 없음). */
export const screensStore = defineStore<ScreenItem>({
  kind: 'keyed',
  name: 'screens.items',
  version: 1,
  schema: screenItemSchema,
});

/** media 소유자 이름 */
export const OWNER_PREFIX = 'screens:';
export const ownerOf = (itemId: string) => `${OWNER_PREFIX}${itemId}`;

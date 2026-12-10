import { z } from 'zod';
import { defineStore } from '@uma/storage';

/** 앱 설정(store: shell.settings). 다른 기능은 selectors.ts로만 읽는다. */
export const settingsSchema = z.object({
  /** 미출시·출시일 미확인 카드도 보이기(APP-04). 기본 꺼짐 */
  includeUnreleased: z.boolean(),
  theme: z.enum(['system', 'light', 'dark']),
  /** 개발 중(preview) 기능을 메뉴에 보이기 */
  showPreview: z.boolean(),
  /** 마지막으로 연 화면('/'로 들어오면 여기로) */
  lastRoute: z.string().nullable(),
});

export type AppSettings = z.infer<typeof settingsSchema>;

export const settingsStore = defineStore<AppSettings>({
  name: 'shell.settings',
  version: 1,
  schema: settingsSchema,
  defaults: () => ({
    includeUnreleased: false,
    theme: 'system',
    showPreview: false,
    lastRoute: null,
  }),
});

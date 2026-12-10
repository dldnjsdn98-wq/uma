import { z } from 'zod';
import { defineStore } from '@uma/storage';
import { DEFAULT_THEME_ID } from '@uma/ui';

/** 앱 설정(store: shell.settings). 다른 기능은 selectors.ts로만 읽는다. */
export const settingsSchema = z.object({
  /** 미출시·출시일 미확인 카드도 보이기(APP-04). 기본 꺼짐 */
  includeUnreleased: z.boolean(),
  /** 테마(토큰 묶음) id. 지금은 'racecourse' 하나(docs/05 10장) */
  uiTheme: z.string(),
  /** 색 모드 */
  colorMode: z.enum(['system', 'light', 'dark']),
  /** 앱 기본 밀도. 표가 많은 화면은 기능이 따로 조밀로 둔다 */
  density: z.enum(['comfortable', 'compact']),
  /** 사이드바 접힘 */
  sidebarCollapsed: z.boolean(),
  /** 개발 중(preview) 기능을 메뉴에 보이기 */
  showPreview: z.boolean(),
  /** 마지막으로 연 화면('/'로 들어오면 여기로) */
  lastRoute: z.string().nullable(),
});

export type AppSettings = z.infer<typeof settingsSchema>;

/** v1(T00 첫 판): density·sidebarCollapsed 없음, 색 모드 이름이 theme */
const v1Schema = z.object({
  includeUnreleased: z.boolean(),
  theme: z.enum(['system', 'light', 'dark']),
  showPreview: z.boolean(),
  lastRoute: z.string().nullable(),
});
/** v2: + density·sidebarCollapsed */
const v2Schema = v1Schema.extend({
  density: z.enum(['comfortable', 'compact']),
  sidebarCollapsed: z.boolean(),
});

export const settingsStore = defineStore<AppSettings>({
  name: 'shell.settings',
  version: 3,
  schema: settingsSchema,
  defaults: () => ({
    includeUnreleased: false,
    uiTheme: DEFAULT_THEME_ID,
    colorMode: 'system',
    density: 'comfortable',
    sidebarCollapsed: false,
    showPreview: false,
    lastRoute: null,
  }),
  migrations: {
    2: (prev) => ({ ...v1Schema.parse(prev), density: 'comfortable', sidebarCollapsed: false }),
    3: (prev) => {
      const { theme, ...rest } = v2Schema.parse(prev);
      return { ...rest, colorMode: theme, uiTheme: DEFAULT_THEME_ID };
    },
  },
});

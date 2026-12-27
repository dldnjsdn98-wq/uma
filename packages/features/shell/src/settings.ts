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
  /** 화면에서는 "인식 진단": 인식 진단 줄·로그와, 출시하지 않은(preview) 기능을 켠다 */
  showPreview: z.boolean(),
  /** 마지막으로 연 화면('/'로 들어오면 여기로) */
  lastRoute: z.string().nullable(),
  /**
   * 안드로이드 버블: 이벤트 화면이 뜨면 어떻게 알릴지(TRN-07). 기본 배지만(v5) — 자동 펼침은 패널이
   * 훈련 버튼·서포트 아이콘을 가려(실기기 APK 108) 사용자가 고를 때만
   */
  bubbleAlert: z.enum(['expand', 'badge', 'vibrate']),
  /** 안드로이드 버블: 자동으로 펼친 패널을 몇 초 뒤 접을지(0 = 접지 않음, 기본) */
  bubbleCollapseSec: z.number().int().min(0).max(120),
  /** 안드로이드: 스킬 습득 화면의 목표 스킬 줄에 색 테두리 그리기(TRN-12). 기본 켜짐 */
  skillOutlines: z.boolean(),
  /** 안드로이드: 화면 공유로 연결하면 앱을 뒤로 보내 게임으로 간다(T19b). 기본 켜짐 */
  leaveOnConnect: z.boolean(),
});

export type AppSettings = z.infer<typeof settingsSchema>;
export type BubbleAlert = AppSettings['bubbleAlert'];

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
/** v6: 연결하면 게임으로 가기 없음 */
const v6Schema = settingsSchema.omit({ leaveOnConnect: true });
/** v4·v5: 스킬 화면 테두리 없음. 칸은 같고 v4는 버블 기본값이 자동 펼침 */
const v5Schema = v6Schema.omit({ skillOutlines: true });
/** v3: 색 모드 이름이 colorMode, + uiTheme (버블 설정 없음) */
const v3Schema = v5Schema.omit({ bubbleAlert: true, bubbleCollapseSec: true });

export const settingsStore = defineStore<AppSettings>({
  name: 'shell.settings',
  version: 7,
  schema: settingsSchema,
  defaults: () => ({
    includeUnreleased: false,
    uiTheme: DEFAULT_THEME_ID,
    colorMode: 'system',
    density: 'comfortable',
    sidebarCollapsed: false,
    showPreview: false,
    lastRoute: null,
    bubbleAlert: 'badge',
    bubbleCollapseSec: 0,
    skillOutlines: true,
    leaveOnConnect: true,
  }),
  migrations: {
    2: (prev) => ({ ...v1Schema.parse(prev), density: 'comfortable', sidebarCollapsed: false }),
    3: (prev) => {
      const { theme, ...rest } = v2Schema.parse(prev);
      return { ...rest, colorMode: theme, uiTheme: DEFAULT_THEME_ID };
    },
    4: (prev) => ({ ...v3Schema.parse(prev), bubbleAlert: 'expand', bubbleCollapseSec: 0 }),
    // v4 기본값(자동 펼침·접지 않음) 그대로면 새 기본값(배지만)으로. 바꾼 적이 있으면(다른 값) 그대로 둔다
    5: (prev) => {
      const v = v5Schema.parse(prev);
      return v.bubbleAlert === 'expand' && v.bubbleCollapseSec === 0
        ? { ...v, bubbleAlert: 'badge' }
        : v;
    },
    6: (prev) => ({ ...v5Schema.parse(prev), skillOutlines: true }),
    7: (prev) => ({ ...v6Schema.parse(prev), leaveOnConnect: true }),
  },
});

import { z } from 'zod';
import { defineStore } from '@uma/storage';
import { IsoDate } from '@uma/schema/data';
import { DEFAULT_THEME_ID } from '@uma/ui';

/** 한·일 격차 보정 날짜 쌍(DOM-08): 같은 콘텐츠의 일본 서버 날짜와 한국 서버 날짜 */
export const krJpPairSchema = z.object({ jpDate: IsoDate, krDate: IsoDate }).strict();
export type KrJpPair = z.infer<typeof krJpPairSchema>;
/** 보정 날짜 쌍을 이만큼까지 둔다 */
export const KR_JP_PAIRS_MAX = 30;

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
  /** 안드로이드 버블: 이벤트 화면이 뜨면 어떻게 알릴지(TRN-07). 기본 자동 펼침 */
  bubbleAlert: z.enum(['expand', 'badge', 'vibrate']),
  /** 안드로이드 버블: 자동으로 펼친 패널을 몇 초 뒤 접을지(0 = 접지 않음, 기본) */
  bubbleCollapseSec: z.number().int().min(0).max(120),
  /** 한·일 격차 사용자 보정(DOM-08). 일본 날짜순, 같은 일본 날짜는 하나만. 기본 없음 */
  krJpAnchors: z.array(krJpPairSchema).max(KR_JP_PAIRS_MAX),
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
/** v4: + 버블 설정(격차 보정 없음) */
const v4Schema = settingsSchema.omit({ krJpAnchors: true });
/** v3: 색 모드 이름이 colorMode, + uiTheme (버블 설정 없음) */
const v3Schema = v4Schema.omit({ bubbleAlert: true, bubbleCollapseSec: true });

export const settingsStore = defineStore<AppSettings>({
  name: 'shell.settings',
  version: 5,
  schema: settingsSchema,
  defaults: () => ({
    includeUnreleased: false,
    uiTheme: DEFAULT_THEME_ID,
    colorMode: 'system',
    density: 'comfortable',
    sidebarCollapsed: false,
    showPreview: false,
    lastRoute: null,
    bubbleAlert: 'expand',
    bubbleCollapseSec: 0,
    krJpAnchors: [],
  }),
  migrations: {
    2: (prev) => ({ ...v1Schema.parse(prev), density: 'comfortable', sidebarCollapsed: false }),
    3: (prev) => {
      const { theme, ...rest } = v2Schema.parse(prev);
      return { ...rest, colorMode: theme, uiTheme: DEFAULT_THEME_ID };
    },
    4: (prev) => ({ ...v3Schema.parse(prev), bubbleAlert: 'expand', bubbleCollapseSec: 0 }),
    5: (prev) => ({ ...v4Schema.parse(prev), krJpAnchors: [] }),
  },
});

/** 날짜 쌍을 넣는다: 같은 일본 날짜는 새 값으로 바꾸고 일본 날짜순으로 정렬한다 */
export function upsertKrJpPair(pairs: readonly KrJpPair[], pair: KrJpPair): KrJpPair[] {
  return [...pairs.filter((p) => p.jpDate !== pair.jpDate), pair].sort((a, b) =>
    a.jpDate.localeCompare(b.jpDate),
  );
}

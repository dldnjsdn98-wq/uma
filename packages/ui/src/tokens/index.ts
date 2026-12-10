import { cssVar } from './names.ts';

export * from './names.ts';
export { defineTheme, themeToCss, installTheme, type ThemeDefinition } from './theme.ts';
export { THEMES, DEFAULT_THEME_ID, getTheme, racecourse } from './themes/index.ts';
export { FONTS, installFonts, type FontRegistration } from './fonts.ts';

/**
 * 코드에서 쓰는 토큰 참조(의미 이름). 예: SVG fill `color.accent`.
 * 값은 테마가 정한다 — 여기 hex를 쓰지 않는다.
 */
export const color = {
  bg: cssVar('bg'),
  surface: cssVar('surface'),
  surfaceHover: cssVar('surface-hover'),
  line: cssVar('line'),
  lineStrong: cssVar('line-strong'),
  text: cssVar('text'),
  textMuted: cssVar('text-muted'),
  textSubtle: cssVar('text-subtle'),
  primary: cssVar('primary'),
  accent: cssVar('accent'),
  accentSoft: cssVar('accent-soft'),
  /** 인자 색: 정보 색 전용 */
  factor: {
    stat: cssVar('factor-stat'),
    aptitude: cssVar('factor-aptitude'),
    unique: cssVar('factor-unique'),
    skill: cssVar('factor-skill'),
  },
  ok: cssVar('ok'),
  warn: cssVar('warn'),
  danger: cssVar('danger'),
} as const;

export const space = {
  0: '0',
  1: cssVar('space-1'),
  2: cssVar('space-2'),
  3: cssVar('space-3'),
  4: cssVar('space-4'),
  6: cssVar('space-6'),
  8: cssVar('space-8'),
  12: cssVar('space-12'),
} as const;

export const radius = {
  sm: cssVar('radius-sm'),
  md: cssVar('radius-md'),
  lg: cssVar('radius-lg'),
  full: cssVar('radius-full'),
} as const;

export const text = {
  xs: cssVar('text-xs'),
  sm: cssVar('text-sm'),
  md: cssVar('text-md'),
  lg: cssVar('text-lg'),
  xl: cssVar('text-xl'),
  '2xl': cssVar('text-2xl'),
  '3xl': cssVar('text-3xl'),
} as const;

export const font = { family: { base: cssVar('font-base') } } as const;

/** 반응형 기준(px). CSS 미디어 쿼리에는 같은 값을 직접 쓴다(변수 불가). */
export const breakpoint = { compact: 640, wide: 1024 } as const;

/** 썸네일 크기 단계(docs/05 5.3) */
export const THUMB_SIZES = [32, 48, 72, 112] as const;
export type ThumbSize = (typeof THUMB_SIZES)[number];

export type ColorMode = 'system' | 'light' | 'dark';
export type Density = 'comfortable' | 'compact';

/** <html data-theme>으로 색 모드를 바꾼다. system이면 OS 설정을 따른다. */
export function applyColorMode(
  mode: ColorMode,
  root: HTMLElement = document.documentElement,
): void {
  if (mode === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', mode);
}

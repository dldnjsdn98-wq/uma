/**
 * 디자인 토큰 이름(코드에서 쓸 때). 실제 값은 styles/tokens.css에 있다.
 * 예: 차트 선 색 `color.factor.blue`, SVG fill 등.
 */
export const color = {
  paper: 'var(--uma-paper)',
  surface: 'var(--uma-surface)',
  surface2: 'var(--uma-surface-2)',
  rail: 'var(--uma-rail)',
  railStrong: 'var(--uma-rail-strong)',
  ink: 'var(--uma-ink)',
  onInk: 'var(--uma-on-ink)',
  muted: 'var(--uma-muted)',
  subtle: 'var(--uma-subtle)',
  brass: 'var(--uma-brass)',
  brassSoft: 'var(--uma-brass-soft)',
  /** 인자 색: 정보 색 전용(청 스탯, 적 적성, 녹 고유, 흰 스킬) */
  factor: {
    blue: 'var(--uma-factor-blue)',
    red: 'var(--uma-factor-red)',
    green: 'var(--uma-factor-green)',
    white: 'var(--uma-factor-white)',
  },
  ok: 'var(--uma-ok)',
  warn: 'var(--uma-warn)',
  danger: 'var(--uma-danger)',
} as const;

/** 간격(4px 단위) */
export const space = {
  0: '0',
  1: 'var(--uma-space-1)',
  2: 'var(--uma-space-2)',
  3: 'var(--uma-space-3)',
  4: 'var(--uma-space-4)',
  6: 'var(--uma-space-6)',
  8: 'var(--uma-space-8)',
  12: 'var(--uma-space-12)',
} as const;

/** 모서리 위계: 칩·입력 sm(4) / 이미지 카드 md(8) / 드로어·팝오버 lg(12) */
export const radius = {
  sm: 'var(--uma-radius-sm)',
  md: 'var(--uma-radius-md)',
  lg: 'var(--uma-radius-lg)',
  full: 'var(--uma-radius-full)',
} as const;

/** 글자 크기 단계: 12 / 14 / 16 / 19 / 23 / 28 / 40 */
export const text = {
  xs: 'var(--uma-text-xs)',
  sm: 'var(--uma-text-sm)',
  md: 'var(--uma-text-md)',
  lg: 'var(--uma-text-lg)',
  xl: 'var(--uma-text-xl)',
  '2xl': 'var(--uma-text-2xl)',
  '3xl': 'var(--uma-text-3xl)',
} as const;

/** 반응형 기준(px). CSS에서는 같은 값을 미디어 쿼리에 직접 쓴다. */
export const breakpoint = {
  /** 이하이면 폰 레이아웃(하단 탭·시트) */
  compact: 640,
  /** 이상이면 사이드바 펼침 기본 */
  wide: 1024,
} as const;

/** 썸네일 크기 단계(docs/05 5.3) */
export const THUMB_SIZES = [32, 48, 72, 112] as const;
export type ThumbSize = (typeof THUMB_SIZES)[number];

export type ThemeMode = 'system' | 'light' | 'dark';
export type Density = 'comfortable' | 'compact';

/** <html data-theme>을 바꿔 테마를 적용한다. system이면 OS 설정을 따른다. */
export function applyTheme(mode: ThemeMode, root: HTMLElement = document.documentElement): void {
  if (mode === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', mode);
}

/**
 * 디자인 토큰. 실제 값은 styles/tokens.css의 CSS 변수에 있고,
 * 여기는 코드에서 변수 이름을 안전하게 쓰기 위한 목록이다(예: 차트 색).
 */
export const color = {
  bg: 'var(--uma-color-bg)',
  surface: 'var(--uma-color-surface)',
  surfaceRaised: 'var(--uma-color-surface-raised)',
  surfaceSunken: 'var(--uma-color-surface-sunken)',
  border: 'var(--uma-color-border)',
  text: 'var(--uma-color-text)',
  textMuted: 'var(--uma-color-text-muted)',
  primary: 'var(--uma-color-primary)',
  primaryText: 'var(--uma-color-on-primary)',
  accent: 'var(--uma-color-accent)',
  success: 'var(--uma-color-success)',
  warning: 'var(--uma-color-warning)',
  danger: 'var(--uma-color-danger)',
  info: 'var(--uma-color-info)',
  /** 서포트 유형 색(스피드·스태미나·파워·근성·지능·친구·그룹) */
  type: {
    speed: 'var(--uma-color-type-speed)',
    stamina: 'var(--uma-color-type-stamina)',
    power: 'var(--uma-color-type-power)',
    guts: 'var(--uma-color-type-guts)',
    wit: 'var(--uma-color-type-wit)',
    friend: 'var(--uma-color-type-friend)',
    group: 'var(--uma-color-type-group)',
  },
} as const;

export const space = {
  0: '0',
  1: 'var(--uma-space-1)',
  2: 'var(--uma-space-2)',
  3: 'var(--uma-space-3)',
  4: 'var(--uma-space-4)',
  5: 'var(--uma-space-5)',
  6: 'var(--uma-space-6)',
  8: 'var(--uma-space-8)',
} as const;

export const radius = {
  sm: 'var(--uma-radius-sm)',
  md: 'var(--uma-radius-md)',
  lg: 'var(--uma-radius-lg)',
  full: 'var(--uma-radius-full)',
} as const;

/** 반응형 기준(px). CSS에서는 같은 값을 미디어 쿼리에 직접 쓴다. */
export const breakpoint = {
  /** 이보다 좁으면 폰 레이아웃(하단 탭·한 열) */
  compact: 640,
  /** 이보다 넓으면 사이드 내비 고정 */
  wide: 1024,
} as const;

export type ThemeMode = 'system' | 'light' | 'dark';

/** <html data-theme>을 바꿔 테마를 적용한다. system이면 OS 설정을 따른다. */
export function applyTheme(mode: ThemeMode, root: HTMLElement = document.documentElement): void {
  if (mode === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', mode);
}

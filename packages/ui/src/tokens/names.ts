/**
 * 토큰 이름 목록 — 기능·컴포넌트가 쓸 수 있는 **의미 이름**만 있다(docs/05 10장).
 * CSS 변수는 `--uma-<이름>`. 원시 색 이름(brass, paper …)은 테마 파일 안에서만 쓴다.
 */

/** 색 토큰: 테마의 light·dark가 각각 모두 채워야 한다. */
export const COLOR_TOKENS = [
  // 바탕·면·선
  'bg',
  'surface',
  'surface-hover',
  'line',
  'line-strong',
  'overlay',
  // 가로로 넘치는 표의 가장자리 그림자(스크롤 힌트)
  'scroll-shadow',
  // 글자
  'text',
  'text-muted',
  'text-subtle',
  // 주요 버튼(채운 버튼·선택된 쪽 번호 등)
  'primary',
  'primary-hover',
  'on-primary',
  // 뒤집힌 면(토스트·툴팁)
  'inverse',
  'on-inverse',
  // 강조(유일한 강조색: 별·현재 목표·선택·핵심 숫자)
  'accent',
  'accent-strong',
  'accent-soft',
  'on-accent',
  'focus',
  // 인자 색: 정보 전용(청 스탯·적 적성·녹 고유·흰 스킬)
  'factor-stat',
  'factor-aptitude',
  'factor-unique',
  'factor-skill',
  // 상태(아이콘·글자와 함께만)
  'ok',
  'ok-soft',
  'warn',
  'warn-soft',
  'danger',
  'danger-soft',
  'on-danger',
  // 돌파 마름모(이미지 위)
  'limit-break-on',
  'limit-break-off',
  'limit-break-bg',
  // 대표 요소 선
  'rail-line',
  'rail-post',
  'pedigree-line',
  // 그림자(떠 있는 요소)
  'shadow-float',
] as const;
export type ColorToken = (typeof COLOR_TOKENS)[number];

/** 크기·글꼴·움직임 토큰: 테마의 scale이 모두 채워야 한다. */
export const SCALE_TOKENS = [
  'font-base',
  'text-xs',
  'text-sm',
  'text-md',
  'text-lg',
  'text-xl',
  'text-2xl',
  'text-3xl',
  /** 문장 제목(PageHeader kind="sentence")과 버블 창의 문장 제목 */
  'text-sentence',
  'text-sentence-sm',
  'weight-regular',
  'weight-strong',
  /** 문장 제목·덩어리 제목·큰 버튼 */
  'weight-bold',
  'weight-heavy',
  'leading',
  'tracking-tight',
  'space-1',
  'space-2',
  'space-3',
  'space-4',
  'space-6',
  'space-8',
  'space-12',
  'radius-sm',
  'radius-md',
  'radius-lg',
  'radius-full',
  'duration-fast',
  'duration',
  'ease',
  'rail-line-width',
  'pedigree-line-width',
  'control-h',
  /** 화면의 주요 버튼(Button lg) */
  'action-h',
  'row-h',
  'row-pad',
  'touch-min',
  'sidebar-w',
  'sidebar-w-collapsed',
  'topbar-h',
  'bottom-nav-h',
  'content-max',
  'drawer-w',
  'z-nav',
  'z-drawer',
  'z-popover',
  'z-dialog',
  'z-toast',
  'z-tooltip',
] as const;
export type ScaleToken = (typeof SCALE_TOKENS)[number];

/** 밀도 "조밀"에서 바뀌는 토큰 */
export const DENSITY_TOKENS = ['control-h', 'row-h', 'row-pad'] as const;
export type DensityToken = (typeof DENSITY_TOKENS)[number];

export type Token = ColorToken | ScaleToken;

/** `var(--uma-<이름>)` */
export const cssVar = (name: Token): string => `var(--uma-${name})`;

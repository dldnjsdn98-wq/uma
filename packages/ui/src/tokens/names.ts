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

  // ── 재질(docs/05 5.1) ──────────────────────────
  // 유리: 떠 있는 것의 바탕. 흐림을 못 쓰면 glass가 glass-solid 값으로 저절로 바뀐다(theme.ts)
  'glass',
  'glass-solid',
  'glass-line',
  /** 유리 위 보조 글자. 유리 컴포넌트 안에서는 text-muted가 이 값이 되므로 직접 쓸 일은 드물다 */
  'text-on-glass-muted',
  'text-on-glass-subtle',
  // 입체: 누르는 것의 면·테두리·아래 턱
  'primary-face',
  'primary-line',
  'primary-edge',
  'key',
  'key-line',
  'key-line-hover',
  'key-edge',
  'danger-face',
  'danger-edge',
  // 황동 명판(현재 목표)
  'accent-surface',
  'accent-edge',
  'on-accent-surface',
  'on-accent-surface-muted',
  // 홈(파인 자리): 세그먼트 바탕·게이지·입력칸
  'groove',
  'groove-line',
  'gauge-track',
  'field',
  // 카드 6칸의 받침
  'tray',
  'on-tray',
  'cell-edge',
  // 게이지 채움, 켜진 스위치·체크
  'gauge',
  'check',
  'on-check',
  // 평면 패널의 테두리
  'panel-line',
  // 알림(토스트)
  'toast',
  'toast-solid',
  'toast-line',
  'on-toast',
  'toast-icon',
  // 카드 유형: 글자·아이콘 색과 옅은 바탕(-soft). 색만으로 구분하지 않는다
  'type-speed',
  'type-speed-soft',
  'type-stamina',
  'type-stamina-soft',
  'type-power',
  'type-power-soft',
  'type-guts',
  'type-guts-soft',
  'type-wit',
  'type-wit-soft',
  'type-friend',
  'type-friend-soft',
  // 재질을 만드는 그림자
  'shadow-groove',
  'shadow-segment',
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
  // 역할로 고르는 글자 크기. 테마마다 단계가 달라도 역할은 같다
  /** 배지·하단 탭·카드 칸(가장 작은 글자) */
  'text-2xs',
  'text-body',
  /** 패널·구역·드로어 제목 */
  'text-heading',
  /** 화면 제목 */
  'text-title',
  /** 버블 창의 제목 */
  'text-title-glass',
  /** 큰 버튼(lg) */
  'text-action',
  'weight-regular',
  'weight-strong',
  'weight-heavy',
  'weight-heading',
  'leading',
  'leading-title',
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
  /** 칸·칩·입력칸 / 버튼 / 패널 / 유리 창. 안쪽 모서리는 바깥보다 작다 */
  'radius-cell',
  'radius-key',
  'radius-panel',
  'radius-glass',
  'duration-fast',
  'duration',
  'ease',
  'icon-stroke',
  /** 인자 칩의 색 표시: 왼쪽 막대의 굵기와 점의 지름(테마는 둘 중 하나를 쓴다) */
  'factor-bar',
  'factor-bar-mix',
  'factor-dot',
  'rail-line-width',
  'pedigree-line-width',
  /** 유리의 뒤 흐림(backdrop-filter 값). 흐림이 없는 테마는 none */
  'glass-filter',
  /** 입체 버튼의 아래 턱. 누르면 이만큼 내려간다 */
  'key-depth',
  'control-h',
  /** 칩·세그먼트 항목의 높이 */
  'chip-h',
  /** 주요 버튼(lg) 높이 */
  'action-h',
  'row-h',
  'row-pad',
  'touch-min',
  'panel-pad',
  'groove-pad',
  'gauge-h',
  'gauge-pad',
  'switch-w',
  'switch-h',
  'check-size',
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
export const DENSITY_TOKENS = ['control-h', 'chip-h', 'row-h', 'row-pad', 'touch-min'] as const;
export type DensityToken = (typeof DENSITY_TOKENS)[number];

export type Token = ColorToken | ScaleToken;

/** `var(--uma-<이름>)` */
export const cssVar = (name: Token): string => `var(--uma-${name})`;

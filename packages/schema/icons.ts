/**
 * `@uma/ui`의 <Icon name>이 그릴 수 있는 이름(Lucide 선 아이콘, docs/05 5.3).
 * 새 아이콘은 ui의 Icon.tsx에 Lucide 컴포넌트를 연결하고 여기에도 넣는다.
 */
export const ICON_NAMES = [
  // 메뉴
  'home',
  'target',
  'users',
  'tree',
  'deck',
  'book',
  'activity',
  'star',
  'coins',
  'calendar',
  'archive',
  'map',
  'receipt',
  'import',
  'cards',
  'image',
  'trophy',
  // 기능 구분(같은 아이콘을 여러 뜻으로 쓰지 않게, UI/UX #19)
  /** 비교 */
  'compare',
  /** 인자 평가 */
  'factor',
  /** 게임 화면(실시간 인식) */
  'screen',
  /** 기대값·측정 */
  'gauge',
  /** 재화(보유 쥬얼·티켓 입력) */
  'wallet',
  /** 카드 유형: 스피드·스태미나·파워·근성·지능·친구·그룹 */
  'type-speed',
  'type-stamina',
  'type-power',
  'type-guts',
  'type-wit',
  'type-friend',
  'type-group',
  // 동작·상태
  'settings',
  'help',
  'info',
  'warning',
  'success',
  'error',
  'search',
  'filter',
  'sliders',
  'command',
  'close',
  'check',
  'plus',
  'minus',
  'trash',
  'chevron-left',
  'chevron-right',
  'chevron-down',
  'chevron-up',
  'sort',
  'menu',
  'more',
  'panel-left',
  'sun',
  'moon',
  'download',
  'upload',
  'external',
  'flask',
  /** 클릭 통과(오버레이 위 터치·클릭이 아래 게임으로) */
  'click-through',
] as const;

export type IconName = (typeof ICON_NAMES)[number];

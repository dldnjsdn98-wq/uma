/**
 * 플랫폼이 제공할 수 있는 능력. FeatureModule.requires에 적으면
 * 그 능력이 없는 플랫폼(예: 웹판)에서 메뉴가 자동으로 숨는다.
 */
export const CAPABILITIES = [
  /** 게임 창·화면 실시간 캡처(데스크톱 창 캡처, 안드로이드 MediaProjection) — T04 */
  'screenCapture',
  /** 항상 위·클릭 통과 오버레이 창 — T15·T19 */
  'overlayWindow',
  /** 폴더를 지정해 파일을 계속 쓰기(자동 백업) — T02 */
  'folderAccess',
  /** 설정한 백업 폴더에 자동 백업 ZIP 쓰기(Platform.backupFolder) — T02 */
  'backupFolder',
  /** 지정한 폴더에 새로 생긴 이미지 알림(스크린샷 폴더 자동 가져오기) — T10b */
  'folderWatch',
  /** 앱 자동 업데이트 — T17 */
  'autoUpdate',
  /** 시스템 알림 */
  'notifications',
  /** 기기 내 네이티브 OCR(안드로이드 ML Kit) — T19 */
  'nativeOcr',
] as const;

export type Capability = (typeof CAPABILITIES)[number];

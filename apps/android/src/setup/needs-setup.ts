import type { AndroidPermissionStatus } from '@uma/platform';

/** 필수 권한(알림, 다른 앱 위에 표시): 하나라도 빠지면 앱을 켤 때마다 폰 준비 화면이 먼저 뜬다 */
export const requiredOf = (p: AndroidPermissionStatus): boolean[] => [p.notifications, p.overlay];
/** 아직 허용하지 않은 필수의 첫째 */
export const nextRequired = (p: AndroidPermissionStatus): 'notifications' | 'overlay' | null =>
  !p.notifications ? 'notifications' : !p.overlay ? 'overlay' : null;

export const needsSetup = (p: AndroidPermissionStatus): boolean => requiredOf(p).includes(false);

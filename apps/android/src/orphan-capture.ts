import type { AndroidBridge } from '@uma/platform';

/**
 * 앞 페이지가 켜 둔 화면 공유를 끝낸다(D489). 앱을 시작할 때 가장 먼저 부른다.
 * 페이지를 새로 불러오면(폰 준비 열기, [다시 시도]) 연결은 사라지지만 네이티브 서비스는 남아, 앱은 '연결 안 됨'인데 화면 공유만 켜져 있다.
 * 이 페이지가 켜는 것(육성 도우미, 가져오기, 타일)은 모두 앱이 뜬 뒤라, 지금 도는 것은 언제나 받을 쪽이 없는 것이다.
 * 버블도 내린다: 패널에는 앞 페이지가 보낸 '읽는 중'과 추천이 남아 있다. 다시 연결하면 새로 뜬다.
 */
export async function endOrphanCapture({ capture, overlay }: AndroidBridge): Promise<void> {
  if (!(await capture.isRunning().catch(() => false))) return;
  await capture.stop().catch(() => undefined);
  await overlay.hide().catch(() => undefined);
}

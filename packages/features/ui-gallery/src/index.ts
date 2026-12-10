import { defineFeature } from '@uma/schema';
import { lazyPage } from '@uma/runtime';

/**
 * 디자인 시스템 갤러리(개발용, `#/ui-gallery`). 메뉴에는 없고 명령 팔레트나 주소로 연다.
 * `?theme=dark|light`로 테마를 저장하지 않고 미리 볼 수 있다(캡처용). 출시 전(T18)에 등록표에서 뺀다.
 */
export default defineFeature({
  id: 'ui-gallery',
  title: 'UI 갤러리',
  icon: 'cards',
  order: 990,
  route: '/ui-gallery',
  nav: { hidden: true },
  Page: lazyPage(() => import('./GalleryPage.tsx')),
});

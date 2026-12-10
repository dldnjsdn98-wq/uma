import { createLogger } from '@uma/core';
import { defineFeature } from '@uma/schema';
import { lazyPage } from '@uma/runtime';
import { reconcileScreens, screensBackupSlice } from './actions.ts';
import { m } from './messages.ts';
import { deps } from './state.ts';
import { screensStore } from './store.ts';

const log = createLogger('screens');

/**
 * 스크린샷 보관함(SCR-01): 사진을 기기 안(IndexedDB)에 보관하고 태그·메모를 달고,
 * 보유 등록·영수증·인자 등록으로 보낸다. 사진 자체는 `@uma/storage`의 media 저장소가 갖는다.
 */
export default defineFeature({
  id: 'screens',
  title: m.title,
  icon: 'image',
  order: 960,
  route: '/screens',
  nav: { group: 'tools' },
  Page: lazyPage(() => import('./ScreensPage.tsx')),
  storage: [screensStore],
  backup: screensBackupSlice(deps),
  setup() {
    // 지난 실행에서 끊긴 삭제가 남긴 참조를 정리한다(화면을 막지 않게 뒤에서).
    void reconcileScreens(deps()).catch((e) => log.warn('보관함 정리 실패', e));
  },
});

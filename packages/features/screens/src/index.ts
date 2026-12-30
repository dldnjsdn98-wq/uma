import { createLogger, IntentError } from '@uma/core';
import { defineFeature } from '@uma/schema';
import { getPlatform, getStorage, lazyPage } from '@uma/runtime';
import { toast } from '@uma/ui';
import { addScreens, reconcileScreens, screensBackupSlice } from './actions.ts';
import { startAutoImport } from './folder-import.ts';
import { m } from './messages.ts';
import { deps } from './state.ts';
import { folderImportStore, screensStore } from './store.ts';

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
  storage: [screensStore, folderImportStore],
  backup: screensBackupSlice(deps),
  intents: {
    'screens.add': async ({ image, name = '' }) => {
      const file = new File([image], name, { type: image.type });
      const { added } = await addScreens(deps(), [file], 'capture');
      if (!added[0]) throw new IntentError('사진을 보관하지 못했습니다', 'screens.add');
      return { id: added[0].id };
    },
  },
  setup() {
    // 지난 실행에서 끊긴 삭제가 남긴 참조를 정리한다(화면을 막지 않게 뒤에서).
    void reconcileScreens(deps()).catch((e) => log.warn('보관함 정리 실패', e));
    // 스크린샷 폴더 자동 가져오기(데스크톱, 켰을 때만)
    return startAutoImport({
      watch: getPlatform().folderWatch,
      settings: getStorage().single(folderImportStore),
      deps,
      onResult: (r) => {
        if (r.added.length) toast.success(m.folder.imported(r.added.length));
        if (r.tooLarge) toast.error(m.tooLarge(r.tooLarge));
        if (r.failed) toast.error(m.addFailed);
      },
    });
  },
});

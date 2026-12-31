import { createLogger } from '@uma/core';
import { defineFeature } from '@uma/schema';
import { lazyPage, navigate } from '@uma/runtime';
import { toast } from '@uma/ui';
import { reconcileReceipts } from './actions.ts';
import { receiptsBackupSlice } from './backup.ts';
import { m } from './messages.ts';
import { deps, openWithImages, ROUTE } from './state.ts';
import { stateStore, worksStore } from './store.ts';

const log = createLogger('receipts');

/**
 * 인자 영수증 합치기(RCP-01~04): 연속 스크롤 사진을 겹침 없이 한 장으로 잇는다.
 * 메뉴에는 없고(docs/05 3장) 인자 평가·보관함에서 intent로, 또는 명령 팔레트로 연다.
 * 사진은 `@uma/storage` media에 두고 `receipts:<작업 id>`로 소유한다(`_media.*` store는 media가 스스로 등록).
 */
export default defineFeature({
  id: 'receipts',
  title: m.title,
  icon: 'receipt',
  order: 970,
  route: ROUTE,
  nav: { hidden: true, parent: 'factors' },
  Page: lazyPage(() => import('./ReceiptsPage.tsx')),
  storage: [worksStore, stateStore],
  backup: receiptsBackupSlice(deps),
  commands: () => [
    {
      id: 'receipts.open',
      title: m.command.open,
      icon: 'receipt',
      group: '이동',
      keywords: ['영수증', '이어붙이기', '스크롤', '합치기'],
      run: () => navigate(ROUTE),
    },
  ],
  intents: {
    'receipts.openWithImages': async ({ images, returnTo, individualName }) => {
      let opened: Awaited<ReturnType<typeof openWithImages>>;
      try {
        opened = await openWithImages(images, returnTo, individualName);
      } catch (e) {
        toast.error(m.receiveFailed);
        throw e;
      }
      toast.show(m.received(opened.added.added));
      if (opened.added.rejected) toast.error(m.rejected(opened.added.rejected));
      return opened.result;
    },
  },
  setup() {
    // 지난 실행에서 끊긴 삭제·합성이 남긴 참조를 정리한다(화면을 막지 않게 뒤에서).
    void reconcileReceipts(deps()).catch((e) => log.warn('영수증 정리 실패', e));
  },
});

import { kstDate } from '@uma/core';
import { defineFeature } from '@uma/schema';
import { getStorage, lazyPage } from '@uma/runtime';
import { storeBackupSlice } from '@uma/storage';
import { m } from './messages.ts';
import { memoStore } from './store.ts';

/**
 * 샘플 기능: FeatureModule 계약 사용법(메뉴·지연 로딩 화면·store·마이그레이션·백업·intent).
 * 새 기능을 만들 때 이 폴더를 복사해 시작한다. 출시 전(T18)에 등록표에서 뺀다.
 */
export default defineFeature({
  id: '_example',
  title: m.title,
  icon: 'flask',
  order: 900,
  route: '/example',
  nav: { group: 'tools' },
  Page: lazyPage(() => import('./ExamplePage.tsx')),
  storage: [memoStore],
  backup: storeBackupSlice(getStorage, { id: '_example', title: '샘플 메모', stores: [memoStore] }),
  intents: {
    '_example.echo': ({ text }) => ({ text, at: kstDate() }),
  },
});

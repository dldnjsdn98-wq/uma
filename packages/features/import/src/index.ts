import { defineFeature } from '@uma/schema';
import { getStorage, lazyPage, navigate } from '@uma/runtime';
import { mediaOf, storeBackupSlice } from '@uma/storage';
import { liveStore } from './live-store.ts';
import { m } from './messages.ts';
import { pendingMedia } from './pending.ts';

/**
 * 가져오기(IMP·CAP): 게임 화면 실시간 인식(T04), 사진 보유 등록, 보유목록 JSON. id는 intent 접두어(imports.)와 같아야 해서 'imports'.
 * 메뉴에는 없고 보유 화면의 [가져오기] 버튼·명령 팔레트·intent로 연다(docs/05 3장).
 */
export default defineFeature({
  id: 'imports',
  title: m.title,
  icon: 'import',
  order: 210,
  route: '/import',
  nav: { hidden: true, parent: 'collection' },
  Page: lazyPage(() => import('./ImportPage.tsx')),
  storage: [liveStore],
  // 사진 등록은 보관함 사진을 'imports:<사진 id>'로 붙잡고 메모리에서만 쓴다. 앱을 닫으면 놓지 못하므로
  // 시작할 때 지난 실행에서 남은 참조를 놓는다(다른 소유자가 없으면 media가 사진을 지운다)
  setup: () => {
    void mediaOf(getStorage())
      .releaseOwners('imports:')
      .catch(() => 0);
  },
  backup: storeBackupSlice(getStorage, { id: 'imports', title: '가져오기', stores: [liveStore] }),
  commands: () => [
    {
      id: 'import.live',
      title: m.command.live,
      icon: 'screen',
      group: '이동',
      keywords: ['게임 화면', '실시간', '캡처', '녹화', '영상', '인자', '돌파'],
      run: () => navigate('/import/live'),
    },
    {
      id: 'import.photo',
      title: m.command.photo,
      icon: 'image',
      group: '이동',
      keywords: ['사진', '스크린샷', '보유'],
      run: () => navigate('/import/photo'),
    },
    {
      id: 'import.json',
      title: m.command.json,
      icon: 'import',
      group: '이동',
      keywords: ['json', '보유'],
      run: () => navigate('/import/json'),
    },
  ],
  intents: {
    'imports.openWithImages': ({ images }) => {
      pendingMedia.value = [...images];
      navigate('/import/photo');
    },
    'imports.setPaused': async ({ paused }) => {
      const { pauseLive } = await import('./live-state.ts');
      pauseLive(paused);
    },
    'imports.applyFactors': async () => {
      const { applyOwnFactors } = await import('./live-apply.ts');
      return applyOwnFactors();
    },
    'imports.undoApplyFactors': async () => {
      const { undoOwnFactors } = await import('./live-apply.ts');
      return undoOwnFactors();
    },
  },
});

import { defineFeature } from '@uma/schema';
import { lazyPage, navigate } from '@uma/runtime';
import { m } from './messages.ts';
import { pendingMedia } from './pending.ts';

/**
 * 가져오기(IMP): 사진 보유 등록, 보유목록 JSON. id는 intent 접두어(imports.)와 같아야 해서 'imports'. [게임 화면에서 가져오기]는 T04가 채운다.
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
  commands: () => [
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
      icon: 'upload',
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
  },
});

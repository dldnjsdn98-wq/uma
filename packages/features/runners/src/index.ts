import { defineFeature, type Command } from '@uma/schema';
import { matchText } from '@uma/core';
import { getStorage, lazyPage, navigate } from '@uma/runtime';
import { storeBackupSlice } from '@uma/storage';
import { save } from './actions.ts';
import { m } from './messages.ts';
import { runnersState } from './state.ts';
import { runnersStore } from './store.ts';

/**
 * 완성 주자 분석(RUN, T20): 육성을 마친 주자를 현재 목표에 견줘 갖춘 것과 모자란 것을 보여 준다.
 * 메뉴에는 없고 목표 화면의 [주자 점검]과 명령 팔레트로 연다. 보내는 intent: deck.wantSkills.
 */
export default defineFeature({
  id: 'runners',
  title: m.title,
  icon: 'trophy',
  order: 115,
  route: '/runners',
  nav: { group: 'prepare', hidden: true, parent: 'goal' },
  Page: lazyPage(() => import('./RunnersPage.tsx')),
  storage: [runnersStore],
  backup: storeBackupSlice(getStorage, { id: 'runners', title: m.title, stores: [runnersStore] }),
  // 저장한 주자 이름으로 바로 열기(화면 이동 명령은 셸이 넣는다)
  commands: (query): Command[] => {
    if (!query.trim()) return [];
    return runnersState.value.value.runners
      .filter((r) => matchText(query, [r.name]))
      .slice(0, 5)
      .map((r) => ({
        id: `runners:${r.id}`,
        title: m.command.open(r.name),
        group: m.command.group,
        icon: 'trophy',
        run: async () => {
          await save((s) => ({ ...s, activeId: r.id }));
          navigate('/runners');
        },
      }));
  },
});

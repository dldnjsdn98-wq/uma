import { defineFeature, type Command } from '@uma/schema';
import { getStorage, lazyPage, navigate } from '@uma/runtime';
import { storeBackupSlice } from '@uma/storage';
import { loadGuidesData } from './data.ts';
import { m } from './messages.ts';
import { filterItems, guideItems, searchTargets } from './model.ts';
import { gimmickEditsStore } from './store.ts';

/**
 * 공략 모음(GDE, T08): 대회별 공략을 데이터(guides/{eventId}/*.json)로 보여 주고,
 * 공략을 고르면 목표(goal.setActive)와 덱 설계(deck.designFor)로 보낸다. 다른 기능과는 intent로만 연결한다.
 * 메뉴에는 없고 목표 화면의 "공략에서 시작"과 명령 팔레트로 연다(docs/05 3장).
 */
export default defineFeature({
  id: 'guides',
  title: m.title,
  icon: 'map',
  order: 110,
  route: '/guides',
  nav: { group: 'prepare', hidden: true, parent: 'goal' },
  Page: lazyPage(() => import('./GuidesPage.tsx')),
  // 시나리오 기믹 공략 사용자 편집(GDE-04): 기기 저장 + 백업
  storage: [gimmickEditsStore],
  backup: storeBackupSlice(getStorage, {
    id: 'guides',
    title: '공략 기믹 편집',
    stores: [gimmickEditsStore],
  }),
  // 주자·스킬 이름으로 공략 찾기(화면 이동 명령은 셸이 넣는다)
  async commands(q) {
    if (!q.trim()) return [];
    const { guides, catalog } = await loadGuidesData();
    const items = filterItems(guideItems(guides), { query: q, pace: 'all' }, (i) =>
      searchTargets(
        i,
        i.runner ? (catalog.card(i.runner.cardId)?.display.label ?? null) : null,
        m.paces[i.group.pace],
      ),
    );
    return items.slice(0, 5).map((i): Command => ({
      id: `guides:${i.id}`,
      title: m.command.runner(
        i.runner ? (catalog.card(i.runner.cardId)?.display.name ?? i.runner.name) : i.guide.title,
        m.paces[i.group.pace],
      ),
      group: m.command.group,
      icon: 'map',
      run: () => navigate(`/guides/${i.guide.eventId}`, { query: { open: i.id } }),
    }));
  },
});

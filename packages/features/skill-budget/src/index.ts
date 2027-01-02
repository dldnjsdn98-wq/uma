import { defineFeature, type Command } from '@uma/schema';
import { matchText } from '@uma/core';
import { getStorage, lazyPage, navigate } from '@uma/runtime';
import { storeBackupSlice } from '@uma/storage';
import { handleImport } from './actions.ts';
import { m } from './messages.ts';
import { budgetStore, budgetSyncStore } from './store.ts';

/**
 * 스킬 포인트 구입장(SPB, T13). 구입 화면 사진·글자·육성 도우미 힌트로 후보를 모으고,
 * 현재 목표의 스킬 가치와 균형 규칙으로 보유 Pt를 배분한다.
 */
export default defineFeature({
  id: 'skill-budget',
  title: m.title,
  icon: 'coins',
  order: 630,
  route: '/skill-budget',
  nav: { group: 'train' },
  Page: lazyPage(() => import('./SkillBudgetPage.tsx')),
  storage: [budgetStore, budgetSyncStore],
  backup: storeBackupSlice(getStorage, {
    id: 'skill-budget',
    title: '스킬 구입장',
    stores: [budgetStore, budgetSyncStore],
  }),
  intents: { 'skillBudget.importCandidates': handleImport },
  commands: (query): Command[] => {
    const open: Command = {
      id: 'skill-budget.open',
      title: m.command.open,
      group: m.command.group,
      icon: 'coins',
      keywords: ['구입장', '스킬 포인트', 'SP', '스킬 구입'],
      run: () => navigate('/skill-budget'),
    };
    return !query || matchText(query, [open.title, ...open.keywords!]) ? [open] : [];
  },
});

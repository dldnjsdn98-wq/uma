import { defineFeature, type Command } from '@uma/schema';
import { matchText } from '@uma/core';
import { getStorage, lazyPage, navigate } from '@uma/runtime';
import { storeBackupSlice } from '@uma/storage';
import { m } from './messages.ts';
import { pendingGoalFill } from './state.ts';
import { staminaStore } from './store.ts';

/**
 * 온존 계산(GOAL-06): 코스·각질·스탯·적성·컨디션·회복·디버프로 지구력 온존 회피와 완주 여유를 본다.
 * 계산은 `@uma/domain/goal`의 simulateStamina. 목표는 `@uma/feature-goal/selectors`로만 읽는다.
 */
export default defineFeature({
  id: 'stamina',
  title: m.title,
  icon: 'flask',
  order: 905,
  route: '/stamina',
  nav: { group: 'tools' },
  Page: lazyPage(() => import('./StaminaPage.tsx')),
  storage: [staminaStore],
  backup: storeBackupSlice(getStorage, {
    id: 'stamina',
    title: '온존 계산 입력',
    stores: [staminaStore],
  }),
  intents: {
    'stamina.open': ({ fromGoal }) => {
      if (fromGoal) pendingGoalFill.value = true;
      navigate('/stamina');
    },
  },
  commands: (query): Command[] => {
    const open: Command = {
      id: 'stamina.open',
      title: m.command.open,
      group: m.command.group,
      icon: 'flask',
      keywords: ['온존', '스태미나', '지구력', '스태미나 계산'],
      run: () => navigate('/stamina'),
    };
    return !query || matchText(query, [open.title, ...open.keywords!]) ? [open] : [];
  },
});

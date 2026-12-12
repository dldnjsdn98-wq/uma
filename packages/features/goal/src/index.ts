import { defineFeature, type Command } from '@uma/schema';
import { matchText } from '@uma/core';
import { getStorage, lazyPage, navigate } from '@uma/runtime';
import { storeBackupSlice } from '@uma/storage';
import { goalState, handleSetActive, handleSetSkillRequired, setActive } from './actions.ts';
import { startEngine } from './engine.ts';
import { GoalChip } from './GoalChip.tsx';
import { m } from './messages.ts';
import { goalStore } from './store.ts';

/**
 * 목표 레이스·대회(GOAL, T06). 현재 목표의 프로필(activeGoalProfile)을 모든 기능에 공개하고,
 * 상단 바에 현재 목표 칩을 놓는다.
 */
export default defineFeature({
  id: 'goal',
  title: m.title,
  icon: 'target',
  order: 10,
  route: '/goal',
  nav: { group: 'prepare' },
  Page: lazyPage(() => import('./GoalPage.tsx')),
  HeaderWidget: GoalChip,
  storage: [goalStore],
  backup: storeBackupSlice(getStorage, { id: 'goal', title: '목표', stores: [goalStore] }),
  intents: {
    'goal.setActive': handleSetActive,
    'goal.setSkillRequired': handleSetSkillRequired,
  },
  commands: (query): Command[] => {
    const s = goalState.value.value;
    const switches = s.goals
      .filter((g) => g.id !== s.activeId && (!query || matchText(query, [g.name, '목표'])))
      .map((g) => ({
        id: `goal.switch.${g.id}`,
        title: m.command.switchTo(g.name),
        group: m.command.group,
        icon: 'target' as const,
        keywords: ['목표 바꾸기', '목표 전환'],
        run: () => void setActive(g.id),
      }));
    const create: Command = {
      id: 'goal.create',
      title: m.command.create,
      group: m.command.group,
      icon: 'plus',
      keywords: ['목표', '대회', '레이스'],
      run: () => navigate('/goal', { query: { new: '1' } }),
    };
    return query && !matchText(query, [create.title, ...create.keywords!])
      ? switches
      : [...switches.slice(0, query ? 20 : 5), create];
  },
  setup: () => startEngine(),
});

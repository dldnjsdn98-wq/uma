import type { Command, CommandSource, FeatureModule } from '@uma/schema';
import { NAV_GROUP_LABELS } from '@uma/schema';
import { navigate } from '@uma/runtime';
import { filterCommands } from '@uma/ui';

/** 명령 팔레트 "이동": 열 수 있는 모든 기능(메뉴에 없는 화면 포함). */
export function navigationSource(routable: readonly FeatureModule[]): CommandSource {
  const cmds: Command[] = routable.map((m) => ({
    id: `go:${m.id}`,
    title: m.title,
    group: '이동',
    icon: m.icon,
    hint: m.nav?.group ? NAV_GROUP_LABELS[m.nav.group] : undefined,
    keywords: [m.id, m.route],
    run: () => navigate(m.route),
  }));
  return (q) => filterCommands(cmds, q, q ? 8 : 6);
}

export interface ShellActions {
  toggleTheme: () => void;
  toggleDensity: () => void;
  toggleSidebar: () => void;
  openTour: () => void;
}

/** 명령 팔레트 "설정" 동작 */
export function shellActionSource(a: ShellActions): CommandSource {
  const cmds: Command[] = [
    {
      id: 'shell:theme',
      title: '테마 바꾸기',
      group: '설정',
      icon: 'moon',
      keywords: ['다크', '라이트', 'theme'],
      run: a.toggleTheme,
    },
    {
      id: 'shell:density',
      title: '밀도 바꾸기',
      group: '설정',
      icon: 'sliders',
      keywords: ['조밀', 'density'],
      run: a.toggleDensity,
    },
    {
      id: 'shell:sidebar',
      title: '사이드바 접기 전환',
      group: '설정',
      icon: 'panel-left',
      keywords: ['sidebar'],
      run: a.toggleSidebar,
    },
    {
      id: 'shell:tour',
      title: '둘러보기 다시 보기',
      group: '도움말',
      icon: 'help',
      keywords: ['도움말', '안내', '처음', 'tour', 'help'],
      run: a.openTour,
    },
  ];
  // 빈 질의에는 동작을 보이지 않는다(이동이 먼저)
  return (q) => (q.trim() ? filterCommands(cmds, q) : []);
}

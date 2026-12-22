import type { FeatureModule } from '@uma/schema';
import { Icon, Kbd } from '@uma/ui';
import { BrandMark } from './ShellNav.tsx';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** 현재 목표 칩 자리: 기능이 내놓은 HeaderWidget을 그린다 */
function GoalSlot({ modules }: { modules: readonly FeatureModule[] }) {
  const widgets = modules.filter((m) => m.HeaderWidget);
  if (widgets.length === 0) {
    return (
      <span class="uma-shell-goal shell-goal--empty">
        <Icon name="target" />
        <span class="uma-shell-goal__text">목표 없음</span>
      </span>
    );
  }
  return (
    <>
      {widgets.map((m) => {
        const W = m.HeaderWidget!;
        return <W key={m.id} />;
      })}
    </>
  );
}

/** 상단 바: 현재 목표, 검색(명령 팔레트), 설정 */
export function TopBar({
  brand,
  modules,
  settingsActive,
  onSearch,
}: {
  brand: string;
  modules: readonly FeatureModule[];
  settingsActive: boolean;
  onSearch: () => void;
}) {
  return (
    <header class="uma-shell-top">
      <a class="uma-shell-top__brand" href="#/home" aria-label={brand}>
        <BrandMark size={18} />
      </a>
      <div class="uma-shell-top__goal">
        <GoalSlot modules={modules} />
      </div>
      <button
        type="button"
        class="uma-shell-search"
        onClick={onSearch}
        aria-keyshortcuts="Control+K Meta+K"
      >
        <Icon name="search" />
        <span class="uma-shell-search__text">검색</span>
        <span class="uma-shell-search__keys" aria-hidden="true">
          <Kbd>{isMac ? '⌘' : 'Ctrl'}</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>
      <a
        class="uma-btn uma-btn--ghost uma-btn--icon"
        href="#/settings"
        aria-label="설정"
        title="설정"
        aria-current={settingsActive ? 'page' : undefined}
      >
        <Icon name="settings" />
      </a>
    </header>
  );
}

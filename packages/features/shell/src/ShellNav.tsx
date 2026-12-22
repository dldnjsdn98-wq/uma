import type { FeatureModule } from '@uma/schema';
import { Icon, IconButton } from '@uma/ui';
import { bottomTabs, menuSections } from './nav.ts';

const BOTTOM_TAB_COUNT = 4;

/** 앱 표시(트랙 괄호선) */
export function BrandMark({ size }: { size: number }) {
  return (
    <span class="uma-shell-brand__mark" aria-hidden="true">
      <svg viewBox="0 0 20 20" width={size} height={size}>
        <path
          d="M3 4h4v12H3M17 4h-4v12h4M7 10h6"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
        />
      </svg>
    </span>
  );
}

function NavLink({
  m,
  active,
  collapsed,
}: {
  m: FeatureModule;
  active: boolean;
  collapsed?: boolean;
}) {
  return (
    <a
      href={`#${m.route}`}
      class="uma-shell-nav__link"
      aria-current={active ? 'page' : undefined}
      title={collapsed ? m.title : undefined}
    >
      <Icon name={m.icon} />
      <span class="uma-shell-nav__text">{m.title}</span>
    </a>
  );
}

/** 그룹으로 묶은 메뉴(사이드바, 폰의 더보기) */
export function Menu({
  menu,
  activeId,
  collapsed,
}: {
  menu: FeatureModule[];
  activeId: string | null;
  collapsed?: boolean;
}) {
  return (
    <>
      {menuSections(menu).map((s) => (
        <div
          key={s.group ?? 'top'}
          class="uma-shell-nav__section"
          role="group"
          aria-label={s.label ?? undefined}
        >
          {s.label && <div class="uma-shell-nav__group">{s.label}</div>}
          {s.items.map((m) => (
            <NavLink key={m.id} m={m} active={m.id === activeId} collapsed={collapsed} />
          ))}
        </div>
      ))}
    </>
  );
}

/** 접이식 사이드바(폰에서는 CSS로 숨긴다) */
export function Sidebar({
  brand,
  menu,
  activeId,
  collapsed,
  onToggle,
}: {
  brand: string;
  menu: FeatureModule[];
  activeId: string | null;
  collapsed: boolean;
  onToggle: () => void;
}) {
  return (
    <aside class="uma-shell-side" aria-label="주 메뉴">
      <a class="uma-shell-brand" href="#/home" title={brand}>
        <BrandMark size={20} />
        <span class="uma-shell-brand__name">{brand}</span>
      </a>
      <nav class="uma-shell-nav">
        <Menu menu={menu} activeId={activeId} collapsed={collapsed} />
      </nav>
      <div class="uma-shell-side__foot">
        <IconButton
          icon="panel-left"
          label={collapsed ? '사이드바 펴기' : '사이드바 접기'}
          size="sm"
          onClick={onToggle}
        />
      </div>
    </aside>
  );
}

/** 폰 하단 탭 4개(고르는 규칙은 nav.ts의 bottomTabs) + 더보기 */
export function BottomTabs({
  menu,
  activeId,
  onMore,
}: {
  menu: FeatureModule[];
  activeId: string | null;
  onMore: () => void;
}) {
  const tabs = bottomTabs(menu, BOTTOM_TAB_COUNT);
  const moreActive = activeId !== null && !tabs.some((m) => m.id === activeId);
  return (
    <nav class="uma-shell-tabs" aria-label="주 메뉴">
      {tabs.map((m) => (
        <a
          key={m.id}
          href={`#${m.route}`}
          class="uma-shell-tabs__item"
          aria-current={m.id === activeId ? 'page' : undefined}
        >
          <Icon name={m.icon} />
          <span>{m.title}</span>
        </a>
      ))}
      <button
        type="button"
        class="uma-shell-tabs__item"
        aria-current={moreActive ? 'page' : undefined}
        aria-haspopup="dialog"
        onClick={onMore}
      >
        <Icon name="more" />
        <span>더보기</span>
      </button>
    </nav>
  );
}

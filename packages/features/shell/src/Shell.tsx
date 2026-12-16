import { useComputed, useSignalEffect } from '@preact/signals';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { CommandSource, FeatureModule } from '@uma/schema';
import {
  currentLocation,
  features,
  getStorage,
  navigate,
  persisted,
  usePlatform,
} from '@uma/runtime';
import {
  Button,
  CommandPalette,
  Dialog,
  EmptyState,
  Icon,
  IconButton,
  Kbd,
  ThemeProvider,
  Toaster,
} from '@uma/ui';
import { navigationSource, shellActionSource } from './commands.ts';
import {
  activeMenuId,
  flatMenu,
  menuFeatures,
  menuSections,
  resolveRoute,
  routableFeatures,
} from './nav.ts';
import { openTour } from './onboarding.ts';
import { settingsStore } from './settings.ts';
import { Tour } from './Tour.tsx';

const settings = persisted(settingsStore);

/** 사이드바를 기본으로 접는 창 폭(세로 태블릿·좁은 창). 폰(640px 이하)은 하단 탭이라 제외 */
const NARROW_QUERY = '(min-width: 641px) and (max-width: 1023px)';

function useNarrowWindow(): boolean {
  const mq = () => (typeof matchMedia === 'function' ? matchMedia(NARROW_QUERY) : null);
  const [narrow, setNarrow] = useState(() => mq()?.matches ?? false);
  useEffect(() => {
    const m = mq();
    if (!m) return;
    const on = () => setNarrow(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return narrow;
}

/**
 * 저장된 설정(색 모드·사이드바·밀도)을 읽을 때까지 기다린다. 앱이 첫 화면을 그리기 전에 불러
 * 기본값으로 그렸다가 바뀌며 깜빡이지 않게 한다. 저장소가 늦으면 timeoutMs 뒤 그냥 넘어간다.
 */
export function whenSettingsLoaded(timeoutMs = 1500): Promise<void> {
  // 셸 store가 등록되지 않았으면(셸 없이 시작했거나 시작 실패) 기다릴 것이 없다
  if (settings.loaded.value || !getStorage().isRegistered(settingsStore.name))
    return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(done, timeoutMs);
    const stop = settings.loaded.subscribe((v) => v && done());
    function done() {
      clearTimeout(timer);
      queueMicrotask(() => stop());
      resolve();
    }
  });
}
const BOTTOM_TAB_COUNT = 4;
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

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

function Menu({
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

/**
 * 앱 레이아웃(docs/05 4장): 접이식 사이드바(폰은 하단 탭) + 상단 바(현재 목표 칩·검색·설정) + 화면.
 * 메뉴는 runtime에 시작된 기능 목록으로 만든다(셸은 다른 기능을 import하지 않는다).
 * 화면 제목·주요 동작은 각 기능이 PageHeader로 그린다.
 */
export function Shell({ brand = '인자 공방' }: { brand?: string }) {
  const platform = usePlatform();
  const [moreOpen, setMoreOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const toggleSidebarRef = useRef(() => {});
  const s = settings.value.value;
  const loaded = settings.loaded.value;

  useSignalEffect(() => {
    document.documentElement.dataset.density = settings.value.value.density;
  });

  const filter = useComputed(() => ({
    platform,
    showPreview: settings.value.value.showPreview,
    lastRoute: settings.value.value.lastRoute,
  }));
  const routable = useComputed(() => routableFeatures(features.value, filter.value));
  const menu = useComputed(() => menuFeatures(features.value, filter.value));
  const resolution = useComputed(() =>
    resolveRoute(currentLocation.value.path, features.value, filter.value),
  );
  const res = resolution.value;
  const activeId = activeMenuId(res);

  const save = (patch: Partial<typeof s>) =>
    void settings.update((c) => ({ ...c, ...patch })).catch(() => {});

  const sources = useMemo<CommandSource[]>(
    () => [
      navigationSource(routable.value),
      shellActionSource({
        toggleTheme: () =>
          save({
            colorMode:
              document.documentElement.dataset.theme === 'dark' ||
              (!document.documentElement.dataset.theme &&
                matchMedia('(prefers-color-scheme: dark)').matches)
                ? 'light'
                : 'dark',
          }),
        toggleDensity: () =>
          save({ density: settings.value.value.density === 'compact' ? 'comfortable' : 'compact' }),
        toggleSidebar: () => toggleSidebarRef.current(),
        openTour,
      }),
      ...routable.value.flatMap((m) => (m.commands ? [m.commands] : [])),
    ],
    [routable.value],
  );

  // Ctrl/⌘+K: 명령 팔레트
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (res.kind === 'redirect' && loaded) navigate(res.to, { replace: true });
  }, [res, loaded]);

  useEffect(() => {
    if (res.kind !== 'page') return;
    const path = currentLocation.value.path;
    platform.window.setTitle(`${res.module.title} - ${brand}`);
    setMoreOpen(false);
    if (loaded && settings.value.value.lastRoute !== path) save({ lastRoute: path });
  }, [res, loaded]);

  const flat = flatMenu(menu.value);
  const bottom = flat.slice(0, BOTTOM_TAB_COUNT);
  const moreActive = activeId !== null && !bottom.some((m) => m.id === activeId);
  // 좁은 창(세로 태블릿 등 641~1023px)에서는 본문 폭을 위해 사이드바를 기본으로 접는다.
  // 여기서 편 것은 저장하지 않는다(넓은 창에서 고른 값을 덮지 않게).
  const narrow = useNarrowWindow();
  const [narrowOpen, setNarrowOpen] = useState(false);
  useEffect(() => setNarrowOpen(false), [narrow]);
  const collapsed = narrow ? !narrowOpen : s.sidebarCollapsed;
  const toggleSidebar = () =>
    narrow ? setNarrowOpen((o) => !o) : save({ sidebarCollapsed: !collapsed });
  toggleSidebarRef.current = toggleSidebar;

  let content;
  if (res.kind === 'page') {
    const Page = res.module.Page;
    content = (
      <Page key={res.module.id} subpath={res.subpath} query={currentLocation.value.query} />
    );
  } else if (res.kind === 'unavailable') {
    content = (
      <EmptyState
        icon="warning"
        title={
          res.module.requires?.some((c) => c === 'screenCapture' || c === 'overlayWindow')
            ? '데스크톱이나 안드로이드 앱에서 쓸 수 있어요'
            : '지금은 쓸 수 없는 기능이에요'
        }
        action={<Button onClick={() => navigate('/')}>처음으로</Button>}
      />
    );
  } else if (res.kind === 'notFound') {
    content = (
      <EmptyState
        icon="search"
        title="없는 화면이에요"
        action={<Button onClick={() => navigate('/')}>처음으로</Button>}
      />
    );
  }

  return (
    <ThemeProvider theme={s.uiTheme} mode={s.colorMode} density={s.density}>
      <div class={`uma-shell${collapsed ? ' uma-shell--collapsed' : ''}`}>
        {/* 키보드 사용자가 메뉴를 건너뛰는 첫 Tab 대상. 해시 라우팅이라 주소를 바꾸지 않고 본문에 초점만 옮긴다 */}
        <a
          class="uma-skip-link"
          href="#main"
          onClick={(e) => {
            e.preventDefault();
            document.getElementById('main')?.focus();
          }}
        >
          본문으로 건너뛰기
        </a>
        <aside class="uma-shell-side" aria-label="주 메뉴">
          <a class="uma-shell-brand" href="#/home" title={brand}>
            <span class="uma-shell-brand__mark" aria-hidden="true">
              <svg viewBox="0 0 20 20" width="20" height="20">
                <path
                  d="M3 4h4v12H3M17 4h-4v12h4M7 10h6"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.8"
                />
              </svg>
            </span>
            <span class="uma-shell-brand__name">{brand}</span>
          </a>
          <nav class="uma-shell-nav">
            <Menu menu={menu.value} activeId={activeId} collapsed={collapsed} />
          </nav>
          <div class="uma-shell-side__foot">
            <IconButton
              icon="panel-left"
              label={collapsed ? '사이드바 펴기' : '사이드바 접기'}
              size="sm"
              onClick={toggleSidebar}
            />
          </div>
        </aside>

        <div class="uma-shell-body">
          <header class="uma-shell-top">
            <a class="uma-shell-top__brand" href="#/home" aria-label={brand}>
              <span class="uma-shell-brand__mark" aria-hidden="true">
                <svg viewBox="0 0 20 20" width="18" height="18">
                  <path
                    d="M3 4h4v12H3M17 4h-4v12h4M7 10h6"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                  />
                </svg>
              </span>
            </a>
            <div class="uma-shell-top__goal">
              <GoalSlot modules={routable.value} />
            </div>
            <button
              type="button"
              class="uma-shell-search"
              onClick={() => setPaletteOpen(true)}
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
              aria-current={activeId === 'shell' ? 'page' : undefined}
            >
              <Icon name="settings" />
            </a>
          </header>
          <main class="uma-shell-main" id="main" tabIndex={-1}>
            {content}
          </main>
        </div>

        <nav class="uma-shell-tabs" aria-label="주 메뉴">
          {bottom.map((m) => (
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
            onClick={() => setMoreOpen(true)}
          >
            <Icon name="more" />
            <span>더보기</span>
          </button>
        </nav>

        <Dialog open={moreOpen} onClose={() => setMoreOpen(false)} title="메뉴" size="sm">
          <nav class="uma-shell-nav shell-nav--sheet">
            <Menu menu={menu.value} activeId={activeId} />
          </nav>
        </Dialog>
        <Tour />
        <CommandPalette
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          sources={sources}
        />
        <Toaster />
      </div>
    </ThemeProvider>
  );
}

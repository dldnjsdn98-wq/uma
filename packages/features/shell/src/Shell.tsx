import { useComputed, useSignalEffect } from '@preact/signals';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { CommandSource } from '@uma/schema';
import {
  currentLocation,
  features,
  getStorage,
  navigate,
  persisted,
  usePlatform,
} from '@uma/runtime';
import { Button, CommandPalette, Dialog, EmptyState, ThemeProvider, Toaster } from '@uma/ui';
import { navigationSource, shellActionSource } from './commands.ts';
import {
  activeMenuId,
  menuFeatures,
  resolveRoute,
  routableFeatures,
  type Resolution,
} from './nav.ts';
import { openTour } from './onboarding.ts';
import { settingsStore } from './settings.ts';
import { BottomTabs, Menu, Sidebar } from './ShellNav.tsx';
import { TopBar } from './ShellTopBar.tsx';
import { Tour } from './Tour.tsx';
import { useSidebar } from './use-sidebar.ts';

const settings = persisted(settingsStore);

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

/** 지금 주소의 화면. 다른 화면으로 옮겨 가는 중(redirect)이면 비워 둔다 */
function RouteContent({ res }: { res: Resolution }) {
  if (res.kind === 'page') {
    const Page = res.module.Page;
    return <Page key={res.module.id} subpath={res.subpath} query={currentLocation.value.query} />;
  }
  if (res.kind === 'unavailable') {
    return (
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
  }
  if (res.kind === 'notFound') {
    return (
      <EmptyState
        icon="search"
        title="없는 화면이에요"
        action={<Button onClick={() => navigate('/')}>처음으로</Button>}
      />
    );
  }
  return null;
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

  const sidebar = useSidebar(s.sidebarCollapsed, (sidebarCollapsed) => save({ sidebarCollapsed }));
  toggleSidebarRef.current = sidebar.toggle;

  return (
    <ThemeProvider theme={s.uiTheme} mode={s.colorMode} density={s.density}>
      <div class={`uma-shell${sidebar.collapsed ? ' uma-shell--collapsed' : ''}`}>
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
        <Sidebar
          brand={brand}
          menu={menu.value}
          activeId={activeId}
          collapsed={sidebar.collapsed}
          onToggle={sidebar.toggle}
        />

        <div class="uma-shell-body">
          <TopBar
            brand={brand}
            modules={routable.value}
            settingsActive={activeId === 'shell'}
            onSearch={() => setPaletteOpen(true)}
          />
          <main class="uma-shell-main" id="main" tabIndex={-1}>
            <RouteContent res={res} />
          </main>
        </div>

        <BottomTabs menu={menu.value} activeId={activeId} onMore={() => setMoreOpen(true)} />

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

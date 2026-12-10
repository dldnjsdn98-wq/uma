import { useComputed, useSignalEffect } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import type { FeatureModule } from '@uma/schema';
import { currentLocation, features, navigate, persisted, usePlatform } from '@uma/runtime';
import { applyTheme, Button, Dialog, EmptyState, Icon, Toaster } from '@uma/ui';
import { resolveRoute, visibleFeatures } from './nav.ts';
import { settingsStore } from './settings.ts';
import './shell.css';

const settings = persisted(settingsStore);
const BOTTOM_NAV_COUNT = 4;

function NavLink({ m, active, compact }: { m: FeatureModule; active: boolean; compact?: boolean }) {
  return (
    <a
      href={`#${m.route}`}
      class={`shell-nav__link${compact ? ' shell-nav__link--compact' : ''}`}
      aria-current={active ? 'page' : undefined}
    >
      <Icon name={m.icon} />
      <span class="shell-nav__text">{m.title}</span>
    </a>
  );
}

function GoalSlot({ modules }: { modules: readonly FeatureModule[] }) {
  const widgets = modules.filter((m) => m.HeaderWidget);
  if (widgets.length === 0) {
    return (
      <span class="shell-goal shell-goal--empty" title="현재 목표">
        <Icon name="target" />
        <span class="shell-goal__text">목표 없음</span>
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
 * 앱 레이아웃: 사이드 내비(넓은 화면) / 하단 탭(폰) + 헤더(제목·현재 목표) + 화면.
 * 메뉴는 runtime에 시작된 기능 목록에서 만든다(셸은 다른 기능을 import하지 않는다).
 */
export function Shell({ brand = '인자 공방' }: { brand?: string }) {
  const platform = usePlatform();
  const [menuOpen, setMenuOpen] = useState(false);

  useSignalEffect(() => applyTheme(settings.value.value.theme));

  const filter = useComputed(() => ({
    platform,
    showPreview: settings.value.value.showPreview,
    lastRoute: settings.value.value.lastRoute,
  }));
  const visible = useComputed(() => visibleFeatures(features.value, filter.value));
  const resolution = useComputed(() =>
    resolveRoute(currentLocation.value.path, features.value, filter.value),
  );

  const res = resolution.value;
  const loaded = settings.loaded.value;

  useEffect(() => {
    if (res.kind === 'redirect' && loaded) navigate(res.to, { replace: true });
  }, [res, loaded]);

  useEffect(() => {
    if (res.kind !== 'page') return;
    const path = currentLocation.value.path;
    platform.window.setTitle(`${res.module.title} · ${brand}`);
    setMenuOpen(false);
    if (loaded && settings.value.value.lastRoute !== path) {
      void settings.update((s) => ({ ...s, lastRoute: path })).catch(() => {});
    }
  }, [res, loaded]);

  const activeId = res.kind === 'page' || res.kind === 'unavailable' ? res.module.id : null;
  const main = visible.value.filter((m) => (m.nav ?? 'main') === 'main');
  const footer = visible.value.filter((m) => m.nav === 'footer');
  const bottom = main.slice(0, BOTTOM_NAV_COUNT);
  const moreActive = activeId !== null && !bottom.some((m) => m.id === activeId);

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
        title="이 실행 형태에서는 쓸 수 없는 기능입니다"
        description={
          res.module.requires?.includes('screenCapture')
            ? '데스크톱 앱에서 쓸 수 있습니다'
            : undefined
        }
        action={<Button onClick={() => navigate('/')}>처음으로</Button>}
      />
    );
  } else if (res.kind === 'notFound') {
    content = (
      <EmptyState
        icon="search"
        title="없는 화면입니다"
        action={<Button onClick={() => navigate('/')}>처음으로</Button>}
      />
    );
  } else {
    content = null;
  }

  const title = res.kind === 'page' ? res.module.title : brand;

  return (
    <div class="shell">
      <aside class="shell-side" aria-label="주 메뉴">
        <div class="shell-brand">
          <span class="shell-brand__mark" aria-hidden="true">
            공
          </span>
          <span class="shell-brand__name">{brand}</span>
        </div>
        <nav class="shell-nav">
          {main.map((m) => (
            <NavLink key={m.id} m={m} active={m.id === activeId} />
          ))}
        </nav>
        <nav class="shell-nav shell-nav--footer" aria-label="보조 메뉴">
          {footer.map((m) => (
            <NavLink key={m.id} m={m} active={m.id === activeId} />
          ))}
        </nav>
      </aside>

      <div class="shell-body">
        <header class="shell-header">
          <h1 class="shell-header__title">{title}</h1>
          <div class="shell-header__slot">
            <GoalSlot modules={visible.value} />
          </div>
        </header>
        <main class="shell-main" id="main">
          {content}
        </main>
      </div>

      <nav class="shell-bottom" aria-label="주 메뉴">
        {bottom.map((m) => (
          <NavLink key={m.id} m={m} active={m.id === activeId} compact />
        ))}
        <button
          type="button"
          class="shell-nav__link shell-nav__link--compact"
          aria-current={moreActive ? 'page' : undefined}
          aria-haspopup="dialog"
          onClick={() => setMenuOpen(true)}
        >
          <Icon name="menu" />
          <span class="shell-nav__text">전체</span>
        </button>
      </nav>

      <Dialog open={menuOpen} onClose={() => setMenuOpen(false)} title="전체 메뉴" size="sm">
        <nav class="shell-nav shell-nav--sheet">
          {[...main, ...footer].map((m) => (
            <NavLink key={m.id} m={m} active={m.id === activeId} />
          ))}
        </nav>
      </Dialog>

      <Toaster />
    </div>
  );
}

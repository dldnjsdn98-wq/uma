import { NAV_GROUPS, NAV_GROUP_LABELS, type FeatureModule, type NavGroup } from '@uma/schema';
import { isAvailable, matchRoute } from '@uma/runtime';
import type { Platform } from '@uma/platform';

export interface NavFilter {
  platform: Pick<Platform, 'has'>;
  showPreview: boolean;
}

/** 이 플랫폼·설정에서 열 수 있는 기능(메뉴에 없는 기능 포함), order 순. */
export function routableFeatures(modules: readonly FeatureModule[], f: NavFilter): FeatureModule[] {
  return modules
    .filter((m) => isAvailable(m, f.platform) && (!m.preview || f.showPreview))
    .sort((a, b) => a.order - b.order);
}

/** 메뉴에 보일 기능(nav.hidden 제외). */
export function menuFeatures(modules: readonly FeatureModule[], f: NavFilter): FeatureModule[] {
  return routableFeatures(modules, f).filter((m) => !m.nav?.hidden);
}

export interface MenuSection {
  group: NavGroup | null;
  label: string | null;
  items: FeatureModule[];
}

/** 메뉴를 그룹으로 묶는다: 그룹 없는 것(홈) 먼저, 그다음 준비·계획·육성·도구. 빈 그룹은 뺀다. */
export function menuSections(menu: readonly FeatureModule[]): MenuSection[] {
  const sections: MenuSection[] = [
    { group: null, label: null, items: menu.filter((m) => !m.nav?.group) },
    ...NAV_GROUPS.map((g) => ({
      group: g,
      label: NAV_GROUP_LABELS[g],
      items: menu.filter((m) => m.nav?.group === g),
    })),
  ];
  return sections.filter((s) => s.items.length > 0);
}

/** 메뉴 순서대로 펼친 목록(하단 탭·첫 화면용). */
export const flatMenu = (menu: readonly FeatureModule[]) =>
  menuSections(menu).flatMap((s) => s.items);

/** 폰 하단 탭에 먼저 둘 기능 id와 그 순서(사용자 결정). 사이드바의 순서·묶음과는 따로다 */
const TAB_ORDER = ['home', 'goal', 'deck', 'planner'];

/**
 * 폰 하단 탭에 둘 기능. `TAB_ORDER`대로 채우고, 자리가 남으면 메뉴 순서로 채운다. 이 기기에서만 되는
 * 기능(`requires`를 채운 것: 육성 도우미)은 맨 뒤에 꼭 넣는다. 폰 앱을 쓰는 이유라서 '더보기' 안에 숨기지 않는다.
 */
export function bottomTabs(menu: readonly FeatureModule[], count: number): FeatureModule[] {
  const flat = flatMenu(menu);
  const deviceOnly = flat.filter((m) => m.requires?.length).slice(0, count);
  const common = flat.filter((m) => !m.requires?.length);
  const first = TAB_ORDER.flatMap((id) => common.filter((m) => m.id === id));
  const rest = common.filter((m) => !first.includes(m));
  return [...[...first, ...rest].slice(0, count - deviceOnly.length), ...deviceOnly];
}

export type Resolution =
  | { kind: 'page'; module: FeatureModule; subpath: string }
  | { kind: 'unavailable'; module: FeatureModule }
  | { kind: 'redirect'; to: string }
  | { kind: 'notFound' };

/** 주소 → 화면. 가장 긴 route가 이긴다. */
export function resolveRoute(
  path: string,
  all: readonly FeatureModule[],
  f: NavFilter & { lastRoute: string | null },
): Resolution {
  const routable = routableFeatures(all, f);
  if (path === '/' || path === '') {
    const last = f.lastRoute && f.lastRoute !== '/' ? f.lastRoute : null;
    if (last && routable.some((m) => matchRoute(m.route, last) !== null))
      return { kind: 'redirect', to: last };
    const first = flatMenu(menuFeatures(all, f))[0] ?? routable[0];
    return first ? { kind: 'redirect', to: first.route } : { kind: 'notFound' };
  }
  const byLength = [...all].sort((a, b) => b.route.length - a.route.length);
  for (const m of byLength) {
    const sub = matchRoute(m.route, path);
    if (sub === null) continue;
    if (!routable.includes(m)) return { kind: 'unavailable', module: m };
    return { kind: 'page', module: m, subpath: sub };
  }
  return { kind: 'notFound' };
}

/** 메뉴에서 강조할 기능 id: 메뉴에 없는 화면이면 nav.parent */
export function activeMenuId(res: Resolution): string | null {
  if (res.kind !== 'page' && res.kind !== 'unavailable') return null;
  return res.module.nav?.parent ?? res.module.id;
}

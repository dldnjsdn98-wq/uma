import type { FeatureModule } from '@uma/schema';
import { isAvailable, matchRoute } from '@uma/runtime';
import type { Platform } from '@uma/platform';

export interface NavFilter {
  platform: Pick<Platform, 'has'>;
  showPreview: boolean;
}

/** 메뉴에 보일 기능(순서대로). requires를 못 채우거나 preview(설정 꺼짐)면 숨긴다. */
export function visibleFeatures(modules: readonly FeatureModule[], f: NavFilter): FeatureModule[] {
  return modules
    .filter((m) => isAvailable(m, f.platform) && (!m.preview || f.showPreview))
    .sort((a, b) => a.order - b.order);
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
  const visible = visibleFeatures(all, f);
  if (path === '/' || path === '') {
    const last = f.lastRoute && f.lastRoute !== '/' ? f.lastRoute : null;
    if (last && visible.some((m) => matchRoute(m.route, last) !== null))
      return { kind: 'redirect', to: last };
    const first = visible.find((m) => (m.nav ?? 'main') === 'main') ?? visible[0];
    return first ? { kind: 'redirect', to: first.route } : { kind: 'notFound' };
  }
  const byLength = [...all].sort((a, b) => b.route.length - a.route.length);
  for (const m of byLength) {
    const sub = matchRoute(m.route, path);
    if (sub === null) continue;
    if (!visible.includes(m)) return { kind: 'unavailable', module: m };
    return { kind: 'page', module: m, subpath: sub };
  }
  return { kind: 'notFound' };
}

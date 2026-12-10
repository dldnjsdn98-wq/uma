import { computed, signal } from '@preact/signals';

/**
 * 해시 라우터. 주소는 `#/planner/sub?x=1` 꼴이다.
 * 새로고침해도 화면이 유지되고, 뒤로가기·딥링크가 된다(현행: 새로고침 시 첫 탭으로 돌아감).
 */
export interface Location {
  /** '/planner/sub' (항상 슬래시로 시작) */
  path: string;
  query: URLSearchParams;
}

export function parseHash(hash: string): Location {
  const raw = hash.replace(/^#/, '');
  const [p = '', q = ''] = raw.split('?', 2) as [string?, string?];
  let path = p.startsWith('/') ? p : `/${p}`;
  if (path.length > 1) path = path.replace(/\/+$/, '');
  return { path, query: new URLSearchParams(q) };
}

export function formatHash(path: string, query?: URLSearchParams | Record<string, string>): string {
  const p = path.startsWith('/') ? path : `/${path}`;
  const qs = query ? new URLSearchParams(query as Record<string, string>).toString() : '';
  return `#${p}${qs ? `?${qs}` : ''}`;
}

/** route가 path에 맞는지, 맞으면 하위 경로. '/planner' vs '/planner/abc' → 'abc' */
export function matchRoute(route: string, path: string): string | null {
  if (path === route) return '';
  if (route === '/') return null;
  if (path.startsWith(`${route}/`)) return path.slice(route.length + 1);
  return null;
}

const initial = typeof location !== 'undefined' ? parseHash(location.hash) : parseHash('');
const current = signal<Location>(initial);

/** 현재 위치(읽기 전용 시그널) */
export const currentLocation = computed(() => current.value);

let installed = false;
/** 브라우저 hashchange를 듣기 시작한다(앱 시작 때 한 번). */
export function installRouter(): () => void {
  if (installed || typeof window === 'undefined') return () => {};
  installed = true;
  const sync = () => {
    current.value = parseHash(location.hash);
  };
  sync();
  window.addEventListener('hashchange', sync);
  return () => {
    installed = false;
    window.removeEventListener('hashchange', sync);
  };
}

/** 화면 이동. replace면 기록을 남기지 않는다. */
export function navigate(
  path: string,
  opts: { query?: URLSearchParams | Record<string, string>; replace?: boolean } = {},
): void {
  const hash = formatHash(path, opts.query);
  if (typeof window === 'undefined') {
    current.value = parseHash(hash);
    return;
  }
  if (opts.replace) history.replaceState(history.state, '', hash);
  else history.pushState(history.state, '', hash);
  current.value = parseHash(hash);
}

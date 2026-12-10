import type { ComponentType } from 'preact';
import { useEffect, useState } from 'preact/hooks';

export interface LazyPageOptions {
  /** 불러오는 동안 보일 것 */
  fallback?: ComponentType;
  /** 불러오기 실패 시 보일 것 */
  error?: ComponentType<{ error: unknown; retry: () => void }>;
}

/**
 * 화면을 지연 로딩한다. FeatureModule.Page에 쓴다.
 *   Page: lazyPage(() => import('./Page.tsx'))
 */
export function lazyPage<P extends object>(
  loader: () => Promise<{ default: ComponentType<P> }>,
  opts: LazyPageOptions = {},
): ComponentType<P> & { preload: () => Promise<ComponentType<P>> } {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;
  const preload = () => {
    if (loaded) return Promise.resolve(loaded);
    pending ??= loader().then(
      (m) => (loaded = m.default),
      (e) => {
        pending = null;
        throw e;
      },
    );
    return pending;
  };

  function Lazy(props: P) {
    const [, force] = useState(0);
    const [error, setError] = useState<unknown>(null);
    useEffect(() => {
      if (loaded) return;
      let alive = true;
      preload().then(
        () => alive && force((n) => n + 1),
        (e) => alive && setError(e),
      );
      return () => {
        alive = false;
      };
    }, []);
    if (loaded) {
      const C = loaded;
      return <C {...props} />;
    }
    if (error) {
      const E = opts.error;
      const retry = () => {
        setError(null);
        preload().then(() => force((n) => n + 1), setError);
      };
      return E ? (
        <E error={error} retry={retry} />
      ) : (
        <p role="alert">화면을 불러오지 못했습니다.</p>
      );
    }
    const F = opts.fallback;
    return F ? <F /> : <div aria-busy="true" />;
  }
  return Object.assign(Lazy, { preload });
}

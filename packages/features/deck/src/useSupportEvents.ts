import { useEffect, useMemo, useState } from 'preact/hooks';
import { knownSupportEvents, loadSupportEvents, type SupportEvents } from './data.ts';

/** 카드들의 이벤트를 읽는다. 읽는 중이면 null. 이미 읽은 카드뿐이면 기다리지 않는다 */
export function useSupportEvents(ids: readonly string[]) {
  const key = ids.join();
  const [state, setState] = useState<{ key: string; events?: SupportEvents; error?: unknown }>();
  const [attempt, setAttempt] = useState(0);
  const known = useMemo(() => knownSupportEvents(ids), [key]);
  useEffect(() => {
    if (known) return;
    let alive = true;
    loadSupportEvents(ids).then(
      (events) => alive && setState({ key, events }),
      (error: unknown) => alive && setState({ key, error }),
    );
    return () => {
      alive = false;
    };
  }, [key, attempt]);
  const now = state?.key === key ? state : undefined;
  const retry = () => {
    setState(undefined);
    setAttempt((n) => n + 1);
  };
  return { events: known ?? now?.events ?? null, error: now?.error, retry };
}

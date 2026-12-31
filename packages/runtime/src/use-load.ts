import { useEffect, useState } from 'preact/hooks';

export interface LoadState<T> {
  /** 읽은 값. 읽는 중이거나 실패했으면 없음 */
  data?: T;
  /** 실패 원인. 읽는 중이거나 성공했으면 없음 */
  error?: unknown;
  /** 값과 오류를 비우고(읽는 중으로) 처음부터 다시 읽는다 */
  retry: () => void;
}

/**
 * 화면이 열릴 때 데이터를 한 번 읽고, 실패하면 다시 시도할 수 있게 한다.
 *   const { data, error, retry } = useLoad(loadDeckData);
 *
 * `load`는 열릴 때와 `retry`할 때만 부른다(렌더마다 다른 함수를 넘겨도 다시 읽지 않는다).
 * 캐시는 `load`가 맡는다. 화면이 닫힌 뒤나 다시 시도한 뒤에 온 이전 결과는 버린다.
 */
export function useLoad<T>(load: () => Promise<T>): LoadState<T> {
  const [state, setState] = useState<Omit<LoadState<T>, 'retry'>>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    load().then(
      (data) => alive && setState({ data }),
      (error: unknown) => alive && setState({ error }),
    );
    return () => {
      alive = false;
    };
  }, [attempt]);
  const retry = () => {
    setState({});
    setAttempt((n) => n + 1);
  };
  return { ...state, retry };
}

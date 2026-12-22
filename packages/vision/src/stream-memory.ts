/**
 * 흐름(stream)별 기억. 한 분석기를 여러 파이프라인이 함께 쓰므로 한 흐름만 지울 수 있게 나눠 둔다.
 */
export interface StreamMemory<T> {
  get(stream: string, key: string): T | undefined;
  set(stream: string, key: string, value: T): void;
  delete(stream: string, key: string): void;
  /** stream을 주면 그 흐름만 비운다 */
  clear(stream?: string): void;
}

export function createStreamMemory<T>(): StreamMemory<T> {
  const streams = new Map<string, Map<string, T>>();
  return {
    get: (stream, key) => streams.get(stream)?.get(key),
    set(stream, key, value) {
      let m = streams.get(stream);
      if (!m) streams.set(stream, (m = new Map()));
      m.set(key, value);
    },
    delete(stream, key) {
      streams.get(stream)?.delete(key);
    },
    clear(stream) {
      if (stream === undefined) streams.clear();
      else streams.delete(stream);
    },
  };
}

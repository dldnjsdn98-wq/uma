import {
  createWorkerClient,
  type CallOptions,
  type ClientOptions,
  type WorkerClient,
} from './client.ts';
import type { MethodArgs, MethodName, MethodResult, WorkerApi, WorkerLike } from './protocol.ts';

export interface WorkerPool<A extends WorkerApi> {
  /** 요청이 가장 적은 Worker에 보낸다(부족하면 size까지 새로 만든다) */
  call<M extends MethodName<A>>(
    method: M,
    args: MethodArgs<A, M>,
    opts?: CallOptions,
  ): Promise<MethodResult<A, M>>;
  readonly size: number;
  /** 만들어진 Worker 수 */
  readonly created: number;
  terminate(): void;
}

/** Worker 재사용 풀. Worker는 필요할 때 만들고 terminate 전까지 계속 쓴다. */
export function createPool<A extends WorkerApi>(
  factory: () => WorkerLike,
  size = 1,
  opts?: ClientOptions,
): WorkerPool<A> {
  const clients: WorkerClient<A>[] = [];
  const pick = (): WorkerClient<A> => {
    const idle = clients.find((c) => c.pending === 0);
    if (idle) return idle;
    if (clients.length < size) {
      const c = createWorkerClient<A>(factory, opts);
      clients.push(c);
      return c;
    }
    return clients.reduce((a, b) => (b.pending < a.pending ? b : a));
  };
  return {
    size,
    get created() {
      return clients.length;
    },
    call: (method, args, o) => pick().call(method, args, o),
    terminate() {
      for (const c of clients.splice(0)) c.terminate();
    },
  };
}

const named = new Map<string, WorkerPool<WorkerApi>>();

/**
 * 이름 붙은 풀(앱 전체에서 하나). 같은 이름이면 같은 풀을 돌려준다.
 *   const vision = pool('vision', () => new Worker(...), 1)
 */
export function pool<A extends WorkerApi>(
  name: string,
  factory: () => WorkerLike,
  size = 1,
  opts?: ClientOptions,
): WorkerPool<A> {
  let p = named.get(name);
  if (!p) {
    p = createPool<WorkerApi>(factory, size, opts);
    named.set(name, p);
  }
  return p as unknown as WorkerPool<A>;
}

/** 이름 붙은 풀을 종료하고 지운다 */
export function disposePool(name: string): void {
  named.get(name)?.terminate();
  named.delete(name);
}

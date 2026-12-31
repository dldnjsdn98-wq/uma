import {
  WorkerError,
  type FromWorker,
  type MethodArgs,
  type MethodName,
  type MethodResult,
  type ToWorker,
  type WorkerApi,
  type WorkerLike,
} from './protocol.ts';

export interface CallOptions<P = unknown> {
  onProgress?: (data: P) => void;
  signal?: AbortSignal;
  /** 인자와 함께 소유권을 넘길 버퍼(큰 이미지) */
  transfer?: Transferable[];
}

export interface ClientOptions {
  /**
   * 취소 후 이 시간(ms) 안에 Worker가 끝내지 않으면 Worker를 종료하고 다음 요청 때 새로 만든다.
   * 동기 반복 중이라 cancel을 못 받는 경우의 안전장치. 기본 1500.
   */
  hardCancelMs?: number;
}

export interface WorkerClient<A extends WorkerApi> {
  call<M extends MethodName<A>>(
    method: M,
    args: MethodArgs<A, M>,
    opts?: CallOptions,
  ): Promise<MethodResult<A, M>>;
  /** 처리 중인 요청 수 */
  readonly pending: number;
  /** Worker를 종료한다(다음 call에서 다시 만든다) */
  terminate(): void;
}

interface Pending {
  resolve(v: unknown): void;
  reject(e: unknown): void;
  onProgress?: (d: unknown) => void;
}

/**
 * Worker 하나를 요청 id 기반으로 쓴다. Worker는 처음 call할 때 만들고 계속 재사용한다.
 * 같은 Worker에 남아 있는 데이터(템플릿·OpenCV 초기화)는 다음 요청에서 그대로 쓴다.
 */
export function createWorkerClient<A extends WorkerApi>(
  factory: () => WorkerLike,
  opts: ClientOptions = {},
): WorkerClient<A> {
  const hardCancelMs = opts.hardCancelMs ?? 1500;
  let worker: WorkerLike | null = null;
  let seq = 0;
  const pending = new Map<number, Pending>();
  /** 취소했지만 Worker가 아직 끝내지 않은 요청 → 강제 종료 타이머 */
  const cancelling = new Map<number, ReturnType<typeof setTimeout>>();

  const failAll = (err: WorkerError) => {
    for (const p of pending.values()) p.reject(err);
    pending.clear();
    for (const t of cancelling.values()) clearTimeout(t);
    cancelling.clear();
  };

  const kill = () => {
    worker?.terminate();
    worker = null;
  };

  const ensure = (): WorkerLike => {
    if (worker) return worker;
    const w = factory();
    w.addEventListener('message', (e) => {
      if (w !== worker) return;
      const msg = e.data as FromWorker;
      if (!msg || typeof msg !== 'object' || msg.kind === 'ready') return;
      if (cancelling.has(msg.id) && msg.kind !== 'progress') {
        clearTimeout(cancelling.get(msg.id));
        cancelling.delete(msg.id);
        return;
      }
      const p = pending.get(msg.id);
      if (!p) return;
      if (msg.kind === 'progress') p.onProgress?.(msg.data);
      else {
        pending.delete(msg.id);
        if (msg.kind === 'result') p.resolve(msg.value);
        else p.reject(new WorkerError(msg.error.code, msg.error.message));
      }
    });
    w.addEventListener('error', (e) => {
      if (w !== worker) return;
      kill();
      failAll(new WorkerError('crashed', e?.message || 'worker error'));
    });
    worker = w;
    return w;
  };

  return {
    get pending() {
      return pending.size;
    },
    terminate() {
      kill();
      failAll(new WorkerError('aborted', 'terminated'));
    },
    call(method, args, o = {}) {
      return new Promise((resolve, reject) => {
        if (o.signal?.aborted) {
          reject(new WorkerError('aborted', 'aborted'));
          return;
        }
        const id = ++seq;
        const w = ensure();
        const onAbort = () => {
          if (!pending.has(id)) return;
          pending.delete(id);
          reject(new WorkerError('aborted', 'aborted'));
          if (worker !== w) return;
          w.postMessage({ kind: 'cancel', id } satisfies ToWorker);
          cancelling.set(
            id,
            setTimeout(() => {
              cancelling.delete(id);
              if (worker !== w) return;
              // 응답이 없으면 강제 종료(같은 Worker의 다른 요청도 실패로 끝난다)
              kill();
              failAll(new WorkerError('crashed', 'worker did not stop after cancel'));
            }, hardCancelMs),
          );
        };
        pending.set(id, {
          resolve: (v) => {
            o.signal?.removeEventListener('abort', onAbort);
            resolve(v as never);
          },
          reject: (e) => {
            o.signal?.removeEventListener('abort', onAbort);
            reject(e);
          },
          onProgress: o.onProgress,
        });
        o.signal?.addEventListener('abort', onAbort, { once: true });
        try {
          w.postMessage({ kind: 'call', id, method, args } satisfies ToWorker, o.transfer ?? []);
        } catch (e) {
          // 복제할 수 없는 인자 등: 보내지 못한 요청을 남기면 나중에 취소할 때 멀쩡한 Worker를 끝낸다(D314)
          pending.get(id)?.reject(e);
          pending.delete(id);
        }
      });
    },
  };
}

import {
  isWithTransfer,
  type CallContext,
  type FromWorker,
  type ToWorker,
  type WorkerScopeLike,
} from './protocol.ts';

/** Worker 안에서 메서드 표를 등록한다. 처리기는 (args, ctx) => 결과(또는 Promise). */
export type Handlers = Record<string, (args: never, ctx: CallContext) => unknown>;

/**
 * Worker 쪽 진입. 요청마다 AbortController를 만들고, cancel 메시지가 오면 abort한다.
 * 처리기는 긴 반복 중에 await로 양보해야 cancel을 받을 수 있다(@uma/vision 매처는 10개마다 양보).
 */
export function exposeWorker(handlers: Handlers, scope: WorkerScopeLike): void {
  const running = new Map<number, AbortController>();
  const send = (m: FromWorker, transfer?: Transferable[]) => scope.postMessage(m, transfer);

  scope.addEventListener('message', (e) => {
    const msg = e.data as ToWorker;
    if (!msg || typeof msg !== 'object') return;
    if (msg.kind === 'cancel') {
      running.get(msg.id)?.abort();
      return;
    }
    if (msg.kind !== 'call') return;
    const { id, method, args } = msg;
    const fn = handlers[method];
    if (!fn) {
      send({ kind: 'error', id, error: { code: 'unknown-method', message: method } });
      return;
    }
    const ac = new AbortController();
    running.set(id, ac);
    const ctx: CallContext = {
      signal: ac.signal,
      progress: (data) => {
        if (!ac.signal.aborted) send({ kind: 'progress', id, data });
      },
    };
    Promise.resolve()
      .then(() => fn(args as never, ctx))
      .then(
        (value) => {
          if (ac.signal.aborted) throw abortErr();
          if (isWithTransfer(value))
            send({ kind: 'result', id, value: value.value }, value.transfer);
          else send({ kind: 'result', id, value });
        },
        (err) => {
          throw ac.signal.aborted ? abortErr() : err;
        },
      )
      .catch((err: unknown) => {
        const aborted = ac.signal.aborted || (err instanceof Error && err.name === 'AbortError');
        const code = aborted
          ? 'aborted'
          : (((err as { code?: unknown })?.code as string | undefined) ?? 'failed');
        send({
          kind: 'error',
          id,
          error: { code: String(code), message: err instanceof Error ? err.message : String(err) },
        });
      })
      .finally(() => running.delete(id));
  });
  send({ kind: 'ready' });
}

function abortErr(): Error {
  const e = new Error('aborted');
  e.name = 'AbortError';
  return e;
}

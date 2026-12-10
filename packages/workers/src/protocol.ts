/**
 * Worker 요청 프로토콜(T03 계약). 메인 ↔ Worker 메시지는 모두 요청 id를 단다.
 *
 *   메인 → Worker: { kind: 'call', id, method, args } | { kind: 'cancel', id }
 *   Worker → 메인: { kind: 'progress', id, data } | { kind: 'result', id, value }
 *                 | { kind: 'error', id, error: { code, message } } | { kind: 'ready' }
 *
 * - progress는 여러 번, result·error는 요청마다 한 번만 온다.
 * - cancel을 받은 Worker는 처리기의 signal을 abort하고 error(code 'aborted')로 끝낸다.
 */

/** Worker가 내놓는 메서드 표: 이름 → (인자) => 결과. 진행률 타입은 P */
export type WorkerApi = Record<string, (args: never) => unknown>;

export type MethodName<A extends WorkerApi> = keyof A & string;
export type MethodArgs<A extends WorkerApi, M extends MethodName<A>> = Parameters<A[M]>[0];
export type MethodResult<A extends WorkerApi, M extends MethodName<A>> = Awaited<ReturnType<A[M]>>;

export type ToWorker =
  { kind: 'call'; id: number; method: string; args: unknown } | { kind: 'cancel'; id: number };

export type FromWorker =
  | { kind: 'progress'; id: number; data: unknown }
  | { kind: 'result'; id: number; value: unknown }
  | { kind: 'error'; id: number; error: WorkerErrorInfo }
  | { kind: 'ready' };

export interface WorkerErrorInfo {
  /** 'aborted' | 'unknown-method' | 'crashed' | 처리기가 정한 코드 */
  code: string;
  message: string;
}

export class WorkerError extends Error {
  override name = 'WorkerError';
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const isAbort = (e: unknown): boolean =>
  (e instanceof WorkerError && e.code === 'aborted') ||
  (e instanceof Error && e.name === 'AbortError');

/** Worker 인스턴스의 최소 모양(브라우저 Worker, 테스트용 가짜 모두) */
export interface WorkerLike {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  addEventListener(type: 'message', fn: (e: { data: unknown }) => void): void;
  addEventListener(type: 'error', fn: (e: { message?: string }) => void): void;
  terminate(): void;
}

/** Worker 안쪽 전역의 최소 모양(self) */
export interface WorkerScopeLike {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  addEventListener(type: 'message', fn: (e: { data: unknown }) => void): void;
}

/** 처리기에 주는 문맥 */
export interface CallContext {
  signal: AbortSignal;
  progress(data: unknown): void;
}

/** 결과와 함께 넘길 Transferable(복사 대신 소유권 이전) */
export interface WithTransfer<T> {
  __transfer: true;
  value: T;
  transfer: Transferable[];
}

export function withTransfer<T>(value: T, transfer: Transferable[]): T {
  return { __transfer: true, value, transfer } as unknown as T;
}

export const isWithTransfer = (v: unknown): v is WithTransfer<unknown> =>
  !!v && typeof v === 'object' && (v as { __transfer?: unknown }).__transfer === true;

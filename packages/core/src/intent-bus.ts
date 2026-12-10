/**
 * 타입이 붙은 요청 버스(제네릭). 앱에서 쓰는 인스턴스는 `@uma/runtime`의 `intents`다.
 * 각 intent는 받는 쪽이 정확히 하나다(같은 이름을 두 번 등록하면 오류).
 */

export interface IntentSpec {
  payload: unknown;
  result: unknown;
}

export type IntentSpecMap = { [name: string]: IntentSpec };

export type IntentHandler<S extends IntentSpec> = (
  payload: S['payload'],
) => S['result'] | Promise<S['result']>;

export type IntentHandlerMap<M extends IntentSpecMap> = {
  [K in keyof M]?: IntentHandler<M[K]>;
};

export class IntentError extends Error {
  constructor(
    message: string,
    readonly intent: string,
  ) {
    super(message);
    this.name = 'IntentError';
  }
}

export interface IntentBus<M extends IntentSpecMap> {
  /** 받는 쪽을 등록한다. 해제 함수를 돌려준다. */
  register(owner: string, handlers: IntentHandlerMap<M>): () => void;
  /** 요청을 보낸다. 받는 쪽이 없으면 IntentError로 거부된다. */
  send<K extends keyof M & string>(name: K, payload: M[K]['payload']): Promise<M[K]['result']>;
  /** 받는 쪽이 등록돼 있는지(메뉴·버튼을 숨길지 판단). */
  has(name: keyof M & string): boolean;
  /** 디버그용: 이름 → 소유자 */
  owners(): ReadonlyMap<string, string>;
}

export function createIntentBus<M extends IntentSpecMap>(): IntentBus<M> {
  const handlers = new Map<string, { owner: string; fn: (p: unknown) => unknown }>();

  return {
    register(owner, map) {
      const names: string[] = [];
      for (const [name, fn] of Object.entries(map)) {
        if (!fn) continue;
        const existing = handlers.get(name);
        if (existing) {
          for (const n of names) handlers.delete(n);
          throw new IntentError(
            `intent "${name}"는 이미 "${existing.owner}"가 받고 있습니다`,
            name,
          );
        }
        handlers.set(name, { owner, fn: fn as (p: unknown) => unknown });
        names.push(name);
      }
      return () => {
        for (const n of names) {
          if (handlers.get(n)?.owner === owner) handlers.delete(n);
        }
      };
    },
    async send(name, payload) {
      const h = handlers.get(name);
      if (!h) throw new IntentError(`intent "${name}"를 받을 기능이 없습니다`, name);
      return (await h.fn(payload)) as never;
    },
    has(name) {
      return handlers.has(name);
    },
    owners() {
      return new Map([...handlers].map(([k, v]) => [k, v.owner]));
    },
  };
}

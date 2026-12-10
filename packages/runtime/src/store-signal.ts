import { batch, signal, type ReadonlySignal } from '@preact/signals';
import type { KeyedStoreDefinition, SingleStoreDefinition } from '@uma/schema';
import type { KeyedStore } from '@uma/storage';
import { createLogger } from '@uma/core';
import { getStorage, onRuntimeReady } from './context.ts';

const log = createLogger('runtime');

export interface PersistedValue<T> {
  /** 현재 값(불러오기 전에는 기본값) */
  readonly value: ReadonlySignal<T>;
  /** 저장소에서 불러왔는지 */
  readonly loaded: ReadonlySignal<boolean>;
  /** 값을 바꾸고 저장한다(화면은 즉시 바뀐다). 저장 실패 시 이전 값으로 되돌리고 예외 */
  set(next: T): Promise<void>;
  update(fn: (current: T) => T): Promise<void>;
  /** 저장소에서 다시 읽는다 */
  reload(): Promise<void>;
}

const cache = new WeakMap<SingleStoreDefinition<unknown>, PersistedValue<unknown>>();

/**
 * single store를 시그널로 쓴다. 같은 정의에는 항상 같은 객체를 돌려준다.
 * 기능의 selectors.ts에서 읽기 전용으로 공개할 때도 이것을 쓴다.
 */
export function persisted<T>(def: SingleStoreDefinition<T>): PersistedValue<T> {
  const hit = cache.get(def as SingleStoreDefinition<unknown>);
  if (hit) return hit as PersistedValue<T>;

  const value = signal<T>(def.defaults());
  const loaded = signal(false);
  let version = 0;

  const reload = async () => {
    const v = ++version;
    const data = await getStorage().single(def).get();
    if (v !== version) return; // 더 나중 요청이 있었음
    batch(() => {
      value.value = data;
      loaded.value = true;
    });
  };

  const safeReload = () => reload().catch((e) => log.error(`store "${def.name}" 불러오기 실패`, e));
  onRuntimeReady((ctx) => {
    // 등록(startFeatures) 전이면 등록될 때 알림을 받아 읽는다.
    ctx.storage.subscribe(def.name, () => {
      if (ctx.storage.isRegistered(def.name)) void safeReload();
    });
    if (ctx.storage.isRegistered(def.name)) void safeReload();
  });

  const api: PersistedValue<T> = {
    value,
    loaded,
    async set(next) {
      const prev = value.value;
      ++version;
      value.value = next;
      try {
        await getStorage().single(def).set(next);
      } catch (e) {
        // 그사이 다른 set이 값을 바꿨으면 그 값을 지우지 않는다
        if (value.value === next) value.value = prev;
        throw e;
      }
    },
    async update(fn) {
      await api.set(fn(value.value));
    },
    reload,
  };
  cache.set(def as SingleStoreDefinition<unknown>, api as PersistedValue<unknown>);
  return api;
}

/** keyed store 핸들(실행 환경 준비 뒤에 부른다). */
export function keyedStore<T>(def: KeyedStoreDefinition<T>): KeyedStore<T> {
  return getStorage().keyed(def);
}

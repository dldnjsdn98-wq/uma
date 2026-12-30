import { batch, signal, type ReadonlySignal } from '@preact/signals';
import type { KeyedStoreDefinition, SingleStoreDefinition } from '@uma/schema';
import type { KeyedStore } from '@uma/storage';
import { createLogger } from '@uma/core';
import { getStorage, onRuntimeReady } from './context.ts';
import { sameValue } from './same-value.ts';

const log = createLogger('runtime');

export interface PersistedValue<T> {
  /** 현재 값(불러오기 전에는 기본값) */
  readonly value: ReadonlySignal<T>;
  /** 저장소에서 불러왔는지 */
  readonly loaded: ReadonlySignal<boolean>;
  /**
   * 값을 바꾸고 저장한다(화면은 즉시 바뀐다). 저장하지 못하면 마지막으로 저장된 값으로 되돌리고 예외를 던진다.
   * 그 뒤 저장소를 다시 읽어 맞춘다
   */
  set(next: T): Promise<void>;
  /**
   * 지금 값에서 고쳐 저장한다. 화면은 fn(화면의 값)으로 즉시 바뀐다. 저장된 값이 화면의 값과 다르면
   * (아직 다 읽지 못했거나 다른 탭이 바꿈) 저장된 값에서 fn을 다시 불러 그 결과를 저장하고 화면도 맞춘다.
   * 그래서 fn은 두 번 불릴 수 있다: 바깥 값을 바꾸지 말고 받은 값만 고쳐 돌려준다.
   */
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
  /** 저장소에 있다고 마지막으로 확인한 값. 화면의 값은 아직 저장되지 않았을 수 있다 */
  let stored = value.value;
  const loaded = signal(false);
  let version = 0;

  const reload = async () => {
    const v = ++version;
    const data = await getStorage().single(def).get();
    if (v !== version) return; // 더 나중 요청이 있었음
    stored = data;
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

  /** 화면을 next로 먼저 바꾸고 write로 저장한다. write는 실제로 저장한 값을 돌려준다 */
  const save = async (next: T, write: () => Promise<T>) => {
    ++version;
    value.value = next;
    try {
      const written = await write();
      stored = written;
      // 그사이 다른 저장이 값을 바꿨으면 그 값을 지우지 않는다(실패했을 때도 같다)
      if (value.value === next) value.value = written;
    } catch (e) {
      // 저장 앞의 화면 값으로 되돌리지 않는다: 그 값도 저장하지 못한 것일 수 있다(D455)
      if (value.value === next) value.value = stored;
      // 다른 탭이 바꿨거나 위에서 처음 읽기를 무효로 했을 수 있어 다시 읽는다. 그사이 다음 저장이 시작되면 버린다
      // 이미 줄 선 다음 저장이 있으면 get이 그것이 끝난 뒤에 읽으므로, 그 값을 옛 값으로 덮지 않는다
      void safeReload();
      throw e;
    }
  };

  const api: PersistedValue<T> = {
    value,
    loaded,
    set: (next) =>
      save(next, async () => {
        await getStorage().single(def).set(next);
        return next;
      }),
    async update(fn) {
      const seen = value.value;
      const next = fn(seen);
      await save(next, () =>
        getStorage()
          .single(def)
          .update((saved) => (sameValue(saved, seen) ? next : fn(saved))),
      );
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

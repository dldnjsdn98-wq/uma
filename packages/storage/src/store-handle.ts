import { createLogger } from '@uma/core';
import type { KeyedStoreDefinition, SingleStoreDefinition, StoreDefinition } from '@uma/schema';
import { SINGLE_KEY, type StorageBackend, type StoreContent } from './backend.ts';
import { StoreVersionError } from './define.ts';

const log = createLogger('storage');

export type StoreListener = () => void;

export interface SingleStore<T> {
  readonly def: SingleStoreDefinition<T>;
  /** 저장된 값(없거나 형식이 깨졌으면 기본값). */
  get(): Promise<T>;
  /** 값을 검증해 저장한다. 형식이 맞지 않으면 예외. */
  set(value: T): Promise<void>;
  /** 읽고 고쳐 쓴다. 같은 store의 쓰기는 부른 순서대로 하나씩 돌아 겹쳐도 잃지 않는다. */
  update(fn: (current: T) => T): Promise<T>;
  /** 기본값으로 되돌린다(저장된 값 삭제). */
  reset(): Promise<void>;
  subscribe(listener: StoreListener): () => void;
}

/**
 * single store 둘을 한 값처럼: 같은 때의 둘을 읽고, 고쳐 쓰기는 읽기부터 쓰기까지 한 트랜잭션으로 한다(하나만 바뀌거나, 그사이
 * 다른 탭이 쓴 것을 덮지 않는다). 저장된 버전이 더 새것이면 StoreVersionError
 */
export interface StorePair<A, B> {
  get(): Promise<[A, B]>;
  update(fn: (a: A, b: B) => [A, B]): Promise<[A, B]>;
}

export interface KeyedStore<T> {
  readonly def: KeyedStoreDefinition<T>;
  get(id: string): Promise<T | undefined>;
  put(id: string, value: T): Promise<void>;
  delete(id: string): Promise<void>;
  /** 모든 항목(키 순). 형식이 깨진 항목은 건너뛴다. */
  list(): Promise<{ id: string; value: T }[]>;
  clear(): Promise<void>;
  subscribe(listener: StoreListener): () => void;
}

/** store가 바뀐 것을 알리고 듣는 통로(store 이름별) */
export interface StoreChannel {
  emit(name: string): void;
  subscribe(name: string, listener: StoreListener): () => void;
}

export function createStoreChannel(): StoreChannel {
  const listeners = new Map<string, Set<StoreListener>>();
  return {
    emit(name) {
      for (const l of listeners.get(name) ?? []) {
        try {
          l();
        } catch (e) {
          log.error('store listener 오류', name, e);
        }
      }
    },
    subscribe(name, l) {
      let set = listeners.get(name);
      if (!set) listeners.set(name, (set = new Set()));
      set.add(l);
      return () => set.delete(l);
    },
  };
}

/**
 * store 이름마다의 줄. 읽고 고쳐 쓰는 single의 쓰기와 백업 복원만 줄에 서고, 나머지는 줄이 빌 때를 기다린다.
 * 손잡이는 부를 때마다 새로 생기므로 줄은 Storage가 하나를 가진다.
 */
export interface StoreQueue {
  /** 줄에 서서 부른 순서대로 하나씩 돈다. 이름을 여럿 주면 그 store들의 앞 작업을 모두 기다린다. */
  exclusive<R>(names: readonly string[], task: () => Promise<R>): Promise<R>;
  /** 먼저 줄 선 작업만 기다리고, 기다릴 것이 없으면 바로 돈다. 자신은 줄에 서지 않는다. */
  after<R>(names: readonly string[], task: () => Promise<R>): Promise<R>;
}

export function createStoreQueue(): StoreQueue {
  /** 줄의 마지막 작업이 끝나는 때. 실패하지 않는다(하나가 실패해도 다음 것은 돈다) */
  const tails = new Map<string, Promise<unknown>>();
  const after: StoreQueue['after'] = (names, task) => {
    const before = names.flatMap((n) => tails.get(n) ?? []);
    return before.length ? Promise.all(before).then(task) : task();
  };
  return {
    after,
    exclusive(names, task) {
      const run = after(names, task);
      const done = () => {
        for (const n of names) if (tails.get(n) === tail) tails.delete(n);
      };
      const tail: Promise<void> = run.then(done, done);
      for (const n of names) tails.set(n, tail);
      return run;
    },
  };
}

/** 등록한 뒤에 다른 탭이 더 새 버전으로 올렸으면 거부한다: 이 탭은 그 형식을 몰라, 옛 형식으로 덮거나 잘못 읽는다 */
export function assertKnownVersions(
  defs: readonly Pick<StoreDefinition<unknown>, 'name' | 'version'>[],
  contents: readonly StoreContent[],
): void {
  defs.forEach((def, i) => {
    const stored = contents[i]!.version;
    if (stored !== undefined && stored > def.version)
      throw new StoreVersionError(def.name, stored, def.version);
  });
}

function parseSingle<T>(def: SingleStoreDefinition<T>, raw: unknown): T {
  if (raw === undefined) return def.defaults();
  const parsed = def.schema.safeParse(raw);
  if (parsed.success) return parsed.data;
  log.warn(`store "${def.name}" 값 형식이 맞지 않아 기본값을 씁니다`, parsed.error.issues);
  return def.defaults();
}

/** single store 둘의 손잡이. 등록 여부는 부르는 쪽(Storage)이 확인한다. */
export function storePair<A, B>(
  a: SingleStoreDefinition<A>,
  b: SingleStoreDefinition<B>,
  backend: StorageBackend,
  channel: StoreChannel,
  queue: StoreQueue,
): StorePair<A, B> {
  const names = [a.name, b.name];
  const parse = (contents: readonly StoreContent[]): [A, B] => {
    assertKnownVersions([a, b], contents);
    const [x, y] = contents.map(({ entries }) => entries.find(([k]) => k === SINGLE_KEY)?.[1]);
    return [parseSingle(a, x), parseSingle(b, y)];
  };
  return {
    // 따로 읽으면 그 사이 다른 탭이 둘을 바꿔, 앞의 것과 뒤의 것이 섞인다
    get: () => queue.after(names, async () => parse(await backend.readMany(names))),
    update: (fn) =>
      queue.exclusive(names, async () => {
        let next!: [A, B];
        await backend.updateMany(names, (now) => {
          next = fn(...parse(now));
          return [
            { store: a.name, entries: [[SINGLE_KEY, a.schema.parse(next[0])]], version: a.version },
            { store: b.name, entries: [[SINGLE_KEY, b.schema.parse(next[1])]], version: b.version },
          ];
        });
        for (const n of names) channel.emit(n);
        return next;
      }),
  };
}

/** 값 하나짜리 store를 읽고 쓰는 손잡이. 등록 여부는 부르는 쪽(Storage)이 확인한다. */
export function singleStore<T>(
  def: SingleStoreDefinition<T>,
  backend: StorageBackend,
  channel: StoreChannel,
  queue: StoreQueue,
): SingleStore<T> {
  const read = async () => parseSingle(def, await backend.get(def.name, SINGLE_KEY));
  /** 검증을 마친 값을 쓴다(줄 안에서만 부른다) */
  const write = async (valid: T) => {
    await backend.put(def.name, SINGLE_KEY, valid);
    channel.emit(def.name);
  };
  return {
    def,
    get: () => queue.after([def.name], read),
    async set(value) {
      // 줄에서 기다리는 동안 원본이 바뀌어도 부른 때의 값을 쓰게 먼저 검증(복사)한다
      const valid = def.schema.parse(value);
      await queue.exclusive([def.name], () => write(valid));
    },
    update: (fn) =>
      queue.exclusive([def.name], async () => {
        const next = fn(await read());
        await write(def.schema.parse(next));
        return next;
      }),
    reset: () =>
      queue.exclusive([def.name], async () => {
        await backend.delete(def.name, SINGLE_KEY);
        channel.emit(def.name);
      }),
    subscribe: (l) => channel.subscribe(def.name, l),
  };
}

/** 항목이 여럿인 store를 읽고 쓰는 손잡이. 등록 여부는 부르는 쪽(Storage)이 확인한다. */
export function keyedStore<T>(
  def: KeyedStoreDefinition<T>,
  backend: StorageBackend,
  channel: StoreChannel,
  queue: StoreQueue,
): KeyedStore<T> {
  const parse = (id: string, raw: unknown): T | undefined => {
    const r = def.schema.safeParse(raw);
    if (r.success) return r.data;
    log.warn(`store "${def.name}" 항목 "${id}" 형식이 맞지 않아 건너뜁니다`, r.error.issues);
    return undefined;
  };
  return {
    def,
    async get(id) {
      const raw = await queue.after([def.name], () => backend.get(def.name, id));
      return raw === undefined ? undefined : parse(id, raw);
    },
    async put(id, value) {
      if (!id) throw new Error('빈 id는 쓸 수 없습니다');
      const valid = def.schema.parse(value);
      await queue.after([def.name], () => backend.put(def.name, id, valid));
      channel.emit(def.name);
    },
    async delete(id) {
      await queue.after([def.name], () => backend.delete(def.name, id));
      channel.emit(def.name);
    },
    async list() {
      const out: { id: string; value: T }[] = [];
      for (const [id, raw] of await queue.after([def.name], () => backend.entries(def.name))) {
        const v = parse(id, raw);
        if (v !== undefined) out.push({ id, value: v });
      }
      return out;
    },
    async clear() {
      await queue.after([def.name], () => backend.replaceAll(def.name, [], def.version));
      channel.emit(def.name);
    },
    subscribe: (l) => channel.subscribe(def.name, l),
  };
}

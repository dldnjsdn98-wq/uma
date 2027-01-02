/**
 * 저장 백엔드. 앱은 IndexedDB(createIdbBackend), 테스트는 메모리(createMemoryBackend)를 쓴다.
 * 키는 (store 이름, 항목 키) 쌍이다. single store는 항목 키로 SINGLE_KEY를 쓴다.
 */
export const SINGLE_KEY = '';

export type Entry = readonly [key: string, value: unknown];

/**
 * 마이그레이션 결과. done: 바꿨다. current: 이미 목표 버전이다(다른 탭이 먼저 했다).
 * changed: 저장된 버전이 기대와 달라 아무것도 하지 않았다(다시 읽고 판단한다).
 */
export type MigrateResult =
  { status: 'done' | 'current' } | { status: 'changed'; stored: number | undefined };

/** replaceMany의 한 store분 */
export interface StoreReplacement {
  store: string;
  entries: readonly Entry[];
  version: number;
}

/** readMany의 한 store분. 버전을 적은 적이 없으면 undefined */
export interface StoreContent {
  store: string;
  entries: Entry[];
  version: number | undefined;
}

/** 항목 키 검사: 문자열만(빈 문자열은 single store의 SINGLE_KEY). 아니면 예외 */
export function assertEntryKeys(store: string, entries: readonly Entry[]): void {
  for (const e of entries) {
    if (!Array.isArray(e) || e.length !== 2 || typeof e[0] !== 'string')
      throw new Error(`store "${store}"의 항목 키가 잘못됐습니다`);
  }
}

export interface StorageBackend {
  get(store: string, key: string): Promise<unknown>;
  put(store: string, key: string, value: unknown): Promise<void>;
  delete(store: string, key: string): Promise<void>;
  entries(store: string): Promise<Entry[]>;
  /** 여러 store를 같은 때의 내용으로 읽는다(한 트랜잭션: 다른 탭의 쓰기가 사이에 끼지 않는다). 받은 순서대로 돌려준다 */
  readMany(stores: readonly string[]): Promise<StoreContent[]>;
  /** store 하나의 항목을 모두 바꾼다(원자적: 실패하면 아무것도 바꾸지 않는다). */
  replaceAll(store: string, entries: readonly Entry[], version: number): Promise<void>;
  /** 여러 store를 한 번에 바꾼다(한 트랜잭션: 하나라도 실패하면 모두 그대로). 백업 복원·되돌리기용 */
  replaceMany(items: readonly StoreReplacement[]): Promise<void>;
  /**
   * 여러 store를 읽고 고쳐 쓴다(한 쓰기 트랜잭션: 읽은 뒤에 다른 탭이 쓴 것을 덮지 않는다). change가 돌려준 store만 바꾼다.
   * change가 예외를 던지면 아무것도 바뀌지 않는다. 동기 함수여야 한다(IndexedDB 트랜잭션이 끊기지 않게)
   */
  updateMany(
    stores: readonly string[],
    change: (now: StoreContent[]) => readonly StoreReplacement[],
  ): Promise<void>;
  getVersion(store: string): Promise<number | undefined>;
  setVersion(store: string, version: number): Promise<void>;
  /**
   * 마이그레이션: 모든 항목에 transform을 적용하고 버전을 바꾼다(원자적).
   * 같은 트랜잭션 안에서 저장된 버전을 다시 읽어, 이미 version이면 current, expected와 다르면
   * changed를 돌려주고 아무것도 바꾸지 않는다(여러 탭이 동시에 시작해도 한 번만 돈다).
   * transform은 동기 함수여야 한다(IndexedDB 트랜잭션이 끊기지 않게).
   */
  migrate(
    store: string,
    transform: (entry: Entry) => Entry,
    version: number,
    expected: number | undefined,
  ): Promise<MigrateResult>;
  close(): void;
}

export function createMemoryBackend(): StorageBackend {
  const data = new Map<string, Map<string, unknown>>();
  const versions = new Map<string, number>();
  const bucket = (s: string) => {
    let b = data.get(s);
    if (!b) data.set(s, (b = new Map()));
    return b;
  };
  // 실제 저장처럼 복사본을 주고받는다(참조 공유로 인한 버그를 테스트에서 잡기 위해).
  const clone = <V>(v: V): V => (v === undefined ? v : structuredClone(v));

  const replaceMany: StorageBackend['replaceMany'] = async (items) => {
    // 모두 검사·복사한 뒤에 바꾼다(중간에 실패하면 아무것도 바뀌지 않음)
    const next = items.map(({ store, entries, version }) => {
      assertEntryKeys(store, entries);
      return { store, version, map: new Map(entries.map(([k, v]) => [k, clone(v)])) };
    });
    for (const { store, version, map } of next) {
      data.set(store, map);
      versions.set(store, version);
    }
  };

  const entriesOf = (s: string): Entry[] =>
    [...bucket(s)]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => [k, clone(v)] as const);

  const contentsOf = (stores: readonly string[]): StoreContent[] =>
    stores.map((store) => ({ store, entries: entriesOf(store), version: versions.get(store) }));

  return {
    async get(s, k) {
      return clone(bucket(s).get(k));
    },
    async put(s, k, v) {
      bucket(s).set(k, clone(v));
    },
    async delete(s, k) {
      bucket(s).delete(k);
    },
    async entries(s) {
      return entriesOf(s);
    },
    async readMany(stores) {
      return contentsOf(stores);
    },
    async replaceAll(s, entries, version) {
      await replaceMany([{ store: s, entries, version }]);
    },
    replaceMany,
    async updateMany(stores, change) {
      // 읽기부터 쓰기까지 기다리는 곳이 없어 사이에 다른 쓰기가 끼지 않는다
      await replaceMany(change(contentsOf(stores)));
    },
    async getVersion(s) {
      return versions.get(s);
    },
    async setVersion(s, v) {
      versions.set(s, v);
    },
    async migrate(s, transform, version, expected) {
      const stored = versions.get(s);
      if (stored === version) return { status: 'current' };
      if (stored !== expected) return { status: 'changed', stored };
      const next = new Map<string, unknown>();
      for (const [k, v] of bucket(s)) {
        const [nk, nv] = transform([k, clone(v)]);
        assertEntryKeys(s, [[nk, nv]]);
        next.set(nk, nv);
      }
      data.set(s, next);
      versions.set(s, version);
      return { status: 'done' };
    },
    close() {},
  };
}

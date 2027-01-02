import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction } from 'idb';
import {
  assertEntryKeys,
  type Entry,
  type MigrateResult,
  type StorageBackend,
  type StoreContent,
  type StoreReplacement,
} from './backend.ts';

/**
 * IndexedDB 구현. DB 구조는 고정이다(object store 2개).
 * 기능이 store를 새로 추가해도 DB 버전을 올릴 필요가 없다.
 *  - records: 키 [store, key] → 값
 *  - meta:    키 store → { version }
 */
interface UmaDB extends DBSchema {
  records: { key: [string, string]; value: unknown };
  meta: { key: string; value: { version: number } };
}

export const DEFAULT_DB_NAME = 'uma-gongbang';

const rangeOf = (store: string) => IDBKeyRange.bound([store], [store, []]);

/** 요청 하나의 결과는 tx.done으로 본다. 되돌릴 때 각 요청의 거부가 처리되지 않은 오류로 남지 않게 한다 */
const quiet = (p: Promise<unknown>): void => {
  p.catch(() => undefined);
};

/** 트랜잭션을 되돌린다. 이미 끝났으면 무시하고, done의 거부는 삼킨다(호출한 쪽이 원래 오류를 던짐). */
function abort(tx: { abort(): void; done: Promise<void> }): void {
  tx.done.catch(() => undefined);
  try {
    tx.abort();
  } catch {
    // 이미 끝난 트랜잭션
  }
}

type Tx<M extends IDBTransactionMode> = IDBPTransaction<UmaDB, ['records', 'meta'], M>;

/** 여러 store의 지금 내용을 그 트랜잭션에서 읽는다 */
function readIn<M extends IDBTransactionMode>(
  tx: Tx<M>,
  stores: readonly string[],
): Promise<StoreContent[]> {
  const records = tx.objectStore('records');
  const meta = tx.objectStore('meta');
  return Promise.all(
    stores.map(async (store) => {
      const [keys, values, saved] = await Promise.all([
        records.getAllKeys(rangeOf(store)),
        records.getAll(rangeOf(store)),
        meta.get(store),
      ]);
      const entries = keys.map(([, key], i): Entry => [key, values[i]]);
      return { store, entries, version: saved?.version };
    }),
  );
}

/** 여러 store의 내용을 그 트랜잭션에서 바꾼다. 키는 먼저 검사해 둔다 */
function writeIn(tx: Tx<'readwrite'>, items: readonly StoreReplacement[]): void {
  const records = tx.objectStore('records');
  for (const { store, entries, version } of items) {
    quiet(records.delete(rangeOf(store)));
    for (const [k, v] of entries) quiet(records.put(v, [store, k]));
    quiet(tx.objectStore('meta').put({ version }, store));
  }
}

export async function createIdbBackend(dbName = DEFAULT_DB_NAME): Promise<StorageBackend> {
  const db: IDBPDatabase<UmaDB> = await openDB<UmaDB>(dbName, 1, {
    upgrade(d) {
      d.createObjectStore('records');
      d.createObjectStore('meta');
    },
  });

  const replaceMany: StorageBackend['replaceMany'] = async (items) => {
    // 키를 먼저 모두 검사한다(트랜잭션을 열기 전에 실패)
    for (const { store, entries } of items) assertEntryKeys(store, entries);
    const tx = db.transaction(['records', 'meta'], 'readwrite');
    try {
      writeIn(tx, items);
    } catch (e) {
      // put이 동기 예외(복제할 수 없는 값 등)를 던지면 앞선 삭제·쓰기까지 모두 되돌린다
      abort(tx);
      throw e;
    }
    await tx.done;
  };

  return {
    async get(store, key) {
      return db.get('records', [store, key]);
    },
    async put(store, key, value) {
      await db.put('records', value, [store, key]);
    },
    async delete(store, key) {
      await db.delete('records', [store, key]);
    },
    async entries(store) {
      const tx = db.transaction('records');
      const out: Entry[] = [];
      for await (const cursor of tx.store.iterate(rangeOf(store))) {
        out.push([(cursor.key as [string, string])[1], cursor.value]);
      }
      await tx.done;
      return out;
    },
    async readMany(stores) {
      const tx = db.transaction(['records', 'meta']);
      const [out] = await Promise.all([readIn(tx, stores), tx.done]);
      return out;
    },
    async replaceAll(store, entries, version) {
      await replaceMany([{ store, entries, version }]);
    },
    replaceMany,
    async updateMany(stores, change) {
      const tx = db.transaction(['records', 'meta'], 'readwrite');
      try {
        const items = change(await readIn(tx, stores));
        for (const { store, entries } of items) assertEntryKeys(store, entries);
        writeIn(tx, items);
      } catch (e) {
        abort(tx);
        throw e;
      }
      await tx.done;
    },
    async getVersion(store) {
      return (await db.get('meta', store))?.version;
    },
    async setVersion(store, version) {
      await db.put('meta', { version }, store);
    },
    async migrate(store, transform, version, expected): Promise<MigrateResult> {
      const tx = db.transaction(['records', 'meta'], 'readwrite');
      try {
        // 버전 확인과 변환을 한 트랜잭션에서 한다: 다른 탭이 먼저 했으면 여기서 멈춘다
        const stored = (await tx.objectStore('meta').get(store))?.version;
        if (stored === version || stored !== expected) {
          await tx.done;
          return stored === version ? { status: 'current' } : { status: 'changed', stored };
        }
        const records = tx.objectStore('records');
        const changed: Entry[] = [];
        let cursor = await records.openCursor(rangeOf(store));
        while (cursor) {
          const key = (cursor.key as [string, string])[1];
          const [nk, nv] = transform([key, cursor.value]);
          assertEntryKeys(store, [[nk, nv]]);
          if (nk !== key) quiet(cursor.delete());
          changed.push([nk, nv]);
          cursor = await cursor.continue();
        }
        for (const [k, v] of changed) quiet(records.put(v, [store, k]));
        quiet(tx.objectStore('meta').put({ version }, store));
      } catch (e) {
        // 변환이 실패하면 지운 키까지 되돌린다(옛 데이터 그대로)
        abort(tx);
        throw e;
      }
      await tx.done;
      return { status: 'done' };
    },
    close() {
      db.close();
    },
  };
}

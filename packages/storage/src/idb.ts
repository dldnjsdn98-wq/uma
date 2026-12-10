import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Entry, StorageBackend } from './backend.ts';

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

export async function createIdbBackend(dbName = DEFAULT_DB_NAME): Promise<StorageBackend> {
  const db: IDBPDatabase<UmaDB> = await openDB<UmaDB>(dbName, 1, {
    upgrade(d) {
      d.createObjectStore('records');
      d.createObjectStore('meta');
    },
  });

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
    async replaceAll(store, entries, version) {
      const tx = db.transaction(['records', 'meta'], 'readwrite');
      const records = tx.objectStore('records');
      void records.delete(rangeOf(store));
      for (const [k, v] of entries) void records.put(v, [store, k]);
      void tx.objectStore('meta').put({ version }, store);
      await tx.done;
    },
    async getVersion(store) {
      return (await db.get('meta', store))?.version;
    },
    async setVersion(store, version) {
      await db.put('meta', { version }, store);
    },
    async migrate(store, transform, version) {
      const tx = db.transaction(['records', 'meta'], 'readwrite');
      const records = tx.objectStore('records');
      const changed: Entry[] = [];
      let cursor = await records.openCursor(rangeOf(store));
      while (cursor) {
        const key = (cursor.key as [string, string])[1];
        const [nk, nv] = transform([key, cursor.value]);
        if (nk !== key) void cursor.delete();
        changed.push([nk, nv]);
        cursor = await cursor.continue();
      }
      for (const [k, v] of changed) void records.put(v, [store, k]);
      void tx.objectStore('meta').put({ version }, store);
      await tx.done;
    },
    close() {
      db.close();
    },
  };
}

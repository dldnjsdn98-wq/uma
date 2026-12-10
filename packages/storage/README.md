# @uma/storage

IndexedDB 저장, store별 형식 버전·마이그레이션 체인, 백업 수집. 데스크톱(Electron 렌더러)과 웹이 같다.

- DB `uma-gongbang` 하나, object store는 `records`(키 `[store, key]`)와 `meta`(버전) 두 개로 **고정**. 기능이 store를 추가해도 DB 버전을 올리지 않는다.
- 읽을 때·쓸 때 zod로 검증한다. 형식이 깨진 값은 읽을 때 기본값(single)·건너뜀(keyed)으로 처리하고 경고를 남긴다.

## store 정의

```ts
import { z } from 'zod';
import { defineStore } from '@uma/storage';

// 값 하나(single)
export const ownershipStore = defineStore({
  name: 'collection', // 기능 id 또는 '<id>.<이름>'
  version: 2,
  schema: z.object({ ownedCards: z.array(z.string()), ownedSupports: z.array(supportSchema) }),
  defaults: () => ({ ownedCards: [], ownedSupports: [] }),
  migrations: {
    // 키 = 도착 버전. 저장된 값이 v1이면 2를 적용. 동기 순수 함수만.
    2: (v1) => ({
      ...(v1 as V1),
      ownedSupports: (v1 as V1).supportIds.map((id) => ({ id, limitBreak: null })),
    }),
  },
});

// id별 여러 값(keyed)
export const individualsStore = defineStore({
  kind: 'keyed',
  name: 'factors.individuals',
  version: 1,
  schema: individualSchema,
});
```

형식을 바꿀 때: `version`을 올리고 `migrations[새 버전]`을 넣고, 옛 형식 값으로 마이그레이션 테스트를 쓴다(예: `packages/features/_example/src/store.test.ts`). 빠진 단계가 있으면 `defineStore`가 바로 오류를 낸다. 저장된 버전이 앱보다 높으면 `StoreVersionError`.

기능 코드는 보통 `@uma/runtime`의 `persisted(def)`/`keyedStore(def)`로 쓴다. 직접 쓸 때:

```ts
const storage = createStorage(await createIdbBackend()); // 테스트: createMemoryBackend()
await storage.register([ownershipStore]); // 마이그레이션 실행
const s = storage.single(ownershipStore);
await s.set(value);
await s.get();
await s.update(fn);
await s.reset();
s.subscribe(cb);
const k = storage.keyed(individualsStore);
await k.put(id, v);
await k.get(id);
await k.list();
await k.delete(id);
await k.clear();
```

## 백업(BackupSlice)

계약 타입은 `@uma/schema`의 `BackupSlice`. media가 없는 기능은 기본 구현으로 충분하다:

```ts
backup: storeBackupSlice(getStorage, { id: 'collection', title: '보유 목록', stores: [ownershipStore] }),
```

사진(Blob)을 가진 기능은 직접 구현한다:

```ts
const backup: BackupSlice = {
  id: 'screens',
  title: '스크린샷 보관함',
  version: 1,
  async export() {
    const items = await keyedStore(itemsStore).list();
    return {
      version: 1,
      data: items.map(({ id, value }) => ({ id, ...value, blob: undefined })),
      media: items.map(({ id, value }) => ({ path: `${id}.webp`, blob: value.blob })),
    };
  },
  async import(payload) {
    /* payload.version 확인 → 검증 → 교체 */
  },
};
```

수집·복원(ZIP 묶기·풀기와 화면은 T02):

```ts
import { collectBackup, restoreBackup } from '@uma/storage';
import { backupSlices } from '@uma/runtime';

const { manifest, payloads } = await collectBackup(backupSlices(), { only: ['collection'] }); // 부분 내보내기
// → ZIP: manifest.json + data/<id>.json + media/<id>/<path>
const report = await restoreBackup(backupSlices(), { manifest, payloads }); // { restored, unknown }
```

`restoreBackup`은 형식·버전을 먼저 모두 확인하고, 문제가 있으면 아무것도 바꾸지 않는다(`BackupError`).

## ZIP 백업 (T02)

```ts
import { exportBackup, importBackup, unpackBackup, restoreBackup } from '@uma/storage';

const { blob, fileName, manifest } = await exportBackup(backupSlices(), { only: ['collection'] }); // 인자공방-백업-보유목록-2026-12-10.zip
await importBackup(backupSlices(), file); // 풀기 → 검증 → 교체
// 화면에서 확인을 받을 때: const backup = await unpackBackup(file); …확인… await restoreBackup(slices, backup, { only });
```

- 구성: `manifest.json` + `data/<sliceId>.json`(`{ version, data, media: [path] }`) + `media/<sliceId>/<path>`(사진은 압축하지 않고 그대로).
- 내보내기는 스트리밍으로 묶는다(사진을 하나씩 읽어 넘김). 가져오기 한도 `BACKUP_LIMITS`(파일 5만 개, 풀었을 때 2GB, JSON 하나 256MB)를 넘으면 거부한다.
- media 경로는 `isSafeMediaPath`(상대 경로, 영문·숫자·`._-`, `..` 금지)를 지켜야 한다. JSON의 `__proto__` 키는 거부한다.
- 현행(레거시) 백업 형식은 읽지 않는다(결정 16).

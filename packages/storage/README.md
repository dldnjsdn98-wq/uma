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

형식을 바꿀 때: `version`을 올리고 `migrations[새 버전]`을 넣고, 옛 형식 값으로 마이그레이션 테스트를 쓴다(예: `packages/features/_example/src/store.test.ts`). 빠진 단계가 있으면 `defineStore`가 바로 오류를 낸다. 저장된 버전이 앱보다 높으면 `StoreVersionError`. 버전 확인과 변환은 한 트랜잭션에서 하므로, 탭 여러 개가 동시에 시작해도 마이그레이션은 한 번만 돈다. 변환이 실패하면 아무것도 바뀌지 않는다.

등록한 뒤에 다른 탭이 더 새 버전으로 올릴 수도 있다. `pair`, `dump`·`dumpMany`(백업), `commitRestore(Many)`(복원)는 그 트랜잭션에서 저장된 버전을 다시 보고, 더 새것이면 읽지도 쓰지도 않고 `StoreVersionError`를 낸다. 가져오기에 실패해 되돌릴 때(`restoreSnapshot`)는 더 새것이 된 store만 그대로 두고 나머지를 되돌린다. `single`·`keyed`의 읽기와 쓰기는 등록할 때만 본다.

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
// single 둘을 한 값처럼 읽고 쓴다. update는 읽기부터 쓰기까지 한 트랜잭션이라 다른 탭이 쓴 것을 덮지 않는다(fn은 동기 함수)
// (업데이트 전 탭이 지우면 안 되는 칸을 새 store로 뗐을 때)
const p = storage.pair(budgetStore, budgetSyncStore);
await p.update((a, b) => [nextA, nextB]);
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
`{ storage }`를 주면 가져오기 전에 저장소 전체(사진 포함)를 떠 두고(`storage.snapshot()`), 어느 slice든 교체 중 실패하면(용량 초과 등) 그 상태로 되돌린다. 뜬 뒤에 다른 탭이 더 새 버전으로 올린 store는 예외로, 옛 형식으로 덮지 않고 그대로 두며 오류 글에 알린다. 설정 화면의 가져오기가 이렇게 쓴다.

원자성: 백엔드의 `replaceAll`·`replaceMany`·`updateMany`·`migrate`는 한 트랜잭션이다. 키가 잘못됐거나 쓰기·변환이 실패하면 트랜잭션을 되돌려 옛 데이터가 그대로 남는다. `storeBackupSlice`는 여러 store를 `commitRestoreMany`로 한 번에 바꾼다.
형식이 깨진 항목: 내보낼 때(`dump`) 빼고, 가져올 때 keyed store는 그 항목만 건너뛴다(`PreparedRestore.skipped`). single store의 값이 틀리거나 키가 잘못되면 그 영역을 거부한다.

## 사진(media)

사진은 기능 store에 Blob으로 넣지 않고 media 저장소에 넣는다. 원본·썸네일(WebP, 짧은 변 256px·긴 변 1024px 이하)·정보를 따로 두고 **소유자 참조**로 수명을 관리한다.

```ts
import { mediaOf } from '@uma/storage';
import { getStorage } from '@uma/runtime';

const media = mediaOf(getStorage()); // store 등록은 media가 스스로 한다(FeatureModule.storage에 넣지 않음)
const info = await media.put(file, { owner: `receipts:${workId}` }); // { id, type, size, width, height, createdAt, owners }
await media.thumb(info.id); // 목록에는 썸네일만
await media.get(info.id); // 원본
await media.retain(otherId, `receipts:${workId}`); // 다른 기능이 넘겨준 사진을 계속 쓸 때(같은 소유자는 한 번만 센다)
await media.release(info.id, `receipts:${workId}`); // 소유자가 모두 놓으면 원본·썸네일·정보를 지운다 → true
```

- 소유자 이름은 `'<기능 id>:<항목 id>'`. **항상 `owner`를 주고 넣는다**(소유자 없는 사진은 `gc()`가 지운다).
- 이미지가 아니면 `put`이 `MediaError`. 같은 저장소 안에서 참조 변경은 한 줄로 실행돼 동시에 불러도 참조를 잃지 않는다.
- 백업: 각 기능의 BackupSlice가 자기 사진을 `media`로 내보내고, 복원 때 `releaseOwners('<기능 id>:')` 후 `put(blob, { id, owner, createdAt })`으로 넣는다(같은 id가 있으면 소유자만 더한다). 예: `packages/features/screens/src/actions.ts`
- `gc()`: 소유자 없는 사진과 정보 없이 남은 Blob(쓰다가 끊긴 경우)을 지운다. 유지보수용.
- 테스트: `createMediaStore(storage, { codec })`로 이미지 해석기를 주입한다(`src/media.test.ts`).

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

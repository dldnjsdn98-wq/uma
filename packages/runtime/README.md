# @uma/runtime

기능 패키지가 쓰는 실행 도구. 셸과 기능이 모두 이것을 쓰고, 기능끼리는 서로 import하지 않는다.

## intent 버스

```ts
import { intents } from '@uma/runtime';

// 보내기(받는 기능이 없으면 IntentError)
await intents.send('goal.setActive', { goalId: 'cm40' });
const { applied } = await intents.send('collection.applyOwnership', { diff });

// 버튼을 보일지: 받는 기능이 있는지
intents.has('receipts.openWithImages');
```

받기는 `FeatureModule.intents`에 처리기를 넣으면 앱이 등록한다(직접 `register` 호출 불필요). 같은 intent를 두 기능이 받으면 시작 때 오류.

## 라우터(해시)

```ts
import { navigate, currentLocation, matchRoute } from '@uma/runtime';

navigate('/planner/abc', { query: { focus: 'p1' } }); // #/planner/abc?focus=p1
navigate('/example/store', { replace: true }); // 기록 남기지 않음
currentLocation.value.path; // '/planner/abc' (시그널)
```

화면은 `FeaturePageProps`로 `subpath`·`query`를 받는다. 새로고침·뒤로가기·딥링크가 그대로 된다.

## store 시그널

```ts
import { persisted, keyedStore } from '@uma/runtime';
import { ownershipStore } from './store.ts';

const ownership = persisted(ownershipStore); // single store → 시그널
ownership.value.value; // 현재 값(불러오기 전엔 defaults)
ownership.loaded.value; // 불러왔는지
await ownership.update((o) => ({ ...o, ownedCards: [...o.ownedCards, id] })); // 화면 즉시 반영 + 저장(실패 시 되돌림)

const individuals = keyedStore(individualsStore); // keyed store 핸들(시작 뒤 사용)
await individuals.put(id, value);
```

같은 정의에는 항상 같은 객체가 돌아온다. 같은 탭에서 저장하면(백업 복원 포함) 어느 화면이든 다시 읽는다. 브라우저의 다른 탭이 저장한 것은 바로 보이지 않는다.

`persistedPair(a, b, { join, split })`는 single store 둘을 합친 값 하나를 같은 모양으로 주고, 늘 한 트랜잭션으로 저장한다. 업데이트 전에 열어 둔 탭이 다시 저장하면 그 탭이 모르는 칸은 지워지므로, 있던 store에 칸을 더하는 대신 새 store로 뗄 때 쓴다(예: `packages/features/skill-budget/src/state.ts`). 모듈에 하나만 둔다.

`update(fn)`은 `fn(화면의 값)`으로 화면을 먼저 바꾸고 저장한다. 저장된 값이 화면과 다르면(아직 다 읽지 못했거나 다른 탭이 바꿈) 저장된 값에서 `fn`을 다시 불러 저장하고 화면도 맞춘다. 그래서 `fn`은 바깥 값을 바꾸지 말고 받은 값만 고쳐 돌려준다. `set(값)`은 받은 값으로 통째로 바꾸므로, 일부만 고칠 때는 `update`를 쓴다.

### 다른 기능에 상태 공개: selectors.ts

다른 기능은 **`@uma/feature-<id>/selectors`만** import할 수 있다(총괄 결정, `pnpm lint`가 강제). 기능 `package.json`의 `exports["./selectors"]`로 공개하고, 읽기 전용 computed·순수 함수만 내보낸다. store 쓰기는 금지(바꾸려면 intent).

```ts
// packages/features/collection/src/selectors.ts
import { computed } from '@preact/signals';
import { persisted } from '@uma/runtime';
import { ownershipStore } from './store.ts';
const ownership = persisted(ownershipStore);
export const ownedCardIds = computed(() => new Set(ownership.value.value.ownedCards));
```

```ts
// 다른 기능에서
import { ownedCardIds } from '@uma/feature-collection/selectors';
```

## 화면 데이터 읽기

```tsx
import { useLoad } from '@uma/runtime';

const { data, error, retry } = useLoad(loadDeckData); // 열릴 때 한 번 읽음
if (error) return <EmptyState … action={<Button onClick={retry}>다시 시도</Button>} />;
if (!data) return <Skeleton />;
```

`load`는 열릴 때와 `retry()` 때만 부른다. 값이 바뀔 때마다 다시 읽는 용도가 아니다. 캐시는 `load`(기능의 `data.ts`)가 맡는다.

## 그 밖에

```ts
import { lazyPage, usePlatform, getStorage, todayKst, features, backupSlices } from '@uma/runtime';

Page: lazyPage(() => import('./Page.tsx')); // 지연 로딩
const platform = usePlatform(); // 파일 저장·알림 (@uma/platform)
todayKst.value; // 'YYYY-MM-DD', KST 자정·화면 복귀 때 갱신 → 출시 판정 computed의 기준
backupSlices(); // 시작한 기능의 BackupSlice 목록(T02 백업 화면)
```

앱 시작 순서(`packages/app`가 함): `initRuntime({ storage, platform })` → `installRouter()` → `startTodayClock()` → `startFeatures(registry)`.

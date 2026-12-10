# @uma/app

기능 등록표(`src/registry.ts`)와 앱 부트스트랩. `apps/web`·`apps/desktop`(·T19 android)이 이것만 부른다.

```ts
import { bootstrap } from '@uma/app';
import { createWebPlatform } from '@uma/platform';

await bootstrap({ root: document.getElementById('app')!, platform: createWebPlatform() });
```

순서: IndexedDB 저장소 → `initRuntime` → 라우터 → KST 날짜 시계 → `startFeatures(registry)`(store 등록·마이그레이션 → intent → setup) → `<Shell />`.
store는 플랫폼과 관계없이 모든 기능 것을 등록한다(PC↔폰 백업 호환). intent·setup은 그 플랫폼에서 쓸 수 있는 기능만.

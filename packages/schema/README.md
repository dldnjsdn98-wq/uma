# @uma/schema

공유 계약 타입의 단일 출처. **바꾸려면 PR에 "계약 변경"을 적고 영향받는 작업을 나열한다.**

| 파일            | 내용                                                                                                        | 소유                       |
| --------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------- |
| `feature.ts`    | `FeatureModule`, `FeaturePageProps`, `defineFeature`                                                        | T00                        |
| `capability.ts` | `Capability` 목록                                                                                           | T00                        |
| `icons.ts`      | `IconName` 목록(`@uma/ui` `<Icon>`이 그림)                                                                  | T00                        |
| `storage.ts`    | `StoreDefinition`, `Migration`, `BackupSlice`, `BackupPayload` 타입                                         | T00(구현은 `@uma/storage`) |
| `intents.ts`    | 기능 간 요청 목록 `IntentMap`                                                                               | 총괄                       |
| `capture.ts`    | 화면 인식 계약 `Frame`·`FrameSource`·`ScreenKind`·`RecognitionEvent`·`ScreenProfile`(`@uma/schema/capture`) | T04                        |
| `data/`         | 데이터 파일 스키마                                                                                          | T01                        |

## FeatureModule

```ts
// packages/features/factors/src/index.ts
import { defineFeature } from '@uma/schema';
import { getStorage, lazyPage } from '@uma/runtime';
import { storeBackupSlice } from '@uma/storage';
import { individualsStore } from './store.ts';

export default defineFeature({
  id: 'factors', // store 이름·intent 접두어의 기준
  title: '인자 평가',
  icon: 'star',
  order: 100, // 메뉴 순서
  route: '/factors', // '/factors/abc' → Page의 subpath = 'abc'
  nav: { group: 'train' }, // 메뉴 그룹: prepare(준비)·plan(계획)·train(육성)·tools(도구), 없으면 맨 위(홈)
  // nav: { hidden: true, parent: 'factors' },  // 메뉴 없음(주소·명령 팔레트·다른 화면에서 진입), 부모 메뉴 강조
  // requires: ['screenCapture'],        // 능력 없는 플랫폼(웹판)에서 메뉴·라우트 숨김
  // preview: true,                      // 설정 '개발 중 기능 보기'를 켜야 보임
  Page: lazyPage(() => import('./Page.tsx')),
  // HeaderWidget: GoalChip,             // 상단 바 '현재 목표' 자리(goal 기능용)
  // commands: (q) => filterCommands(skillCommands, q), // 명령 팔레트 항목(검색·동작)
  storage: [individualsStore],
  backup: storeBackupSlice(getStorage, {
    id: 'factors',
    title: '인자 평가',
    stores: [individualsStore],
  }),
  intents: {
    'factors.addIndividual': async ({ images, factors }) => ({ id: await create(images, factors) }),
  },
  // setup: () => { ...; return () => cleanup(); },  // 앱 시작 때 한 번(저장소 준비 뒤)
});
```

규칙(앱 시작 때 `validateFeatures`가 검사):

- `id`·`route` 중복 금지, store 이름은 `<id>` 또는 `<id>.<이름>`, `backup.id === id`
- 받는 intent는 자기 접두어만: `factors.*` (id가 `skill-budget`이면 `skillBudget.*`도 허용)

## intent 추가

`intents.ts`의 `IntentMap`에 `{ payload; result }`를 추가한다(총괄 리뷰). 보내기·받기는 [`@uma/runtime`](../runtime/README.md#intent-버스) 참고.

```ts
export type IntentMap = {
  'goal.setActive': { payload: { goalId: string } | { race: unknown }; result: void };
  // ... (docs/06-모듈-API.md 4장과 같게 유지)
};
```

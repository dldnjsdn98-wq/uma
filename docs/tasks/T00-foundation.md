# T00 기반: 모노레포·앱 셸·디자인 시스템

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| 🟨 리뷰 | 없음 | APP-01~08, 02 문서 2·3장 | `feat/t00-foundation` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T00-foundation.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t00-foundation로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

모든 기능 작업이 올라설 뼈대를 만든다. 이 작업이 끝나면 빈 기능 패키지를 등록표에 추가하는 것만으로 메뉴·라우트·저장소가 붙어야 한다.

## 범위

- pnpm workspace 모노레포, TypeScript strict, ESLint·Prettier·dependency-cruiser(02-3.3 의존 규칙), Vitest·Playwright 설정, GitHub Actions CI(lint·test·build)
- `apps/desktop`(Electron + electron-vite, main/preload/renderer, contextIsolation), `apps/web`(Vite)
- `packages/core`, `packages/schema`(FeatureModule·Capability·intent 타입 골격), `packages/platform`(Platform 인터페이스 + web·electron 구현: 파일 저장/열기, 알림, 창 관리 골격 — 캡처는 T04)
- `packages/storage` 골격: idb 래퍼, 기능별 StoreDefinition 등록, 스키마 버전·마이그레이션 체인, BackupSlice 수집기 인터페이스
- `packages/ui` 디자인 시스템: 디자인 토큰(색·간격·타이포·다크 모드), Button, Dialog(포커스 트랩·ESC), Toast 큐(타이머 겹침 버그 없음), Tooltip/HelpIcon, Tabs, Table, Picker(검색·키보드), Pagination, EmptyState, ProgressBar
- `features/shell`: 레이아웃(사이드/상단 내비, 현재 목표 표시 자리), 해시 라우터(새로고침 유지), FeatureModule 등록표, intent 버스, `requires`에 따른 웹판 메뉴 숨김, 설정 화면(미출시 포함 등)
- 반응형 레이아웃: 폰 세로 화면(안드로이드 앱 오버레이·화면, T19)에서도 쓰이도록 ui 컴포넌트를 작은 화면 기준으로도 설계
- 샘플 기능 패키지 1개(`features/_example`)로 계약 사용법을 보여 준다

## 만들 위치

`apps/*`, `packages/{core,schema,platform,storage,ui}`, `packages/features/shell`, 루트 설정 파일

## 참고 자료

`docs/02-리빌드-기획.md` 2·3장, `docs/01-기능명세.md` 1장(APP), `docs/analysis/A-shell-collection.md`(현행 셸·저장 구조와 버그), `legacy/screenshots/`(현행 화면 — **재현 대상 아님**, 메뉴 구성 참고만)

## 계약

- 내놓음: FeatureModule, Capability, intent 버스, Platform, StoreDefinition·마이그레이션 API, BackupSlice 인터페이스, ui 컴포넌트
- 이 계약들은 이후 모든 작업이 쓴다. README(`packages/*/README.md`)에 사용 예를 쓴다

## 완료 기준

1. `pnpm dev:desktop`·`pnpm dev:web`로 빈 셸이 뜨고 샘플 기능 메뉴로 이동되며 새로고침 후에도 유지된다
2. 샘플 기능이 store를 등록하고 값을 저장·복원한다. 마이그레이션 v1→v2 테스트 통과
3. dependency-cruiser가 기능 간 import, domain의 DOM 사용을 잡아낸다(실패 예시 테스트)
4. Toast 연속 호출, Dialog 중첩·ESC 동작 단위 테스트
5. CI가 PR에서 lint·test·build를 돌린다
6. 디자인 토큰과 컴포넌트 목록을 `packages/ui/README.md`에 정리(스크린샷 포함)

## 범위 밖

- 실제 기능 화면, 데이터 로딩(T01), 백업 import/export 구현(T02), 화면 캡처(T04), 설치본 배포(T17)

## 마일스톤

1) 모노레포·CI → 2) 셸·라우터·등록표 → 3) storage → 4) ui 컴포넌트 → 5) 데스크톱 셸

## 주의

- UI는 새로 설계한다. 긴 안내문 대신 HelpIcon 툴팁·EmptyState를 기본 패턴으로 한다.
- 폰트는 T01의 라이선스 확인 전까지 시스템 한글 폰트(Pretendard 등 오픈 라이선스)로 둔다.

## 완료 기준 확인 (2026-12-10)

| # | 기준 | 결과 |
|---|---|---|
| 1 | `pnpm dev:desktop`·`pnpm dev:web`로 빈 셸이 뜨고 샘플 기능으로 이동, 새로고침 유지 | ✅ 두 명령 실행 확인. E2E: 웹(`e2e/web`, 데스크톱 폭·폰 폭)과 Electron(`e2e/desktop`)에서 메뉴 이동·새로고침·뒤로가기 |
| 2 | 샘플 기능 store 저장·복원, 마이그레이션 v1→v2 | ✅ `_example/src/store.test.ts`, `storage/src/storage.test.ts`(메모리·IndexedDB 둘 다), E2E 저장→새로고침 |
| 3 | dependency-cruiser가 기능 간 import, domain의 DOM 사용을 잡음(실패 예시) | ✅ `tools/lint-tests/boundaries.test.ts`: fixtures의 위반 파일을 dependency-cruiser·ESLint가 잡는지 확인 |
| 4 | Toast 연속 호출, Dialog 중첩·ESC 단위 테스트 | ✅ `ui/src/components/Toast.test.tsx`, `Dialog.test.tsx` (+ E2E 중첩 ESC) |
| 5 | CI가 PR에서 lint·test·build | ✅ `.github/workflows/ci.yml`: lint·format·typecheck·test·build + E2E(xvfb) |
| 6 | 토큰·컴포넌트 목록 `packages/ui/README.md`(스크린샷) | ✅ `packages/ui/docs/*.png`, `pnpm ui:screenshots`로 다시 찍음 |

## 열린 질문

1. **다른 기능 상태 읽기 경로**(총괄 확인 필요): 3.2의 "소유 패키지의 selector로만 읽는다"를 "다른 기능은 그 기능의 `src/selectors.ts`(`@uma/feature-<id>/selectors`)만 import할 수 있다"로 구현했다. dependency-cruiser가 그 밖의 기능 간 import를 막는다. 이 방식으로 확정할지.
2. **intent payload 초안**: `intents.ts`의 기존 7개는 payload를 객체로 감쌌고(`{ goalId }`, `{ diff }`, `{ images: Blob[] }` 등), 형식을 모르는 부분(`factors`, `hints`, `plan`)은 `unknown`으로 뒀다. 각 소유 작업(T02·T07·T11·T12·T13)이 계약 변경 PR로 확정하면 된다.
3. **T01과 이름 맞추기**: 루트 `pnpm build:data`는 `@uma/tool-build-data` 패키지의 `build` 스크립트를 부른다. `tools/build-data/package.json`, `packages/data/package.json`은 이름만 있는 빈 파일이고, `packages/schema/package.json`은 `./data`, `./data/*` exports와 zod 의존성을 미리 열어 뒀다. T01이 이 이름을 그대로 쓰면 충돌이 없다.

## 결정 기록

- **패키지 추가**: 02-3.1에 없는 `packages/runtime`(기능이 쓰는 실행 도구: intent 버스 인스턴스, 해시 라우터, store 시그널 `persisted`, `lazyPage`, `todayKst`, `startFeatures`)과 `packages/app`(등록표 + 부트스트랩)을 만들었다. 기능은 셸을 import할 수 없어서 버스·라우터를 셸 밖에 두어야 했고, 웹·데스크톱(·안드로이드)이 등록표를 같이 쓰도록 `app`으로 뺐다. 셸은 이 둘을 써서 레이아웃·메뉴·설정만 맡는다.
- **FeatureModule 필드 추가**(02-3.2 대비): `nav`(main/footer/hidden), `preview`(개발 중 기능), `HeaderWidget`(헤더 "현재 목표" 자리, goal용), `setup`(시작 훅). `Page`는 `lazyPage(() => import(...))`로 지연 로딩한다. 시작 시 `validateFeatures`가 id·route·store 이름(`<id>` 또는 `<id>.*`)·backup.id·intent 접두어를 검사한다.
- **store 등록 범위**: 플랫폼에서 숨겨진 기능의 store도 모두 등록한다(PC↔폰 백업 호환). intent·setup은 쓸 수 있는 기능만.
- **IndexedDB 구조 고정**: DB `uma-gongbang`, object store `records`(키 `[store, key]`)·`meta`(버전) 2개. 기능이 store를 추가해도 DB 버전을 올리지 않는다. 마이그레이션은 "도착 버전"을 키로 하는 동기 순수 함수 체인이고(트랜잭션 안에서 실행), 빠진 단계는 `defineStore`가 바로 거부한다. 저장 버전이 앱보다 높으면 `StoreVersionError`.
- **백업 수집기**: `collectBackup`/`restoreBackup`(형식·버전을 먼저 모두 확인, 실패 시 아무것도 바꾸지 않음)과 media 없는 기능용 `storeBackupSlice`를 만들었다. ZIP 묶기·풀기와 화면은 T02.
- **Platform**: `kind`는 `web`/`desktop`/`android`. `Capability`는 `screenCapture`·`overlayWindow`·`folderAccess`·`autoUpdate`·`notifications`·`nativeOcr`. 데스크톱은 지금 `notifications`만 켜져 있다(캡처는 T04가 구현하면서 켬). 웹 파일 열기는 매번 새 input을 만들어 같은 파일 재선택 버그를 없앴다.
- **설정(store `shell.settings`)**: 미출시 포함(APP-04, 저장됨), 테마(system/light/dark), 개발 중 기능 보기, 마지막 화면. `#/`로 들어오면 마지막 화면으로 간다. 출시 판정 기준일은 `todayKst` 시그널(KST 자정에 갱신).
- **Toast**: 동시 최대 3개, 기본 3초(오류 6초), 토스트별 타이머, 마우스 올리면 멈춤. **Dialog**: 스택 등록을 `useLayoutEffect`로 해서 열린 직후 누른 ESC도 맨 위 대화상자에 간다(E2E에서 찾은 경쟁 상태). 처음 포커스는 본문 → 아래 버튼 → 닫기 버튼(제목 옆 HelpIcon은 건너뜀).
- **domain DOM 금지 검사**: dependency-cruiser는 import만 보므로, `document`·`window`·`localStorage`·`fetch` 같은 전역은 ESLint `no-restricted-globals`로 잡고 `packages/domain/tsconfig.json`의 `lib`에서 DOM을 뺐다.
- **schema 파일 배치**: 문서의 `packages/schema/intents.ts` 경로에 맞춰 schema는 `src/` 없이 패키지 루트에 둔다.
- **샘플 기능**은 메뉴에 보이게 두고(완료 기준 1) 출시 전(T18)에 등록표에서 뺀다.
- **버전**: TypeScript 6.0(typescript-eslint가 <6.1 지원), Preact 10.29(11은 테스트 도구 호환을 확인하지 않음), Vite 8, Vitest 5, Electron 45, electron-vite 6, Playwright 1.63, zod 4, Node 22.
- **폰트**: 시스템 한글 폰트 스택(Pretendard 우선, 번들하지 않음). T01 라이선스 확인 뒤 결정.

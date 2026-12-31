# T00 기반: 모노레포·앱 셸·디자인 시스템

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ✅ 완료(후속 APP-05·토스트 자리 병합) | 없음 | APP-01~08, 02 문서 2·3장 | `feat/t00-foundation` |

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
| 6 | 토큰·컴포넌트 목록 `packages/ui/README.md`(스크린샷) | ✅ 05 문서 기준으로 다시 만듦. `#/ui-gallery` 라이트·다크·폰 캡처 `packages/ui/docs/*.png`(`pnpm ui:screenshots`) |
| + | 05 UI 전면 개편 반영(2026-12-10 총괄 요청) | ✅ 사용자 스타일 확정("이대로 진행, 바꾸기 쉽게"). 05 문서 10장 반영 |

## 열린 질문

1. ~~다른 기능 상태 읽기 경로~~ → 해결(총괄 결정, 아래 결정 기록).
2. ~~intent payload 초안~~ → 해결: `intents.ts`를 `docs/06-모듈-API.md` 4장 형식으로 맞췄다(`MediaId` = string 자리 표시, T10이 확정). 형식을 아직 정할 수 없는 부분(`race`, `factors`)만 `unknown`으로 남겼다.
3. ~~T01과 이름 맞추기~~ → 해결(T01 통합): 루트 `pnpm build:data`는 `tools/build-data`(`@uma/build-data`)의 `build` 스크립트를 부르고, 데이터는 `packages/data`(`@uma/data`)와 `@uma/schema/data`에 있다.

4. ~~UI 스타일 확정~~ → 해결: 사용자가 확정했다(2026-12-10). 바꾸기 쉬운 구조는 아래 결정 기록에 있다.
5. ~~글꼴 번들~~ → 해결: SUIT 원본 woff2 + LICENSE를 넣었다(T01 통합).
6. ~~Table 가상 스크롤~~ → 해결(T05): `@uma/ui` `Table`에 `virtual`(+ 순수 함수 `virtualWindow`)이 들어갔다. 스킬·덱·목표 등 긴 표가 쓴다.

## 결정 기록

### 후속: APP-05 첫 실행 둘러보기(2026-12-12, T18 점검 후속)

- **형태**: 단계형 대화상자 4단계(보유, 목표, 덱과 가계도, 육성). 05 문서 2장은 "3장짜리"라 했지만, 총괄 지시(보유, 목표, 덱/가계도, 육성 흐름 3~5단계)에 맞춰 4단계로 했다.
  - 단계마다 아이콘, 한 줄 제목, 한두 줄 본문(60자 이하, 테스트로 확인)을 둔다.
  - 마지막 단계는 기기에 따라 다르다. 실시간 화면 인식(`screenCapture`)이 되면 "육성을 도와요", 아니면 "결과를 정리해요".
- **새 ui 컴포넌트 `StepDialog`**(공개 API 추가)
  - `Dialog` 위에 단계 점, 건너뛰기·이전·다음(마지막은 시작하기)을 둔다.
  - Esc와 닫기는 건너뛰기로 친다. ←·→로 단계를 옮긴다.
  - 단계가 바뀌면 포커스를 "다음" 버튼에 두고, 단계 안내를 `aria-live`로 알린다.
  - 배경을 눌러도 닫히지 않는다(실수로 닫히는 것 방지). 폰에서는 아래 시트로 뜬다.
- **저장**: store `shell.onboarding` v1 `{ tourVersion, closedAt, skipped }`. 설정 store에 넣지 않고 따로 뒀다. 둘러보기를 크게 바꾸면 `TOUR_VERSION`을 올려 한 번 더 보여 줄 수 있다.
- **백업 제외**: `shell.backup`과 같은 이유다. 기기마다 화면 구성(데스크톱 사이드바, 폰 하단 탭)이 달라서 기기마다 한 번 보여 준다. 백업을 다른 기기에 복원해도 그 기기에서는 처음 한 번 뜬다.
- **다시 보기**: 설정 > 정보 > 둘러보기 [다시 보기], 그리고 명령 팔레트 "둘러보기 다시 보기"(도움말 묶음).
- **자동화 브라우저**: `navigator.webdriver`가 참이면(e2e, 캡처 도구) 저절로 띄우지 않는다. 다른 화면 e2e를 가리지 않게 하려는 것이다. 둘러보기 e2e(`e2e/web/tour.spec.ts`)는 이 값을 끄고 실제 사용자처럼 확인한다.
- **문구**: `packages/features/shell/src/tour-messages.ts`(messages.ts 관례).
- **캡처**: `packages/features/shell/docs/tour-{desktop,phone}-{light,dark}.png`.

### T01 통합(main ed2d347, 2026-12-10)

- **충돌 해결**
  - `packages/schema/package.json`: T00 것을 살렸다(`./data` exports·zod는 이미 있었다).
  - `packages/data`·`tools/build-data` package.json: T01의 exports·scripts·의존성을 살리고 T00의 `typecheck`·tsconfig를 더했다.
  - docs 04·06: 양쪽 내용을 모두 살렸다.
  - T01 패키지의 vitest(3.x)와 zod는 워크스페이스 버전(vitest 5, zod 4.6)으로 맞췄다. T01 테스트 전부가 vitest 5에서 통과한다.
- **루트 스크립트·CI**: `build:data`·`check:data`(`pnpm --filter ./tools/build-data`), `golden:check`(`tools/golden`)를 추가했다. CI `check` 잡에 데이터 검사와 golden 검사 단계를 추가했다. workspace는 이미 `packages/*`·`packages/features/*`·`tools/*`를 포함하고 있었다.
- **의존 규칙**: `no-legacy`에서 `tools/golden → legacy/`만 예외로 했다(기준값 생성 전용). `lint:deps` 범위를 `tools/`까지 넓혔다(lint-tests 위반 예시는 제외).
- **T01 코드 lint**: `tools/build-data`·`tools/golden`은 형식이 정해지지 않은 원본 JSON을 다루는 CLI라 `no-explicit-any`·`no-console`을 끈다. 그 밖에 2건을 고쳤다.
  - `packages/data/src/client.ts`: strict `noImplicitOverride`에 맞춰 `override` 추가
  - `tools/build-data/src/collect/http.ts`: 다시 던지는 오류에 `cause` 보존
  - 나머지 T01 TS 파일은 Prettier 서식만 바뀌었다.
- **생성 데이터 보호**: `packages/data/generated`·`fixtures/`·`tools/build-data/{sources,overrides}`·`packages/assets/{manifest.json,images,vision}`는 Prettier 대상에서 뺐다. 서식이 바뀌면 해시 검사가 깨진다.
- **정적 자산 배포**(T01 열린 질문 "자산 배포 방식" 답변): `tools/vite-static`(Vite 플러그인)을 만들었다.
  - 개발 서버: `data/`(= packages/data/generated), `assets/images`·`assets/vision`을 서빙한다.
  - 빌드: 출력에 복사한다(웹 dist 약 82MB).
  - 경로 상수는 `@uma/runtime`의 `DATA_BASE`·`ASSET_BASE`다. 이미지는 `assetUrl(kind, id, size, ASSET_BASE)`, 썸네일은 sm 96px(32·48용)·md 224px(72·112용)이다. 갤러리 이미지 카드를 실제 이미지로 바꿨다.
  - Electron 배포본의 JSON 로딩(`file://`에서 fetch)은 T17이 `app://` 프로토콜로 정한다.
- **글꼴**: SUIT Variable(SIL OFL 1.1, `@sun-typeface/suit@2.0.5` 원본)을 넣었다.
  - `packages/assets/fonts/`에 원본 `SUIT-Variable.woff2`(sha256 aa894a…, 변형 없음)와 `SUIT-LICENSE.txt`를 둔다.
  - `@uma/ui`의 `tokens/fonts.ts`가 `?url`로 등록하고, 빌드 결과에 두 파일이 같이 나간다.
  - 설정 > 정보에 라이선스 링크를 둔다. 데스크톱에서 이 링크를 여는 방법(로컬 파일)은 T17 정보 화면에서 다룬다.
  - 열린 질문 5는 해결됐다.

### 바꾸기 쉽게 만들기(05 문서 10장, 2026-12-10)

- **토큰 한 곳**: `packages/ui/src/tokens/`에 둔다.
  - `names.ts`: 의미 이름 목록
  - `themes/racecourse.ts`: 지금 스타일, 라이트·다크 두 벌 + 크기·글꼴 + 조밀 값
  - `themes/index.ts`: `THEMES`
  - `theme.ts`: 테마를 CSS 변수로 바꿔 `<style id="uma-theme">`에 넣는다
  - 정적 `tokens.css`는 지웠다. 앱 시작 때 `installTheme`가 먼저 넣고, 이후 설정 값에 따라 셸의 `ThemeProvider`가 바꾼다.
- **의미 이름만 노출**: CSS 변수를 `--uma-bg`·`surface`·`line`·`text-muted`·`primary`·`inverse`·`accent`·`factor-stat|aptitude|unique|skill` 등으로 바꿨다. `brass`·`paper`·`ink`·`rail` 같은 원시 이름은 테마 파일 안에서만 쓴다. `Badge`·`CourseRail`의 `tone="brass"`도 `"accent"`로 바꿨다(계약 변경). 원시 이름이 남지 않았는지는 테스트가 확인한다.
- **글꼴·아이콘 한 곳**: 글꼴은 `font-base` 토큰과 `tokens/fonts.ts`의 `FONTS`·`installFonts()`(T01 SUIT 등록 자리)에서 바꾼다. 아이콘은 `components/icon-set.ts`의 `ICON_SET`에서 바꾼다.
- **대표 요소 노출**: `CourseRail`에 `lineWidth`·`lineColor`·`tickHeight`·`minLabelSpacing`을, `PedigreeLines`에 `lineWidth`·`lineColor`를 추가했다. 기본값은 토큰 `rail-line(-width)`·`rail-post`·`pedigree-line(-width)`이다.
- **설정에서 테마 고르기**: store `shell.settings` v3에서 `theme`(색 모드)을 `colorMode`로 바꾸고 `uiTheme`를 추가했다(v2→v3 마이그레이션 + 테스트). 설정 화면에 테마 선택(지금은 1개)과 색 모드를 따로 둔다.
- **셸 모양을 ui로 옮김**: `features/shell/src/shell.css`를 `packages/ui/src/styles/app-shell.css`(`uma-shell-*`)로 옮겼다. 기능 패키지에는 배치 CSS만 남는다.
- **자동 검사** `tools/lint-styles/check.mjs`(`pnpm lint`에 포함)
  - 기능·앱에서 색 값(#hex·rgb·hsl) 금지
  - 기능 CSS는 배치만 허용(색·글꼴·모서리·테두리·그림자 속성, px 여백 금지)
  - 인라인 스타일 검사
  - ui-gallery는 배치 규칙만 예외
  - 실패 예시는 `tools/lint-tests/styles.test.ts`, 토큰 누락·모르는 변수 검사는 `packages/ui/src/tokens/tokens.test.ts`에 있다.
  - 데스크톱 창의 처음 바탕색도 hex 대신 테마 값(`getTheme().light.bg`)을 쓴다.
- **문구 모음**: `features/_example/src/messages.ts`로 관례를 보였다. 화면 코드는 `m.*`만 참조한다.

### 기능 간 상태 읽기(총괄 결정, 2026-12-10)

- 다른 기능의 데이터는 **소유 기능이 공개한 selectors만** 읽는다. 각 기능은 `package.json`의 `exports["./selectors"]`(`src/selectors.ts`)로 공개하고, 다른 기능은 `@uma/feature-<id>/selectors`로만 import한다.
- selectors 파일은 읽기 전용 시그널·함수만 내보낸다. store 쓰기는 금지다.
- 강제 방법:
  - dependency-cruiser는 features/A → features/B 중 `src/selectors.ts`만 허용한다.
  - ESLint(`packages/features/**`)는 import 경로를 검사한다. `@uma/feature-<id>`(패키지 본체)와 `/selectors` 외 하위 경로, 다른 기능으로 들어가는 상대 경로를 막는다.
  - ESLint(`*/src/selectors.ts`)는 `set`·`update`·`put`·`delete`·`clear`·`reset` 호출과 `.value =` 대입을 막는다.
  - 실패 예시 테스트는 `tools/lint-tests/boundaries.test.ts`에 있다.
- `docs/06-모듈-API.md` 5장에 공개 규칙을 적었다.
- 05 문서 6장에 맞춰 화면 문구에서 가운뎃점 나열과 화살표를 쉼표·줄바꿈으로 바꿨다(갤러리, 셸 안내 문구, 창 제목 `제목 - 인자 공방`).

### UI 전면 개편(05 문서 반영, 2026-12-10)

- **시각 언어**: 05 문서 5장의 색(Paper·Surface·Ink·Rail·Muted·Brass, 라이트·다크 hex 그대로)을 쓴다. 인자 색은 정보 전용이고, 상태색(청록·주황·자홍)은 인자 색과 겹치지 않게 따로 뒀다. 주요 버튼은 잉크 배경이고, 선택·현재·핵심 숫자만 황동이다. 그라데이션은 없다.
- **토큰 이름을 바꿨다**: `--uma-color-*` 대신 `--uma-paper`·`--uma-ink`·`--uma-rail`·`--uma-brass`처럼 소재 이름을 쓴다. 간격은 4/8/12/16/24/32/48, 모서리는 4/8/12, 글자는 12~40 일곱 단계, 굵기는 400/600/800이다. 밀도 두 단계는 `[data-density="compact"]`로 정했다.
- **아이콘**: 직접 그린 SVG를 버리고 `lucide-preact`(ISC)로 바꿨다. 선 굵기는 1.5px다. `IconName` 목록을 메뉴(05 3장)에 맞춰 다시 짰다(계약 변경).
- **FeatureModule 계약 변경**: `nav`를 `'main'|'footer'|'hidden'`에서 05 문서의 `{ group?, hidden?, parent? }`로 바꿨다. 그룹은 `prepare`·`plan`·`train`·`tools`이고, 그룹이 없으면 맨 위(홈)에 둔다. 명령 팔레트용 `commands?: CommandSource`를 추가했다(`Command`·`CommandSource` 타입은 schema에 있다).
- **셸 배치**: 접이식 사이드바(그룹 라벨, 접힘 상태 저장, 활성 항목은 황동 표시), 상단 바(목표 칩·검색·⚙만), 명령 팔레트(Ctrl/⌘+K), 폰 하단 탭 4개 + 더보기로 바꿨다. 화면 제목은 셸이 아니라 각 기능이 `PageHeader`로 그린다. 설정은 메뉴에서 빼고 상단 바 ⚙에서 연다.
- **설정 store v2**: `density`·`sidebarCollapsed`를 추가했다. v1→v2 마이그레이션은 실제 store 첫 사례다.
- **추가 컴포넌트**: Input·SearchInput·Select·Checkbox·Field, Chip·ChipGroup, Popover, Drawer(비모달 상세 패널), CommandPalette, ImageCard(+돌파 마름모), Stat, Skeleton, Collapsible, PageHeader, Panel, Kbd, Chart, ThemeProvider·useDensity. 대표 요소로 **CourseRail**(코스 레일)과 **PedigreeLines**(혈통서 괄호선)를 넣었다. Card(일반 카드)는 지웠다. 카드는 이미지에만 쓰고, 일반 면은 `Panel`로 바꿨다.
- **떠 있는 층 스택 통합**(`layers.ts`): Dialog·Drawer·Popover·CommandPalette가 같은 스택을 써서 ESC는 맨 위 층만 닫는다. 포커스 가두기는 모달(Dialog·팔레트)만 한다.
- **EmptyState**: 설명 문단(`description`)을 없앴다. 한 줄 + 동작 버튼만 둔다(05 6장).
- **갤러리**: 별도 `gallery.html` 대신 앱 안 화면 `features/ui-gallery`(`#/ui-gallery`, 메뉴 없음)로 옮겼다. `?theme=`로 저장하지 않고 미리 볼 수 있다. 출시 전(T18)에 등록표에서 뺀다.
- **작업 중 고친 버그**: 그래프·코스 레일이 좁은 드로어에서 글자까지 같이 줄어드는 문제는 실제 너비를 재서 그리게 고쳤다. 선택기가 처음 그려질 때 페이지 전체를 스크롤하던 문제(`scrollIntoView`)는 목록 안에서만 스크롤하게 고쳤다. 드로어가 열릴 때 포커스가 첫 요소가 아닌 패널로 가던 문제도 고쳤다.
- **API 대장**: `docs/06-모듈-API.md`의 core·schema·platform·storage·ui 줄을 실제 이름으로 고치고 상태를 "구현"으로 바꿨다. 대장에 없던 `@uma/runtime` 절을 추가했다. 대장에서 계획했던 이름(`registerStores`·`repo`·`logger`·`kstNow`)은 실제 API(`startFeatures`가 store 등록, `persisted`·`keyedStore`, `createLogger`, `kstDate`)로 바꿔 적었다.
- 05 문서 7장 중 `Table` 가상 스크롤은 미뤘다(열린 질문 6, 이후 T05가 `virtual`로 추가).
- **/code-review 반영**: (1) 백업 복원을 검증 먼저, 교체 나중 순서로 바꿨다. `Storage.prepareRestore`·`commitRestore`를 추가했고, `BackupSlice`에 선택 `validate`를 추가했다(계약 추가). 그래서 store나 slice 하나가 틀리면 아무것도 바뀌지 않는다. (2) `startFeatures`에서 intent 등록이 실패하면 시작을 멈추지 않고 `failed`로 알린다. (3) `persisted.set`이 실패해도 그사이 다른 저장으로 바뀐 값은 되돌리지 않는다.

### 첫 판(T00 기본)

- **패키지 추가**: 02-3.1에 없는 `packages/runtime`(기능이 쓰는 실행 도구: intent 버스 인스턴스, 해시 라우터, store 시그널 `persisted`, `lazyPage`, `todayKst`, `startFeatures`)과 `packages/app`(등록표 + 부트스트랩)을 만들었다. 기능은 셸을 import할 수 없어서 버스·라우터를 셸 밖에 두어야 했고, 웹·데스크톱(·안드로이드)이 등록표를 같이 쓰도록 `app`으로 뺐다. 셸은 이 둘을 써서 레이아웃·메뉴·설정만 맡는다.
- **FeatureModule 필드 추가**(02-3.2 대비): `nav`(→ UI 개편에서 `{ group, hidden, parent }`로 바뀜), `preview`(개발 중 기능), `HeaderWidget`(상단 바 "현재 목표" 자리, goal용), `setup`(시작 훅). `Page`는 `lazyPage(() => import(...))`로 지연 로딩한다. 시작 시 `validateFeatures`가 id·route·store 이름(`<id>` 또는 `<id>.*`)·backup.id·intent 접두어를 검사한다.
- **store 등록 범위**: 플랫폼에서 숨겨진 기능의 store도 모두 등록한다(PC↔폰 백업 호환). intent·setup은 쓸 수 있는 기능만.
- **IndexedDB 구조 고정**: DB `uma-gongbang`, object store `records`(키 `[store, key]`)·`meta`(버전) 2개. 기능이 store를 추가해도 DB 버전을 올리지 않는다. 마이그레이션은 "도착 버전"을 키로 하는 동기 순수 함수 체인이고(트랜잭션 안에서 실행), 빠진 단계는 `defineStore`가 바로 거부한다. 저장 버전이 앱보다 높으면 `StoreVersionError`.
- **백업 수집기**: `collectBackup`/`restoreBackup`(형식·버전을 먼저 모두 확인, 실패 시 아무것도 바꾸지 않음)과 media 없는 기능용 `storeBackupSlice`를 만들었다. ZIP 묶기·풀기와 화면은 T02.
- **Platform**: `kind`는 `web`/`desktop`/`android`. `Capability`는 `screenCapture`·`overlayWindow`·`folderAccess`·`autoUpdate`·`notifications`·`nativeOcr`. 데스크톱은 지금 `notifications`만 켜져 있다(캡처는 T04가 구현하면서 켬). 웹 파일 열기는 매번 새 input을 만들어 같은 파일 재선택 버그를 없앴다.
- **설정(store `shell.settings`)**: 미출시 포함(APP-04, 저장됨), 테마(system/light/dark), 개발 중 기능 보기, 마지막 화면. `#/`로 들어오면 마지막 화면으로 간다. 출시 판정 기준일은 `todayKst` 시그널(KST 자정에 갱신).
- **Toast**: 동시 최대 3개, 기본 3초(오류 6초), 토스트별 타이머, 마우스 올리면 멈춤. **Dialog**: 스택 등록을 `useLayoutEffect`로 해서 열린 직후 누른 ESC도 맨 위 대화상자에 간다(E2E에서 찾은 경쟁 상태). 처음 포커스는 본문 → 아래 버튼 → 닫기 버튼(제목 옆 HelpIcon은 건너뜀).
- **domain DOM 금지 검사**: dependency-cruiser는 import만 보므로, `document`·`window`·`localStorage`·`fetch` 같은 전역은 ESLint `no-restricted-globals`로 잡고 `packages/domain/tsconfig.json`의 `lib`에서 DOM을 뺐다.
- **schema 파일 배치**: 문서의 `packages/schema/intents.ts` 경로에 맞춰 schema는 `src/` 없이 패키지 루트에 둔다.
- **샘플 기능**은 메뉴에 보이게 두고(완료 기준 1) 출시 전(T18)에 등록표에서 뺀다.
- **토스트 자리(T18 재점검)**: 토스트(z-toast)가 열린 드로어·대화상자 하단 버튼 줄을 가리던 문제. `Drawer`·`Dialog`가 층을 올릴 때 `avoid`로 표시하고, `Toaster`가 층이 바뀌거나 토스트·창 크기가 바뀔 때 기본 자리(오른쪽 아래)에서 재 본 뒤 겹치면 패널 왼쪽 → 패널 위 → 화면 위쪽 순으로 처음 비는 자리로 옮긴다(순수 함수 `placeToaster`, 패널 크기는 열림 애니메이션 변환을 뺀 값). 팝오버·명령 팔레트는 잠깐 뜨므로 피하지 않는다. 공개 API는 바뀌지 않았다.
- **전체 코드 리뷰 반영(2026-12-15)**
  - 마이그레이션(리뷰 3): `StorageBackend.migrate`에 `expected`(읽은 버전)를 받아 같은 트랜잭션에서 저장된 버전을 다시 읽는다. 이미 목표 버전이면 `current`, 읽은 뒤 바뀌었으면 `changed`를 돌려주고 아무것도 쓰지 않는다. `storage.upgrade`는 다시 읽고 판단하며, 더 새 버전이면 `StoreVersionError`로 거부한다. 탭 두 개가 동시에 떠도 한 번만 돈다(IndexedDB 두 연결 테스트). 변환 도중 실패하면 되돌리는 처리(`abort`)는 T02 #158의 것을 그대로 쓰고, 그 위에 버전 재확인을 얹었다. 빈 store의 첫 버전 기록도 같은 경로로 한다.
  - `todayKst`(리뷰 4): `visibilitychange`(보일 때)·`focus`·`pageshow`에서 날짜를 다시 읽고 자정 타이머를 새로 건다. 안드로이드 WebView 복귀도 `visibilitychange`로 온다.
  - ESC(리뷰 24): 층 스택의 ESC 처리를 캡처에서 버블 단계로 옮기고 `defaultPrevented`면 넘긴다. 층 안 컴포넌트(Picker·SearchInput·Tooltip)가 ESC를 먼저 처리하고 `preventDefault`로 알린다. 대화상자 안 선택기에서 ESC는 검색어만 지운다. Tab 가두기는 캡처 단계에 남겨, 안쪽에서 전파를 막아도 포커스가 새지 않게 했다. 스킬 표의 체크박스 칸(`Mark`, T05)이 모든 키의 전파를 막고 있어서 Enter·Space만 막게 고쳤다(ESC로 상세 패널이 닫히게).
  - 웹 시작 실패(리뷰 26): `@uma/app`의 `showStartupError(root, error)`(공개 API 추가)가 흰 화면 대신 안내·[다시 시도]·[자세히]를 보여 준다. bootstrap이 IndexedDB를 여는 단계의 오류를 `StorageOpenError`로 감싸서, 그 경우만 "브라우저 저장소를 열 수 없어요"(공간 부족은 "저장 공간이 부족해요")로 알린다. 사생활 보호 모드 안내는 [자세히] 안에 둔다. 웹 진입점이 쓰고, 데스크톱 진입점은 총괄 분담대로 T17이 같은 함수를 붙인다.
  - 첫 화면 깜빡임: `@uma/feature-shell`의 `whenSettingsLoaded()`(공개 API 추가)를 bootstrap이 기다린 뒤 그린다(최대 1.5초, 셸 store가 등록되지 않았으면 바로 넘어감).
  - Segmented: 방향키가 비활성 항목을 건너뛴다.
  - CI: 확장 빌드는 T16 #148 방식(`pnpm build:extension` = 패키지 zip) 하나만 남겼다. 루트 `tsconfig.json`으로 e2e·Playwright·Vitest 설정을 타입체크한다(`pnpm typecheck`에 포함).
  - domain 순수성 lint: 금지 목록에 더해 허용 목록 방식으로 바꿨다. domain 코드(테스트 제외)는 ES 내장 전역만 정의되어 `self.fetch`·`process`·`setTimeout` 등이 `no-undef`로 잡힌다. `globalThis.*`, `Date.now()`, 인자 없는 `new Date()`, `Math.random()`도 막는다. 실패 예시 테스트를 전역마다, 그리고 selectors 쓰기 메서드마다 늘렸다.
  - 기능별 데이터 클라이언트 중복(리뷰 사소): 공유 캐시는 `@uma/runtime`에 공개 API(`dataClient()`)를 추가하고 11개 기능을 바꿔야 해서, 구현 전에 총괄에 제안했다(규칙: 공개 API 변경은 먼저 묻기).
- **UI/UX 점검(2026-12-16) #05 공용 부분**
  - `Table` 열에 `phone`(`'hide'` 또는 `{ under, label? }`로 둘째 줄 접기)·`narrow: 'hide'`를 추가했다(공개 API 추가). 열 우선순위 숫자 대신 열마다 "어떻게 줄일지"를 적게 했다. 기능마다 핵심 열이 달라 숫자 순위보다 뜻이 분명하다. 그래도 넘치면 가로 스크롤이고, 가장자리 그림자(토큰 `scroll-shadow`)로 넘침을 알린다.
  - 641~1023px(세로 태블릿·좁은 창)에서는 사이드바를 기본으로 접는다. 여기서 편 것은 저장하지 않아 넓은 창에서 고른 값(`sidebarCollapsed`)을 덮지 않는다. 명령 팔레트의 사이드바 접기도 같은 규칙을 따른다.
- **UI/UX 점검 #04 폰 상단 목표**: 폰에서도 목표 칩 글자를 보인다. 이름만 말줄임되고 각질은 따로 두어 잘리지 않는다(목표 칩 `GoalChip`(T06)의 글자를 이름·각질 두 span으로 나눔). 미설정이면 `목표 정하기`가 보인다. 검색 글자만 숨긴다.
- **UI/UX 점검 #03 홈**: 새 기능 패키지 `@uma/feature-home`(`/home`, 메뉴 맨 위, order 0)을 만들었다.
  - 처음 켜면 메뉴 첫 기능인 홈으로 온다. `/`는 그대로 마지막 화면을 이어 연다(APP-02). 로고는 홈으로 간다.
  - 구성(05 3장·8장): 현재 목표 한 줄(이름·대회·각질, 없으면 [목표 정하기]), 다음 할 일 최대 3개, 다가오는 일정 5개(미래시, 예상 배지), 최근 개체 3개(인자 평가에 있을 때만).
  - 다음 할 일은 순수 함수 `nextTodos`: 보유 → 본육성 덱 → "인자작 N명 남음"(가계도에서 인자 평가 개체를 잇지 않은 부모 칸 수) → 인자 평가. 가계도 selector는 불러오는 중과 비어 있음을 가를 수 없어 "가계도 짜기"는 넣지 않았다(깜빡임 방지). 목표가 없을 때는 바로 위 현재 목표 줄과 상단 바에 이미 [목표 정하기]가 있어 할 일에 겹쳐 넣지 않는다. 불러오는 중인 값은 할 일로 세지 않는다.
  - 다른 기능은 selector로만 읽는다(collection·deck·factors·future·goal·planner).
  - 목록 행은 새 ui 컴포넌트 `LinkList`·`LinkRow`(공개 API 추가)다. 기능 CSS는 배치만 둘 수 있어서 레일선 행을 ui에 넣었다.
- **UI/UX 점검 공용 다듬기(2026-12-16)**
  - #13: `body`의 `font-feature-settings: 'tnum' 0`을 지웠다(하위 `tabular-nums`를 덮어 숫자 정렬이 깨졌다).
  - #12 대비
    - `line-strong`(입력·체크박스·스위치 경계)을 바탕·면 모두 3:1 이상으로 진하게 했다(라이트 `#858f89`, 다크 `#63726b`).
    - 도움말 아이콘은 `text-subtle` 대신 `text-muted`를 쓴다.
    - 작은 강조 글자(상단 바 현재 화면)는 `accent-strong`을 쓴다.
    - 처리 중 버튼은 투명도 0.8, 코스 레일 코너 띠에는 `line-strong` 테두리를 둔다.
  - #11 터치(`pointer: coarse`)
    - 칩·세그먼트·체크박스·스위치 줄은 44px로 키웠다.
    - 도움말·스위치 손잡이·목표 칩·체크박스 상자는 모양은 그대로 두고, 보이지 않는 눌림 영역만 44×44로 넓혔다.
  - #20: 도움말 아이콘을 `info`(ⓘ)로 바꿨다. 제목 안에서도 16px로 고정하고 글자와 띄운다.
  - #18: `.uma-page-header__actions`가 줄바꿈된다. 문장형 경고용 `Notice`(공개 API 추가)를 만들었고, 배지에서 옮기는 일은 T13 몫이다.
  - #02: `ImageCard`는 이미지를 못 불러오면 이름 첫 글자를 보인다.
  - #06·#16 `CourseRail`
    - 깃발 글자가 겹치면 강조 표지 글자를 먼저 두고 나머지는 깃발만 남긴다(가리키면 이름).
    - 좁은 칸은 짧은 글자(숫자)로 보인다.
    - 오르막·내리막은 `slopes`로 띠 위에 얇게 겹쳐 그린다. 코너와 같은 거리에 있어도 된다.
  - #23: 제목(`h1`~`h4`)에 `word-break: keep-all`을 적용했다. 탭 줄이 넘치면 표와 같은 가장자리 그림자로 알린다.
  - #24: 육성 도우미(T15)에 `requires: ['overlayWindow']`를 넣어 웹판 메뉴에서 숨겼다. 웹판도 `screenCapture`가 있어서 오버레이로 가른다.
  - #29: 설정 행의 선택 상자를 내용 폭으로 했고, 라벨을 `미출시 항목 포함`으로 바꿨다. 버전 주입은 T17 몫이다.
  - #30
    - 명령 팔레트는 폰에서 위에서 연다. 터치에서는 단축키 안내를 숨긴다.
    - 셸 동작 그룹 이름을 `설정` → `화면`으로 바꿔 `이동 › 설정`과 겹치지 않게 했다.
    - 이미지 격자용 `uma-image-grid`를 추가했다(기능 격자 교체는 T02·T08 몫).
  - #19: 설정 백업 [가져오기] 아이콘을 `import`로 했다. 중복 아이콘을 나누려면 schema `IconName` 추가(계약)가 필요해 총괄에 확인을 요청했다.
  - 재현 안 됨: #09(링크는 이미 토큰 색), #25(#123에서 고침).
- **UI/UX 점검 후속(2026-12-16)**
  - #19: `IconName`에 `compare`(Columns2)·`factor`(Dna)·`screen`(MonitorSmartphone)·`gauge`(Gauge)·`wallet`(Wallet)을 추가했다(총괄 승인, 계약 추가). `pointer`는 T15 #178을 본 뒤로 미뤘다. 기능별 교체는 각 세션 몫이다.
  - T03 요청(#17): 표가 아닌 목록용 레일선 행 클래스 `uma-rows`·`uma-row`·`uma-row--action`·`uma-row__main`·`__desc`·`__meta`·`__go`를 만들고, `LinkRow`도 이 클래스로 바꿨다.
  - #02(T01 확인): 빈 네모는 lazy 로딩 전 모습이었다. `ImageCard`는 불러오는 동안에도 첫 글자를 밑에 깔고, 불러오면 지운다.
  - T08 전달: 이미지 위 중립 배지는 바탕을 채운다(`.uma-image-card__frame .uma-badge`, 색 배지는 그대로).
  - #11(T11 전달): 작은 아이콘 버튼(`IconButton size="sm"`)도 터치에서 눌림 영역을 44×44로 넓혔다. 그 기준으로 `.uma-btn`에 `position: relative`를 줬다.
  - #23(T14 전달): `Tabs`가 넘치면 고른 탭이 보이게 탭 줄 안에서만 가로 스크롤한다(`scrollIntoRow`, 페이지는 움직이지 않음). 가장자리 그림자는 #181에 들어갔다.
  - `tour.spec` "Esc로 건너뛰고, 명령 팔레트로 다시 연다": 팔레트가 뜨고 입력칸에 포커스가 간 것, 항목이 선택된 것을 기다린 뒤 Enter를 누르게 고쳤다(부하 때 다른 입력칸을 잡던 문제).
- **리팩토링(2026-12-22, `docs/refactor/2026-12-22-리팩토링.md`)**: 동작과 화면은 그대로다.
  - 공용 훅 `useLoad`(`@uma/runtime`)를 만들었다(계약 추가, 별도 PR).
  - `components.css`를 `styles/components/*.css`로 나눴다. `@import` 순서가 우선순위라 원래 순서를 지켰고, 빌드된 CSS가 전과 같다. 떠 있는 층(`overlay.css`)과 터치 영역(`touch.css`)은 여러 컴포넌트가 규칙을 함께 써서 묶어 뒀다.
  - Shell은 사이드바 상태·메뉴·상단 바·화면 고르기로, 설정 화면은 '화면'·'정보' 구역으로 나누고 네 곳에 있던 설정 줄(`Row`)을 하나로 합쳤다. Table·CourseRail·CommandPalette는 계산과 부분 화면을 떼고, UI 갤러리는 구역별 파일로 나눴다.
  - `Picker`는 그대로 뒀다: 목록 하나와 키보드 조작이 전부라 나누면 상태만 넘겨 다니게 된다.
- **화면 점검 구현(2026-12-22)**
  - K1 `NumberField`: 치는 동안에는 자르지 않고, 범위에 맞는 값만 바로 알린다. 떠날 때만 알리는 방식은 결과가 늦게 바뀌고 드로어를 닫을 때 값을 잃을 수 있어 쓰지 않았다.
  - K7: 스킬 화면 테두리 설정은 `shell.settings` v6의 `skillOutlines`(기본 켜짐). 다른 기능은 `appSettings`로 읽는다.
  - A5: 폰 하단 탭은 홈, 목표, 덱, 가계도 순서로 4개이고(사용자 결정 2026-12-27: 보유 대신 덱), `requires`가 있는 기능(그 기기에서만 되는 육성 도우미)은 꼭 넣는다. 순서는 셸(`nav.ts`의 `TAB_ORDER`)에 두어 사이드바는 바뀌지 않는다. `FeatureNav`에 칸을 더하지 않아 계약은 그대로다.
  - C2: '개발 중 기능'을 '문제 확인 > 인식 진단'으로 바꿨다. 저장값 `showPreview`는 그대로다.
  - A1: 목표가 끝났는지 모르는 동안에는 덱·인자작을 권하지 않고, 할 일이 비어도 "모두 마쳤어요" 대신 불러오는 중으로 보인다.
  - D20: `Table`의 행은 안쪽 버튼·링크·입력칸에서 난 키와 누름을 받지 않는다. 행 안에 버튼을 둘 때 `stopPropagation`이 필요 없다.
  - D32: 문서에서 키를 듣는 층은 맨 위 층일 때만 듣는다(`layers.ts`의 `isTopLayer`).
  - D37: 이미지 격자는 폰에서 세 칸이다. 카드가 96px보다 작아질 폭이면 두 칸으로 둔다.
  - D39: 공용 컴포넌트의 id는 Preact `useId`가 아니라 `useUniqueId`로 만든다(형제끼리 id가 겹침).
  - D65: 말풍선은 Popover API로 맨 위 층에 띄우고 자리는 JS로 계산한다(`Bubble`, `placeBubble`). `position: absolute`는 화면 끝과 스크롤 칸에서 잘리고, `fixed`만으로는 `transform`이 있는 조상 안에서 잘린다. API가 없는 옛 WebView에서는 `fixed`로 뜬다.
  - D75: 도움말의 바깥 누르기는 마우스는 누를 때, 터치는 손을 뗄 때 본다. 터치를 누를 때 보면 스크롤하려고 손을 대자마자 닫힌다.
  - D81: 초점이 떠난 것과 창만 바꾼 것은 blur 순간의 `activeElement`로 가른다. `relatedTarget`과 `document.hasFocus()`는 문서 끝에서 Tab으로 주소창에 나갈 때와 창을 바꿀 때가 같다.
  - D118: `CourseRail`은 끝 눈금 글자를 먼저 두고, 겹치는 이웃 글자를 뺀다. 글자를 뺀 눈금은 작은 기둥으로 남는다.
  - D120: 200m로 나누어떨어지지 않는 코스(1700m, 2500m 등)도 결승 눈금과 글자를 넣는다. 거리 그림만 `endTick`을 켜고, 턴·날짜 그림은 그대로다.
  - D125: CI의 화면 인식 시험은 `fonts-wqy-zenhei`를 깔고 별도 잡 둘로 돌린다. 글꼴이 없으면 CI에서는 실패하고, 내 컴퓨터에서는 건너뛴다. 나눔고딕은 합성 육성 녹화의 힌트 읽기가 기준에 못 미쳐 쓰지 않았다.
  - D135: 터치 기기에서 `Picker`는 결과가 네 줄 보이게 칸을 위로 올리고 목록 높이를 남은 자리에 맞춘다(`revealList`). 결과를 위로 펴는 방법은 칸이 화면 위쪽이면 소용이 없어 쓰지 않았다. 낮은 화면(480px 이하)에서는 옆 창이 상단 바 자리까지 쓴다.
  - D160: 배경을 누르는 mousedown의 기본 동작(누른 자리로 포커스 옮기기)만 막는다(`keepFocus`). 막지 않으면 층이 닫히며 돌려준 포커스가 바로 `body`로 간다. 어두운 배경을 새로 만드는 층은 이것을 붙인다.
  - D161: `Table`은 넘치는데 안에 포커스 받을 것이 없을 때만 감싼 요소에 `tabindex`·`role="group"`·표 이름을 붙인다. 최근 크로미움은 `tabindex` 없이도 스크롤되지만 이름이 없다.
  - D171: `Input type="number"`와 `NumberField`는 1~9를 넣었을 때만 앞의 0을 뗀다. 지웠을 때(100 → 00)와 0을 넣었을 때(5 → 05 → 0.5)는 고치는 중간일 수 있어 그대로 둔다.
  - D172: `Picker`는 초점이 있는 칸을 다시 눌러도 연다. `click`이 아니라 `mousedown`에서 연다: `<label>` 안에 있으면 항목을 골라도 칸에 `click`이 다시 온다.
  - D285: `persisted.update`는 저장된 값이 화면의 값과 다를 때만(다 읽기 전, 다른 탭이 바꿈) 저장된 값에서 다시 계산한다. 늘 저장된 값으로 계산하면 `fn`이 매번 두 번 불려, 새 id를 만드는 `fn`에서 화면과 저장된 값이 어긋난다. `set`은 받은 값을 통째로 쓰는 것이라 그대로다. 탭 사이의 실시간 동기화는 만들지 않았다.
  - D76(고치지 않음): 한글 조합 중에 `Picker` 항목을 고르는 것을 크로미움에서 재현하니 조합이 버려지고 남은 글자가 오지 않아 목록은 닫힌 채였다. 뒤늦게 오는 글자를 막으면 새로 친 글자와 구별되지 않아 입력을 잃을 수 있다.
  - D47: 저장소 값에 입력칸을 맞추는 일은 effect가 아니라 그리는 중에 한다(늦게 도는 effect가 방금 넣은 값을 덮어씀).
  - D63: `Chip`의 `aria-label`은 누르는 칩에만 붙는다. 표시용 칩은 역할이 없는 글자라 이름을 붙여도 읽히지 않는다.
  - D63: 일정 보정의 차이는 부호 대신 "기본 예상보다 10일 빠름"으로 쓴다. `HelpIcon` 없이 글자만으로 읽힌다.
  - Drawer·Dialog는 첫 포커스 가능 요소가 접힌 아래에 있으면 본문(`tabIndex=-1`)에 포커스를 준다. `preventScroll`로 단추에 두면 포커스가 보이지 않는 곳에 있고 Enter가 그 단추를 누른다. 본문에 두면 방향키·PageDown으로 바로 읽어 내려갈 수 있다. `initialFocus`를 준 대화상자는 그대로 그 요소로 간다.
  - 터치 크기: 누르는 줄은 `pointer: coarse`에서 44px 이상으로 하고 규칙은 각 컴포넌트 파일에 둔다(`touch.css`는 먼저 불러와 우선순위에서 진다). 높이 480px 이하 화면의 선택기만 36px로 둔다. 44px면 키보드가 뜬 태블릿 가로에서 결과 네 줄(D135)이 보이지 않는다.
  - 표 머리글: 가로로 넘치지 않고 `maxHeight`도 없는 표는 스크롤 상자를 만들지 않아 머리글이 상단 바 아래에 붙는다. 가로로 넘치는 표는 스크롤 상자가 필요해 붙지 않는다. JS로 따라 움직이면 스크롤할 때 떨린다. 첫 열 고정은 넘치는 표를 찾지 못해 넣지 않았다.
- **화면 다듬기 0단계(T30, 2026-12-30)**: 부품만 더했고 지금 화면은 바뀌지 않는다.
  - 준비 단계 레일은 `CourseRail`을 넓히지 않고 `StepRail`로 새로 두었다. `CourseRail`은 거리·턴처럼 길이가 있는 축이고, 준비 단계는 길이가 없는 차례라 눈금과 비율이 맞지 않는다.
  - 행은 `LinkRow`를 넓혔다. 창을 여는 행은 주소가 없어 `ActionRow`로 나눴다(링크와 버튼은 스크린리더와 키보드에서 다르다). 그 자리에서 펼치는 행은 `Collapsible look="row"`이고, 셋은 같은 CSS(`rows.css`)를 쓴다.
  - `SlotTray`의 `row`(42×56)에서는 `대여` 배지가 그림의 절반을 가려 보이지 않게 하고 이름으로만 읽는다.
- **화면 다듬기 1단계: 홈(T30, 2026-12-30)**: 상태별 제목과 버튼은 홈 README의 표를 따른다.
  - 차례: 하던 육성 → 끝난 목표 → 목표 없음 → 본육성 덱 → 인자작 덱 → 인자 → 모두 마침. 앞 단계가 비어 있으면 뒤 단계를 마쳤어도 앞 단계를 먼저 말한다.
  - '마침'의 기준: 목표는 끝나지 않은 목표가 있을 때, 본육성 덱은 카드가 한 장이라도 있을 때, 인자작 덱은 지금 목표에서 [이 덱 쓰기]로 골랐을 때(화면에 보인 추천은 고른 것이 아니다), 인자는 가계도의 부모를 모두 이었을 때(가계도가 없으면 넣은 개체가 있을 때). 모르면 '아직'이다.
  - 하던 육성은 마지막으로 바뀐 지 이틀 안일 때만 첫자리에 둔다. 게임에서 끝냈는데 앱이 모르는 기록이 첫자리를 막지 않게 하기 위해서다. 육성 도우미가 없는 웹판에서는 보이지 않는다.
  - 모두 마쳤을 때의 버튼은 육성 도우미이고, 육성 도우미가 없는 웹판에서는 주자 점검이다.
  - 끝난 목표의 덱과 가계도는 권하지 않는다(전과 같음).
- **터치 높이와 큰 글자(2026-12-30)**: 누르는 `Chip`, `Segmented` 항목, `Input`·`Select`는 터치 기기에서 44px 이상이다. `touch.css`에 있던 규칙이 뒤 파일에 져서 30·36px로 보이고 있었다. 표시용 칩은 그대로 둔다. `Segmented`는 글자가 커서 한 줄에 다 안 들어가면 낱말을 쪼개지 않고 항목이 다음 줄로 간다. `ProgressBar`의 이름은 보이는 라벨을 가리킨다(`aria-labelledby`).
- **줄바꿈(T30, 2026-12-30)**: 어절에서 줄을 바꾸는 규칙을 제목에서 `body`로 올렸다.
  - `overflow-wrap`은 `anywhere`가 아니라 `break-word`다. 화면 29개를 폭 360·390·820, 글자 100%·200%로 재니 `anywhere`에서는 표 칸이 낱말보다 좁아져 17곳이 여전히 낱말 가운데에서 끊겼고 `break-word`에서는 0곳이었다.
  - 레일선 행의 이름과 빈 상태 제목만 `anywhere`를 남겼다. 어차피 줄어드는 칸이고, `break-word`면 긴 낱말이 바깥 격자를 넓혀 글자 200%의 홈이 가로로 넘친다.
  - 일본어 원문은 띄어쓰기가 없어 글자 사이에서 끊기는 것이 맞으므로 검사하지 않는다.
- **저장 실패(D455, 2026-12-30)**: `persisted`는 저장하지 못하면 저장 앞의 화면 값이 아니라 마지막으로 저장된 값으로 바로 되돌리고, 저장소를 다시 읽어 맞춘다. 화면 값은 앞서 실패한 저장의 것일 수 있다. 다시 읽기를 기다리지 않고 오류를 던진다: 저장소가 멈춰 있으면 실패 알림까지 멈추기 때문이다. 다시 읽는 사이 다음 저장이 시작되면 읽은 값을 버린다.
- **버전**: TypeScript 6.0(typescript-eslint가 <6.1 지원), Preact 10.29(11은 테스트 도구 호환을 확인하지 않음), Vite 8, Vitest 5, Electron 45, electron-vite 6, Playwright 1.63, zod 4, Node 22.
- **폰트**: (개편 직후) SUIT → Pretendard → 시스템 순서였고, T01 통합 때 SUIT를 번들하기로 바꿨다(위 "글꼴").

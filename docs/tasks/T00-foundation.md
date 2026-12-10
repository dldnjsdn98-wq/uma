# T00 기반: 모노레포·앱 셸·디자인 시스템

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ⬜ 대기 | 없음 | APP-01~08, 02 문서 2·3장 | `feat/t00-foundation` |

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

## 열린 질문

- (작업 중 기록)

## 결정 기록

- (작업 중 기록)

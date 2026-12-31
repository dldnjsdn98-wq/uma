# @uma/feature-shell

앱 레이아웃(docs/05 4장), 라우트 해석, 명령 팔레트, 설정 화면과 store를 맡는다.
셸은 다른 기능을 import하지 않는다. 메뉴는 `@uma/runtime`의 `features`(시작한 기능 목록)로 만든다.

```
┌──────────┬─────────────────────────────────────────────┐
│ 로고      │ [현재 목표 칩]                  [검색 Ctrl K] ⚙ │  ← 상단 바: 이것만
│ 홈        │  PageHeader(제목 + 주요 동작)는 각 기능이 그린다 │
│ 준비 …    │  본문                          │ Drawer(상세)  │
│ [접기]    │                                │              │
└──────────┴─────────────────────────────────────────────┘
폰(640px 이하): 사이드바 대신 하단 탭 4개 + 더보기(시트)
```

## 메뉴·라우트 규칙

- **메뉴**: `nav.group` 없음(홈) → 준비 → 계획 → 육성 → 도구 순서이고, 그룹 안에서는 `order` 순이다. 빈 그룹은 숨긴다.
- `nav.hidden`인 기능(가져오기·공략·영수증·설정·UI 갤러리)은 메뉴에 없다. 주소, 명령 팔레트, 다른 화면의 버튼으로 연다. 그 화면에 있으면 `nav.parent` 메뉴를 강조한다.
- 플랫폼이 `requires`를 채우지 못하면 메뉴와 라우트를 숨긴다. 그 주소로 들어오면 한 줄 안내를 띄운다.
- `preview: true`인 기능은 설정의 "인식 진단"을 켜야 보인다.
- `#/`로 들어오면 마지막으로 연 화면으로 간다. 없으면 첫 메뉴로 간다.
- **사이드바**: 접으면 아이콘만 남고, 접힘 상태는 설정에 저장한다.
- **폰 하단 탭**: 홈, 목표, 덱, 가계도 순서로 4개. `requires`가 있는 기능(그 기기에서만 되는 육성 도우미)은 꼭 넣고, 그러면 가계도가 빠진다. 순서는 사이드바와 따로 `nav.ts`의 `TAB_ORDER`에 둔다. 나머지는 더보기에 있다.
- **상단 바**: 현재 목표 칩, 검색(명령 팔레트), 설정(⚙)만 둔다. 목표 칩은 `HeaderWidget`을 가진 기능(goal, T06)이 그리고, 없으면 "목표 없음" 자리 표시를 둔다.
- **명령 팔레트(Ctrl/⌘+K)**: "이동"(열 수 있는 모든 화면), "설정"(테마·밀도·사이드바), 각 기능의 `commands` 결과를 함께 보여 준다.

## 설정 selector

```ts
import { appSettings, includeUnreleased } from '@uma/feature-shell/selectors';
import { todayKst } from '@uma/runtime';
import { isReleased } from '@uma/core';

const visibleCards = computed(
  () => cards.filter((c) => includeUnreleased.value || isReleased(c.krDate, todayKst.value)), // APP-04
);
```

store `shell.settings`(v2) 필드: `includeUnreleased`, `theme`, `density`, `sidebarCollapsed`, `showPreview`, `lastRoute`. v1→v2 마이그레이션 테스트는 `src/settings.test.ts`에 있다. 백업 slice는 `shell`이다.

## 첫 실행 둘러보기(APP-05)

- 처음 실행하면 `Tour`(ui `StepDialog`)가 한 번 뜬다. 4단계로 보유, 목표, 덱과 가계도, 육성을 보여 준다.
- 상태는 store `shell.onboarding`(`tourVersion`·`closedAt`·`skipped`)에 둔다. 기기마다 다르므로 백업에서 뺀다.
- 다시 보기: 설정 > 정보 > 둘러보기, 또는 명령 팔레트 "둘러보기 다시 보기"를 쓴다. 코드에서는 `openTour()`를 부른다.
- 문구는 `src/tour-messages.ts`에 있다. 단계를 크게 바꾸면 `TOUR_VERSION`을 올린다.
- 자동화 브라우저(`navigator.webdriver`)에서는 저절로 뜨지 않는다(e2e는 `e2e/web/tour.spec.ts`).

![둘러보기 데스크톱](docs/tour-desktop-light.png)
<img src="docs/tour-phone-dark.png" alt="둘러보기 폰 어둡게" width="280">

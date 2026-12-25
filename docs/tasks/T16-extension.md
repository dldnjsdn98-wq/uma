# T16 크롬 확장: 인벤 친구 필터

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| 🟨 리뷰 | T01 | EXT-01~03 | `feat/t16-extension` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T16-extension.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t16-extension로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

인벤 친구 목록 페이지에 흰 인자 수·GⅠ 승수·기간 필터를 붙이는 확장을 다시 만든다.

## 범위

- `apps/extension`(MV3, storage 권한, `uma.inven.co.kr/dataninfo/friends/*`), 공용 인자 분류 사전·정규화(`packages/core`, `packages/data`) 사용
- 필터: 흰 인자 수, GⅠ 승수, 기간, **청·적인자 조건 추가**, 초상화 표시
- 패키징 스크립트(zip)

## 만들 위치

`apps/extension`

## 참고 자료

`docs/01-기능명세.md` 16장, `legacy/chrome-extension/`

## 계약

- 사용: 인자 분류 사전(T01)

## 완료 기준

1. 인벤 페이지 HTML fixture로 파싱·필터 테스트 — ✅ `fixtures/inven-friends/friends-sample.html`(실제 페이지 6건, 개인정보 치환) + `apps/extension/src/**/*.test.ts(x)` 32개
2. 실제 페이지 수동 확인(사용자) — ⬜ 사용자 확인 대기. 이 환경에서는 static.inven.co.kr(초상화)이 막혀 있고 headless Chromium에 압축 해제 확장 로드가 되지 않아, 빌드된 content.js를 fixture 페이지에 넣어 Playwright로 동작·라이트/다크 캡처만 확인했다

## 범위 밖

- 앱 안 친구 검색 탭(옮기지 않음)

## 열린 질문

- 실제 인벤 페이지에서 확장 실행·설정 저장·무한 스크롤 감지 확인(사용자)
- 친구 페이지 HTML 구조가 바뀌면 `parse.ts`와 fixture를 같이 갱신한다

## 결정 기록

- **위치**: `apps/extension`(패키지 `@uma/extension`). 파싱·집계 엔진은 앱 안 `src/engine`에 둔다(다른 패키지가 쓰지 않음). 텍스트 정규화는 `@uma/core normalizeText`, KST 날짜는 `kstDate`, 분류 사전은 `@uma/data/generated/factor-catalog.json`을 빌드 때 묶는다. 현행처럼 72KB 사전을 복사하지 않는다.
- **분류**: 청·적·녹·흰 구분은 인벤 줄 클래스(`st` `ap` `or-sk` `co-sk` `ga` `sc` `ot-sk`)를 따른다. 사전은 기타 인자 세부 분류(히든·각성·유전자) 표시에만 쓰고, 사전에 없는 이름(L'Arc·풍식제 시나리오 인자 등)은 인벤 분류명으로 둔다.
- **파싱**: 현행의 정규식 HTML 파싱 대신 DOM(`querySelector`)으로 읽는다. 인벤 페이지에는 `total-view`와 `representative-view` 줄이 같이 있으며 `total-view`만 읽는다(대표 별 = aria-label "대표 N", 전체 별 = "(전체 N)"). 같은 이름이 두 번 나오면 첫 줄만 쓴다(현행은 게시물 전체를 실패 처리).
- **청·적인자 조건(FRD-02 이식)**: "종류 + 최소 별"로 옮기고 "최소 항목 수"는 뺐다. 한 개체의 청·적인자는 하나뿐이라 대표만에서는 항목 수가 0/1이고, 부모 쪽은 개체별 내역이 없어 항목 수를 셀 수 없다. 대신 집계 범위가 대표+부모면 인벤 "전체" 별로 판정한다(예: 스피드 전체 ★7 이상).
- **UI**: 페이지 위에 Shadow DOM으로 띄우고 `@uma/ui` 컴포넌트·토큰을 쓴다(테마 CSS의 `:root`를 `.uma-ext`로 바꿔 넣음). 색 모드는 시스템 설정을 따른다. 현행의 긴 안내문은 ⓘ 도움말로 옮겼다. 글꼴 파일은 묶지 않아 시스템 글꼴로 대체된다(웹 접근 리소스를 만들지 않기 위해).
- **권한**: `storage`만. 호스트 권한·백그라운드·web_accessible_resources 없음. 초상화는 인벤이 쓰는 `static.inven.co.kr` 주소를 검증 후 그대로 쓴다. 저장 키는 `umaFriendFilter.v1`(현행 확장과 ID가 달라 이전 설정은 옮겨지지 않음).
- **패키징**: 의존성 없는 ZIP 작성기(`scripts/zip.mjs`, node:zlib). 파일 시각을 고정해 같은 입력이면 같은 ZIP이 나온다. 버전은 `package.json`과 `manifest.json`이 같아야 한다(테스트·스크립트에서 확인).
- **CI**: 루트 `pnpm build:extension`(= `@uma/extension package`, 빌드+ZIP)을 ci.yml check 잡의 web·desktop 빌드 다음 단계로 넣고 ZIP을 build 아티팩트에 올린다. 루트 `build`와 e2e 잡은 T00 소관이라 건드리지 않았다(2026-12-15 전체 리뷰 지적).
- **저장된 조건 불러오기(D24)**: 조건 입력은 저장된 조건을 불러온 뒤(실패해도 끝나면)에 그린다. 그래서 기본값이 저장된 조건을 덮어쓰지 않고, 저장된 청·적인자 조건이 있으면 그 영역이 펼쳐진 채로 시작한다. 버튼·패널·결과는 바로 보인다.
- **결과 요약의 청·적인자(D294)**: 집계 범위에 별이 있는 청·적인자를 모두 보여 준다. 조건에 맞은 인자를 앞에 두고, 그 안에서는 청인자가 먼저다. 조건이 없으면 청인자, 적인자 순서다.
- 폰 폭(390px)에서는 인자 내역 표의 별 열이 가로 스크롤된다. 크롬 확장은 데스크톱 전용이라 그대로 둔다.

# T01b 육성 이벤트 한국어 데이터 수집 (인벤)

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ✅ 완료(PR #3 병합, 후속 보정 PR) | T01(병합됨) | TRN-04, DECK(카드별 이벤트 스킬 힌트), DOM-08 | `feat/t01b-training-events-kr` |

**실행 환경**: 클라우드 환경 **"uma"**(허용 주소: uma.inven.co.kr, www.inven.co.kr). Default 환경은 인벤이 막혀 있다.

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T01b-training-events-kr.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t01b-training-events-kr로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

인벤 "이벤트 선택지 검색기"에서 한국 서버 기준 육성 이벤트(육성마·서포트 카드·공통)의 이벤트명·선택지·보상을 수집해 구조화하고, 게임 ID로 기존 데이터와 연결한다. 육성 도우미(T15)의 이벤트 인식·남은 이벤트 계산과, 인자작 덱(T07)의 "카드가 주는 스킬 힌트" 계산에 쓴다.

## 받는 방법 (조사 세션에서 실제 호출로 확인)

1. 목록: https://uma.inven.co.kr/dataninfo/deckbuilder/ HTML의 `li[data-code]`
   - 육성마(의상) 약 220개: data-code, data-icon, 이름
   - 서포트 카드 약 475장: data-code, data-type(1~7, 카드 유형으로 보임), data-icon, title
2. 카드별 이벤트: `POST https://uma.inven.co.kr/dataninfo/deckbuilder/detail.ajax.php`
   - 본문 `type=umamusume|supportCard`, `code=<data-code>`
   - 헤더 `X-Requested-With: XMLHttpRequest`, `Referer: <위 페이지>`
   - 응답 `[{ "name": "이벤트명", "content": ["<div class=\"word\">선택지</div><div class=\"reward\"><div>스피드+10</div>…</div>", …] }]`
   - 예: 육성마 109102 → 이벤트 28개, 서포트 30019 → 5개
3. 검색: `POST …/search.ajax.php`, 본문 `keyword=<검색어>` → 공통 이벤트(type `common`) 포함. 항목: type(common/scard 등), name, icon, detail[]
4. 페이지 스크립트(참고): https://www.inven.co.kr/uma/lib/js/db_deckbuilder.js

## 범위

- `tools/build-data`에 `collect training-events --source inven` 추가
  - 목록 파싱 → detail 수집 → 공통 이벤트 수집(검색 API 또는 목록) → 원본 응답 캐시(`tools/build-data/cache/inven/`, gitignore) → 정규화 결과를 `sources/training-events-kr/*.json`으로 커밋
  - **수집 매너**: 요청 사이 지연(1초 이상), 동시 요청 1개, 캐시 우선, 차분만 다시 받기(`--refresh` 옵션), User-Agent는 일반 문자열(개인정보 넣지 않음). 약 700건.
- HTML 보상 파서(순수 함수 + 단위 테스트)
  - 스탯 ±(스피드·스태미나·파워·근성·지능), 체력, 컨디션(의욕), 스킬 Pt
  - "○○ 힌트 LV+n" → `{ skillId, hintLv }`(`data-uma-skill-code` 사용)
  - "○○의 우정도+n" → 대상·값
  - 발생 조건 문구("7승 / 5~6승 / 4승 이하"), "(선택지 없음)", 랜덤 결과 분기
  - HTML 엔티티 복원(`&#039;` 등), 서포트 이벤트명의 단계 번호(①②…) → `step` 필드로 분리
  - 파싱 못 한 보상 문구는 버리지 말고 `raw`로 남기고 리포트에 집계
- 스키마: `@uma/schema/data`의 training-events 스키마(T01 초안)를 한국어 필드(`nameKo`, 선택지·보상 구조)로 확장. 일본어 초안(legacy 수집본)과 같은 이벤트를 ID·순서로 연결할 수 있으면 `jpRef`로 연결
- ID 대조 리포트: 인벤 code ↔ `cards`/`supports` 전체 일괄 대조(일치·불일치·없음 목록), 스킬 코드 ↔ skills 대조. 불일치는 리포트에 남기고 산출에서 제외하지 않는다(플래그)
- 로더: `@uma/data`에 `trainingEvents(kind, id)` 한국어 데이터 연결(기존 이름 유지, 계약 변경 시 PR에 명시)
- 출처 보존: 산출 파일 `meta.sources`에 URL·확인일, 앱 표시용 출처 문구 필드
- `docs/06-모듈-API.md`의 해당 줄 갱신

## 완료 기준

1. 육성마·서포트·공통 이벤트 수집 건수 리포트(목록 대비 누락 0 또는 사유)
2. 보상 파서 단위 테스트(표본 HTML 20종 이상: 스탯, 힌트, 우정도, 조건 분기, 선택지 없음, 엔티티, 단계 번호)
3. 보상 문구 파싱 성공률 리포트(목표 98% 이상, 나머지는 `raw`)
4. ID 대조 리포트(카드·서포트·스킬 각각 일치율, 불일치 목록)
5. 캐시가 있으면 네트워크 없이 `build`가 재현되고 `check`가 통과(결정적 출력)
6. `pnpm test`, `pnpm lint` 통과

## 범위 밖

- 앱 화면(T15·T07이 사용), 이벤트 화면 OCR 매칭(T15), 공개 재배포

## 주의

- 인벤 데이터는 인벤이 정리한 것이다. 지인끼리 쓰는 앱이라 빌드에 포함하되, 출처·확인일을 보존하고 앱 안에 출처를 표기한다. 공개 배포를 하게 되면 총괄이 다시 판단한다.
  - 갱신(2026-12-10): 설치 파일을 공개 GitHub 저장소로 배포하기로 해서 누구나 받을 수 있게 됐다. 인벤 데이터는 출처·확인일과 앱 안 출처 표기를 유지한 채 포함한다. 인벤이 삭제를 요청하면 번들에서 빼고, 실행 시 사용자 기기에서 직접 받는 방식으로 바꾼다. 이렇게 바꿀 수 있도록 이벤트 데이터 로딩은 `@uma/data`의 `trainingEvents()` 한 곳으로만 한다.
- 수집 원본 캐시는 커밋하지 않는다(정규화 결과만 커밋).

## 진행 결과 (2026-12-10)

| 완료 기준 | 결과 |
|---|---|
| 1. 수집 건수 | 육성마 220/220, 서포트 475/475(누락 0), 공통 이벤트 68개(검색 38회). 이벤트 육성마 3,537(+공통 참조 2,640)·서포트 2,110·공통 68, 선택지 10,984. 요청 734건(1.1초 간격·동시 1개) |
| 2. 파서 단위 테스트 | `tools/build-data/test/inven-parser.test.ts` 71개(표본 HTML: 스탯·범위·감소·힌트·랜덤 힌트·스킬 획득·상태·우정도·시나리오 NPC·분기·조건 라벨·선택지 없음·발생 조건·엔티티·단계 번호·마크업 예외·목록·ID 대조·jpRef) |
| 3. 파싱 성공률 | 보상 줄 45,793 중 45,581 해석 **99.5%**. 미해석 212줄(95종, 시나리오 고유 문구 "모든 채소+40", "외출 가능" 등)은 `outcomes[].raw`에 원문 보존 |
| 4. ID 대조 | 카드 id 220/220(이름까지 100%), 서포트 id 475/475(이름 다름 2), 스킬 id 434/434(이름 다름 2, 번역 차이). 목록: `sources/training-events-kr/REPORT.md` |
| 5. 재현 | 캐시가 있으면 `collect … --offline`이 커밋본과 바이트 동일(`test/inven-collect.test.ts`, 캐시 없는 환경은 건너뜀). `build` → `check` 856개 파일 일치 |
| 6. test·lint | T00 병합 후 루트 스크립트로 확인: `pnpm test` 1,082개 통과, `pnpm typecheck`·`pnpm lint`(ESLint·dependency-cruiser·스타일)·`pnpm format:check`·`pnpm check:data` 통과 |

### 산출

- 원본 정규화: `tools/build-data/sources/training-events-kr/{chara,support,common}.json`(소유자 한 줄씩) + `REPORT.md`
- 앱 데이터: `packages/data/generated/events/chara/{cardId}.json` 220, `events/support/{supportId}.json` 475, `events/common.json` (합계 3.6MB)
- 로더: 이벤트 데이터는 `client.trainingEvents()` 하나로만 읽는다 — `('chara' | 'support', id)` 카드별, `('common')` 공통 이벤트
- 일본어 연결·보정: 서포트 이벤트 jpRef 93.2%(보상 토큰 1,846·연속 이벤트 단계 51·소거 69), 인벤에 빠진 힌트 33건을 일본어 이벤트에서 채움(`fix: "jp"`)

## 열린 질문

- **[총괄] 계약 변경**: `TrainingEventsFile` 스키마를 확장했다(초안의 `title/titleJa/chainStep/choices[{label,outcome,skillHints}]` → `nameKo/step/condition/choices[{index,label,kind,outcomes[{when,rewards,raw}]}]/jpRef`, 파일에 `attribution`·`idCheck`·`commonEventIds`). 초안은 데이터가 없어 쓰는 곳이 없었다. 영향: T15(이벤트 인식·남은 이벤트), T07(카드별 스킬 힌트).
- ~~**[사용자] 인벤 표기와 카탈로그가 다른 것**~~ → 일본 데이터로 확인해 정리(결정 기록 "일본어 원본으로 맞추기"). 남은 것은 아래 하나:
  - ~~스킬 202072, 메지로 라모누 "구도인가, 왕도인가"~~ → 해결(결정 기록 "보정 표").
  - ~~서포트 칭호 2건(30258·30180)~~ → 해결(결정 기록 "카탈로그 보정").
- ~~카탈로그상 한국 출시인데 인벤 목록에 없는 서포트 30240~~ → 해결(결정 기록 "카탈로그 보정").
- ~~**[사용자] 서포트 30258 메지로 라이언의 한국 출시 여부**~~ → 해결(2026-12-11, 결정 기록 "카탈로그 보정").

## 결정 기록

- 출처는 인벤으로 확정(총괄, 2026-12-10). T01 결정 기록 참고.
- **카탈로그 보정(`tools/build-data/overrides/kr.json`, 사용자 확인 2026-12-10)**: 서포트 칭호·이름은 인벤 표기를 따른다 — 30258 칭호 "[투지 어린 눈빛과 승리의 갈망]"(카탈로그는 일본어 직역 "[눈동자에 투지를 가슴에 승리의 갈망을]"), 30180 이름 "새겨 나가는 자들"(카탈로그 "계속 새겨나가는 자들"). 30240 [『최강은 나다!!』] 정글 포켓은 한국 미출시라 `krDate`를 지웠다(카탈로그의 2026-06-05는 잘못 잡힌 값). 한국 날짜를 지우는 보정은 build가 일본 날짜와 격차 모델로 `krEstimated`를 다시 계산하도록 했다(이번 값 2026-06-05로, 예상일이 이미 지났다).
- **30258 한국 출시(사용자 확인 2026-12-11)**: 예상일 2026-10-30에 실제로 출시됐다. `overrides/kr.json`에 `dates.krDate: "2026-10-30"`을 넣어 확정 일정으로 바꿨다(`krEstimated`는 build가 비운다).
- **보정 표(`sources/training-events-kr/overrides.json`)**: 인벤 원본·캐시는 그대로 두고, 사람이 확인한 오류만 수집 정규화 단계에서 고친다(다음 수집에도 유지, 해당 보상에 `fix: "manual"`). 적용할 곳을 못 찾은 보정은 수집을 멈춰 표를 정리하게 한다.
  - 메지로 라모누 108601·108602 "구도인가, 왕도인가" 1번 선택지(마일에서 기술을 연마하자) 달성 보상: 인벤 문구는 "오기 힌트 LV+2"인데 링크 id가 202072(마이페이스)였다. 사용자 게임 확인 결과 **오기(201072, 負けん気)**로 고쳤다(2026-12-10). 인벤 링크 id 오류.
- **공개 배포 대응(총괄 지시, 2026-12-10)**: 출처 문구를 "이벤트 데이터: 인벤 우마무스메 DB"로 바꾸고(`attribution.text`, 원본 URL `attribution.url`, `meta.sources`), 이벤트 데이터 읽기를 `trainingEvents()` 하나로 모았다(공통 이벤트도 `trainingEvents('common')`. `DATA_FILES`에서 `trainingEventsCommon` 키를 뺐다). 인벤이 삭제를 요청하면 이 메서드 안에서 실행 시 받기로 바꾼다.
- **일본어 원본으로 맞추기(사용자 요청, 2026-12-10)**: 애매한 항목을 legacy 일본어 수집본·일본 DB(catalog.json)로 확인했다.
  - 스킬 201282(인벤 "기세로 밀어붙이기")·201672(인벤 "레커멘드"): 일본어 이름(勢い任せ / レコメンド)과 연결된 일본어 이벤트의 힌트 id가 같아 같은 스킬의 번역 차이로 확인했다. build가 스킬 보상 이름을 카탈로그 이름(기세에 맡기기 / 리커멘드)으로 통일한다(id가 기준).
  - 스킬 200433 줄 "랜덤으로 『애교○』 또는 게이트 난동 획득 힌트 LV+1": 애교○는 스킬이 아니라 컨디션 상태(愛嬌◯)라 status 획득 + 게이트 난동 힌트로 읽는다.
  - 연결된 일본어 이벤트와 힌트 스킬을 대조해(3,064 선택지 중 13곳 차이) 인벤 선택지에 힌트가 아예 없고 일본어 쪽은 모든 결과 패턴에서 같은 힌트를 주면 채운다(`fix: "jp"`, 33건). 결과 분기가 여럿이면 어느 분기인지 몰라 건너뛴다.
  - jpRef 보강: 보상 토큰으로 못 붙인 것을 ①②③ 단계 ↔ 일본 id 끝 3자리, 그다음 소거(남은 것 중 선택지 수가 같은 것이 한·일 각각 하나)로 연결해 87.4% → 93.2%.
  - "힌트 LV+1or3"은 범위(hintLv 1, hintLvMax 3)로 읽는다. 링크 없는 힌트 이름은 카탈로그에서 이름이 하나뿐인 스킬로 id를 찾는다(`fix: "name"`, 이번 데이터는 0건).
  - 육성마: 일본 DB의 카드별 이벤트 스킬 목록은 220장 중 94장만 인벤과 정확히 맞고 원본도 `eventRegionConfirmed: false`라 보정 근거로 쓰지 않았다.
- **공통 이벤트 분리**: 인벤 육성마 상세에는 공통 이벤트(레이스 결과, 새해, 컨디션 이벤트 등)가 섞여 나온다. 검색 API의 `type=common` 결과(자주 쓰는 음절 22개 + 여러 캐릭터에 같은 이름으로 나오는 이벤트명)를 공통 목록으로 삼고, 이름·내용이 같으면 육성마 파일에서 빼고 `commonEventIds`로 가리킨다. 이름만 같고 내용이 다르면 캐릭터 쪽에 남긴다(이번 수집은 0건).
- **이벤트 id**: 인벤에 이벤트 id가 없어 `{c|s|g}{소유자 id}-{sha256(단계|이름) 앞 8자리}`로 만든다(인벤 정렬이 바뀌어도 유지). 같은 이름이 겹치면 `-2`.
- **보상 구조**: 선택지 → 결과 분기(`when`: "성공 시", "G1", "공통", "또는", 같은 줄 분기 "꽝 : …") → 보상. 보상 종류는 stat(5종 + all·random(n개)·lastTrained)·energy·maxEnergy("체력 최대치")·mood("컨디션 상승"=+1)·skillPt·skillHint(`data-uma-skill-code`, "LV+1~3"은 `hintLvMax`, 링크 없는 랜덤 힌트는 skillId null)·skill·status(『…』·"정열 존: …"·"상태 이상 n개 해소")·bond(대상 이름 문구 그대로, "시나리오에 따른 NPC" 아래 줄은 `detail`)·chainEnd("연속 이벤트 종료", "n회차 이벤트가 발생하지 않음"). 범위 "체력-30~-5"는 `value`(작은 값)·`max`, "랜덤으로"·"또는"은 `random`.
- **선택지 종류**: "(선택지 없음)" → `kind: none, label: null`. "7승 이상", "교토 경기장 3~4승", "(이벤트①에서 1번째 선택지 선택)", "(육성 종료 시, …)" → `kind: condition`. "(이벤트 발생 조건)"은 선택지가 아니라 이벤트의 `condition` 문구.
- **jpRef**: legacy 일본어 수집본은 서포트 이벤트만 있다. 선택지 수가 같고 스탯·체력·스킬 Pt·힌트 스킬 토큰 Jaccard 0.5 이상·최고 점수 유일한 것을 1:1로 연결(서포트 이벤트 87.4%). 육성마·공통은 null.
- **ID 대조 위치**: 리포트는 collect 때, `idCheck` 플래그는 build 때(카탈로그가 바뀌면 다시 계산) 같은 함수(`id-check.ts`)로 만든다. 이름 비교는 공백·문장부호 무시.
- **legacy 일본어 초안 변환 제거**: T01의 `collect training-events`(일본어 초안, 옛 스키마)는 인벤 수집으로 대체했다. `collect training-events`의 기본 출처가 `inven`.
- **캐시 검증**: 상세·검색 응답이 배열이 아니면(오류 객체 등) 캐시에 쓰지 않아 다음 실행에서 다시 받는다.
- **확인일**: 캐시 중 가장 늦게 받은 날(KST). 출력에 수집 시각을 넣지 않아 결정적이다.
- **프록시**: Node 22 fetch는 `HTTPS_PROXY`를 자동으로 쓰지 않아 프록시 환경에서는 `NODE_USE_ENV_PROXY=1`로 실행한다(README).

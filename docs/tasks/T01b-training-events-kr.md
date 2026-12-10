# T01b 육성 이벤트 한국어 데이터 수집 (인벤)

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ⬜ 대기 | T01(병합됨) | TRN-04, DECK(카드별 이벤트 스킬 힌트), DOM-08 | `feat/t01b-training-events-kr` |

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

## 열린 질문

- (작업 중 기록)

## 결정 기록

- 출처는 인벤으로 확정(총괄, 2026-12-10). T01 결정 기록 참고.

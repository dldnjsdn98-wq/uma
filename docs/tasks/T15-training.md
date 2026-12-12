# T15 육성 도우미 (PC)

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ✅ 완료(후속: 덱·가계도 불러오기 리뷰) | T04, T06, T13 | TRN-01~06 | `feat/t15-training` · [PR #23](https://github.com/dldnjsdn98-wq/uma/pull/23) 병합 · 후속 PR |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T15-training.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t15-training로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

PC 육성 중 게임 창을 보며 진행 상황, 스킬 힌트 레벨, 남은 서포트 카드 이벤트를 보여 준다.

## 범위

- `vision`/`capture`에 육성 화면 인식기 추가: 육성 HUD(시기·턴·스탯·Pt·의욕), 이벤트 화면(제목·선택지), 힌트 획득 문구, 스킬 화면, 육성 시작 확인 화면, 결과 인자 화면
- `domain/training`: 인식 이벤트 → 세션 상태(이벤트 소싱, 재생 가능), 힌트 누적, 발생 이벤트 체크, 남은 이벤트 계산
- `features/training`: 세션 시작(자동 인식/덱·가계도에서 불러오기), 진행 타임라인·스탯 그래프, 힌트 표(목표 등급·할인 비용), 카드별 남은 이벤트, 이벤트 선택지 도우미, **오버레이 창**(항상 위, 클릭 통과 옵션), 기록 목록
- 끝나면 `skillBudget.importCandidates`, `factors.addIndividual`

## 만들 위치

`packages/domain/training`, `packages/features/training`, `packages/vision`·`capture`(인식기 추가), `apps/desktop`(오버레이 창)

## 참고 자료

`docs/01-기능명세.md` 20장, T04 README

## 계약

- 사용: FrameSource, ScreenRecognizer, `activeGoalProfile`, 이벤트 데이터(T01b `client.trainingEvents`), `budgetPlan`(T13 selector) / 보냄: `skillBudget.importCandidates`(payload `{ hints: { skillId, hintLv }[], owned?, points?, mode?, open? }`, result `{ added, updated, unknown }`, hintLv = 누적 힌트 레벨), `factors.addIndividual` / 내놓음: 없음(Platform.overlay·schema/capture 육성 사건은 계약 추가)

## 완료 기준

1. 육성 녹화 fixture 재생 시 힌트·이벤트 인식 정확도표
2. 인식 누락·오인식이 있어도 수동 수정 후 상태 일관(테스트)
3. 오버레이가 게임 창 옆에서 동작(사용자 확인)

## 범위 밖

- 육성 자동 조작(금지)

## 주의

- **착수 전 필요**: 육성 화면 녹화 샘플, 서포트·육성마 이벤트 한국어 데이터(T01 조사 결과).

## 완료 기준 확인 (합성 기준)

1. **인식 정확도표** — 실제 녹화 샘플이 없어 합성 육성 녹화(`fixtures/capture/training-screens.mjs`: 도감 그림·공개 이벤트/스킬 데이터로 그린 시작 화면 → 턴마다 HUD·이벤트·힌트 문구 → 스킬 화면 스크롤)로 측정했다. **실제 게임 화면이 아니므로 "합성 기준"이다.** 인식 사건을 `domain/training` 기록으로 바꿔 상태를 만든 뒤 정답과 비교. `pnpm --filter @uma/tool-capture-check measure:training`, 회귀 하한은 `tools/capture-check/src/training.test.ts`.

| 항목 | 합성 1080×1920 seed 3 | 합성 1080×1920 seed 5 | 합성 720×1280 JPEG 60 seed 7 | 합계 |
|---|---|---|---|---|
| 화면 판별 | 100.0% (67/67) | 100.0% (66/66) | 100.0% (65/65) | 100.0% (198/198) |
| 덱(육성마·서포트 6·부모 2) | 100.0% (9/9) | 100.0% (9/9) | 100.0% (9/9) | 100.0% (27/27) |
| HUD 시기(턴) | 100.0% (12/12) | 100.0% (12/12) | 91.7% (11/12) | 97.2% (35/36) |
| HUD 스탯 칸 | 100.0% (60/60) | 100.0% (60/60) | 100.0% (60/60) | 100.0% (180/180) |
| HUD 스킬 Pt | 100.0% (12/12) | 100.0% (12/12) | 100.0% (12/12) | 100.0% (36/36) |
| HUD 의욕 | 100.0% (12/12) | 100.0% (12/12) | 100.0% (12/12) | 100.0% (36/36) |
| HUD 체력(±5) | 100.0% (12/12) | 100.0% (12/12) | 100.0% (12/12) | 100.0% (36/36) |
| HUD 남은 턴 | 100.0% (12/12) | 100.0% (12/12) | 100.0% (12/12) | 100.0% (36/36) |
| 이벤트(제목 → DB) | 100.0% (6/6) | 100.0% (6/6) | 100.0% (6/6) | 100.0% (18/18) |
| 이벤트 선택지 수 | 100.0% (6/6) | 100.0% (6/6) | 100.0% (6/6) | 100.0% (18/18) |
| 힌트 문구 → 스킬·Lv | 100.0% (6/6) | 100.0% (6/6) | 80.0% (4/5) | 94.1% (16/17) |
| 힌트 최종(스킬 화면 반영) | 100.0% (6/6) | 100.0% (6/6) | 80.0% (4/5) | 94.1% (16/17) |
| 스킬 화면 줄(이름) | 100.0% (12/12) | 83.3% (10/12) | 81.8% (9/11) | 88.6% (31/35) |
| 스킬 화면 힌트 Lv | 100.0% (12/12) | 91.7% (11/12) | 81.8% (9/11) | 91.4% (32/35) |
| 오인식(정답에 없음) | HUD 턴 0<br>이벤트 0<br>힌트 문구 0<br>힌트 최종 0<br>스킬 줄 0 | HUD 턴 0<br>이벤트 0<br>힌트 문구 0<br>힌트 최종 0<br>스킬 줄 1 | HUD 턴 0<br>이벤트 0<br>힌트 문구 1<br>힌트 최종 1<br>스킬 줄 2 | |
| 프레임당 ms(중앙/최대) | 252 / 11742 | 271 / 9945 | 172 / 12121 | |

   - 첫 프레임 최대 ms는 ORB 템플릿 첫 읽기·시작 화면 9칸 대조. 이후 프레임은 OCR이 대부분.
   - 웹판에 합성 영상(`fixtures/capture/synthetic-training.webm`)을 [녹화 영상]으로 넣어 브라우저(Worker·tesseract) 끝까지 동작 확인(캡처 `packages/features/training/docs/`).
2. **수동 수정 후 상태 일관** — `packages/domain/src/training/training.test.ts` "수동 수정 후 상태 일관": 오인식(다른 카드 이벤트·스탯 오독·육성마 오인식)·누락(힌트·연속 이벤트)·중복 힌트가 섞인 기록에 사용자 수정(거절·이벤트 지정·힌트 지정·턴 고치기·발생 표시·덱 지정)을 더하면 정답 기록과 같은 상태, 같은 key 인식 갱신이 다시 와도 수정 유지, 기록 순서가 섞여도 같은 상태. 기능 쪽 `state.test.ts`는 저장 → 다시 열기 후에도 같음.
3. **오버레이(사용자 확인 필요)** — 데스크톱 렌더러 빌드의 `overlay.html`을 가짜 다리로 열어 캡처(`overlay-light/dark.png`). 실제 Electron 창에서 확인할 것:
   - [ ] [오버레이 열기] → 테두리 없는 항상 위 창이 뜨고 머리줄로 끌어 옮길 수 있다
   - [ ] 게임 창 옆에 둔 위치·크기가 다음 실행에도 남는다
   - [ ] [클릭 통과] 켜면 오버레이 위 클릭이 게임 창으로 간다, 앱 화면에서 끌 수 있다
   - [ ] 게임 창 연결 중 턴·힌트·남은 이벤트가 갱신되고, 이벤트 화면에서 선택지 결과가 뜬다
   - [ ] 오버레이 × 로 닫으면 앱 화면 버튼이 [오버레이 열기]로 돌아온다

## 열린 질문

- 실제 PC 클라이언트 녹화로 `profiles/default.json`의 training-* 탐침·영역 보정 필요(지금은 합성 초안). 폰 비율(`portrait-tall`) 육성 레이아웃은 T19에서.
- ~~힌트 할인율을 T13 비용 계산으로 합치기~~ → 해결(결정 기록 "힌트 비용 한 곳")
- 의욕 문구(절호조·호조·보통·부조·절부조)·시기 문구(주니어급·클래식급·시니어급, 전반·후반)는 한국 서버 실제 표기로 확인 필요.

## 결정 기록

- **인식기는 글자·숫자만, 대조는 domain**: 인식기는 제목·힌트 문구·스킬 이름을 원문으로 내고, 이벤트·스킬 id 대조는 상태 계산 때(`replay(log, 대조표)`) 한다. 기록에 원문이 남아 데이터가 늦게 와도·고쳐져도 다시 계산된다.
- **이벤트 소싱 규칙**: 같은 key 자동 기록 = 갱신(처음 자리 유지), `reject`/`restore`는 key 단위, 힌트 Lv = 마지막 절대값(스킬 화면·사용자 지정) + 그 뒤 오른 단계, 이벤트 발생은 기록 순서대로. 연결마다 key 접두어(`c<시각>:`)로 구분.
- **결과 인자 화면은 기존 `factor-detail` 재사용**(새 화면 종류를 만들지 않음). 인자 인식기를 육성 등록에 함께 넣었다.
- **연속 이벤트 같은 제목**은 아직 안 본 가장 이른 단계로 본다.
- **월을 잘못 읽은 HUD**(예: 11월 → 14월)는 직전 턴 다음의 같은 전반·후반 턴으로 추정(같은 해 안에서만).
- **오버레이 계약**: docs/06 계획의 `platform.windows { openOverlay(route), closeOverlay }` 대신 `platform.overlay { open(page), close, setClickThrough, onState, publish }`. 오버레이는 저장소·캡처 없이 앱 창이 보낸 `OverlaySnapshot`만 그린다(데스크톱 BroadcastChannel, 안드로이드는 T19 버블). 오버레이 창은 overlay.* IPC만 허용.
- **덱·가계도에서 불러오기(후속, 2026-12-11, T18 재점검 TRN-01)**: 육성 시작·덱 고치기 대화상자의 [불러오기]에서 고른다. **계약 변경(추가)**: `@uma/feature-deck/selectors`의 `deckSelection`(`{ trainee: 계획 카드 ?? 인자작 대상, mainDeck: 6칸, factorDeck: 고정 6칸 }`, 추천 결과는 저장하지 않아 제외), `@uma/feature-planner/selectors`의 `plannerTrainings`(지금 초안에서 대상 카드와 부모가 있는 육성 단계 `{ index, depth, trainee, parents }`, 최종 주자 칸이 비면 목표 주자). 본육성 덱 = 서포트 6장, 인자작 덱 = 육성마 + 고정 칸, 가계도 단계 = 육성마 + 부모 2명. 빈 칸은 덮어쓰지 않는다(`sources.ts`). 저장 슬롯·대여는 범위 밖.
- **구입장 연결(T13, 총괄 권장안)**: 힌트 탭 [추천 받기] = `skillBudget.importCandidates({ hints, points: 지금 스킬 Pt, mode: 'merge', open: false })` 후 `@uma/feature-skill-budget/selectors`의 `budgetPlan`(추천 구입·사용/남은 Pt·균형 경고)을 같은 탭에 보여 준다. [구입장으로 보내기]는 `open: true`. 처리기 없으면 둘 다 숨김. 결과 인자는 `factors.addIndividual({ factors: [{ name, stars, colorCategory(청 stat·적 aptitude·녹 unique, 흰색 생략), confidence 0~100 }], source: 'training' })`(T12 병합 후 FactorEntryInput 형식), 처리기가 없으면 숨긴다.
- **시나리오**: 턴 표 데이터가 없어 이름 선택만 기록(턴 계산은 3년 × 24턴 + 파이널즈 공통).
- **힌트 비용 한 곳(후속, 2026-12-12, T18 TRN-03)**: 육성 도우미 자체 할인표(`HINT_DISCOUNT`·`discountedCost`, 반올림)를 지우고 힌트 표 필요 Pt를 `@uma/domain/budget`의 `autoCost`(상위 단계 = 아직 안 산 하위 단계 합산)·`hintCost`(내림)로 계산한다. `hintRows(state, skills, { tiers?: 스킬 계열 사전, discount?, owned? })`. 같은 힌트를 구입장으로 보내면(`applyImport` → `prepareCandidates`) 같은 SP가 나오는지 실제 스킬 데이터로 테스트(`skill-budget/model.test.ts`, 상태 할인 0·4·10). 상태 할인은 육성 화면에서 0으로 둔다(구입장 설정은 공개되어 있지 않음). **계약 변경(완화)**: `autoCost`의 `rows` 인자 타입을 `Pick<BudgetRow, 'skillId' \| 'hintLv' \| 'owned'>[]`로 넓혔다(기존 호출 그대로 동작).
- **시나리오 목록을 데이터로(후속, 2026-12-12, 사용자 제보)**: 덱 설정의 시나리오 선택지(문구 배열 5개)를 `scenarios.json`(원본 `tools/build-data/sources/scenarios.json`, **계약 변경(추가)**: `@uma/schema/data` `ScenariosFile`, 로더 키 `scenarios`)로 옮겼다. 항목 `{ id, nameKo, aliases, order, dates(krDate·krEstimated·jpDate), evidence }`.
  - 이름: 인벤 스킬 DB '시나리오 전용' 분류의 한국 표기(URA·아오하루·클라이맥스·그랜드 라이브·그랜드 마스터즈·개선문·U.A.F.·대풍식제·메카 우마무스메·Legends·무인도), 아오하루는 인벤 공략의 정식 이름 '아오하루배 ~빛나라 팀의 인연~'. 아직 한국에 없는 온천·비욘드 드림즈·트레센켄은 사용자 시트 이름(미출시라 '미출시 포함'일 때만 보임). 한국 이름 출처가 없는 午式駿大祭는 넣지 않았다(추측 금지). 나무위키는 자동 요청을 막아(403) 쓰지 못했다.
  - 출시일: U.A.F.~무인도는 트레이너 기능 시험 krDate(사용자 시트), URA는 서비스 시작 2022-06-20, 아오하루~개선문은 출시 직후 인벤 공략 게시일을 krEstimated로(그 날까지는 출시). 2026-12-12에 11개가 보인다.
  - 선택지 = `scenarioOptions`(isListed, '미출시 포함' 설정·KST 오늘), **최신이 위**(새 시나리오를 가장 자주 고른다). 저장값은 이제 id. 예전 문자열(예: "프로젝트 L'Arc", "URA 파이널즈")은 `resolveScenario`가 별칭으로 읽고, 데이터에 없는 값은 지우지 않고 그대로 보여 준다(테스트).


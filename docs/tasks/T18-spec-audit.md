# T18 명세 ID 전수 대조표

기준: `docs/01-기능명세.md`의 기능 ID 123개(2026-12-12 GDE-04·TRN-08·TRN-09, 2026-12-15 TRN-10 추가)(GOAL-06 추가, 머리말 예시 COL-10 제외, APP·BAK·COL·IMP·CAP·SCR·RCP·EXT·DOM·PLN·DECK·GOAL·GDE·SKL·FAC·SPB·FUT·TRN), main 716d9e8 + T18. **재점검: main 2160a6d(2026-12-11)** — 🟡 21개를 그 뒤 병합된 PR(#28~#60)과 대조했다. **재점검: main c825fbe(2026-12-13)** — #112 GDE-04 사용자 편집, #115 TRN-09, #116 TRN-08 반영.
확인 방법: 명세 절(▶ 리빌드 변경 상자 포함), 각 작업 지시서의 완료 기준·결정 기록, 코드 위치를 대조했다(2026-12-11).

상태: ✅ 구현 · 🟡 부분(빠진 것과 후속을 메모에) · ➖ 리빌드에서 제외·이동(근거 결정) · ⏳ 코드는 있고 실기기 확인 대기(docs/07) · ⛔ 미구현

| 집계 | ✅ | 🟡 | ➖ | ⏳ | ⛔ |
|---|---|---|---|---|---|
| 행 수(한 행에 둘 이상 붙은 것 포함) | 97 | 0 | 7 | 21 | 0 |

- ⛔(미구현)는 없다. TRN-08·TRN-09(#115·#116)와 TRN-10(#126·#127)은 구현되어 ⏳(실기기 확인 대기)다. 🟡은 없다. GDE-04는 기본 기믹 데이터 27개(#122)가 들어가 ✅다(JP 이벤트명 4개 한국명 확인 필요는 행 메모).
- 집계는 main d8ece0d(2026-12-15)에서 상태 칸을 직접 다시 셌다(123개, TRN-10 추가).
- `COL-10`은 명세 머리말의 표기 예시일 뿐 기능 절이 없어 대조에서 뺐다.

## 공통·보유·가져오기·화면 인식·보관함·영수증·확장·도메인

| ID | 이름 | 구현 위치 | 상태 | 메모 |
|---|---|---|---|---|
| APP-01 | 레이아웃 | shell/Shell, ui/app-shell.css·tokens | ✅ | 하단 고지 "비공식 팬 도구 · 캐릭터 이미지 © Cygames, Inc."는 설정 > 정보로 옮김(T18) |
| APP-02 | 탭 전환 | runtime/router, shell 마지막 화면 | ✅ | e2e |
| APP-03 | 헤더 액션 | 보유 [가져오기], shell/BackupSection | ✅ | 개선 상자대로 분리 |
| APP-04 | 미출시 포함 토글 | shell/settings, data/server-date | ✅ | KST 자정 갱신 |
| APP-05 | 사용 설명서 / 툴팁 | ui Tooltip·HelpIcon, ui StepDialog, shell Tour | ✅ | 탭 설명서는 삭제(05 문서). 첫 실행 둘러보기 4단계(보유, 목표, 덱과 가계도, 육성), 건너뛰기, 다시 보기(설정 > 정보, 명령 팔레트). store `shell.onboarding`(백업 제외) |
| APP-06 | 토스트 | ui/Toast | ✅ | |
| APP-07 | 전역 붙여넣기 | screens·receipts·import·factors 목록·편집기 | ✅ | 인자 평가 목록에서 이미지를 붙여넣으면 새 개체 편집기를 열고 사진을 넘긴다(T12 후속) |
| APP-08 | 로컬 저장 | storage idb·define·media | ✅ | |
| BAK-01 | 통합 프로필 내보내기 | storage/backup-zip, shell/BackupSection | ✅ | 현행 JSON 형식은 제외(변경 상자), 새 ZIP |
| BAK-02 | 백업 불러오기 | storage/backup, BackupSection | ✅ | 현행 JSON은 읽지 않음(결정 16). e2e |
| BAK-03 | 영역별 개별 백업 | ZIP 영역 고르기, 구입장 JSON, factors | ✅ | |
| COL-01 | 컬렉션 통계 | collection/CollectionPage | ✅ | |
| COL-02 | 육성 우마무스메 목록 | collection | ✅ | |
| COL-03 | 서포트 카드 목록 | collection, ownership | ✅ | |
| COL-04 | 검색·필터 | collection/search, core matchText | ✅ | |
| COL-05 | 캐릭터 검색 보강 | ui/Picker, collection selectors `cardAliases` | ✅ | 별칭(수스즈·터보 등)을 `cardAliases(id)`로 공개, 목표 RunnerPicker·가계도(NodeDrawer·RentalDialog·고급)·육성 DeckDialog keywords에 넣음(T02 후속) |
| COL-06 | 서포트 돌파 입력 | collection ownership, limit-break.json | ✅ | 미입력은 0돌(총괄 확정) |
| IMP-01 | 사진으로 보유 등록 | features/import PhotoImport, vision | ✅ ⏳ | 실제 스크린샷 비교는 실기기 확인 대기(docs/07 PC #8) |
| IMP-02 | 보유목록 JSON 등록 | import JsonImport | ✅ | 내보내기 추가 |
| CAP-01 | 화면 연결 | platform capture, import LiveImport | ⏳ | 실제 창 확인 대기(docs/07 PC #2·#5) |
| CAP-02 | 화면 종류 판별 | packages/capture 프로필 | ⏳ | 합성 기준 100%. 실기기 확인 대기 |
| CAP-03 | 우마무스메 보유 자동 입력 | vision, import live-review | ⏳ | 합성 기준. "보유에 없던 N종" 요약 없음 → 후속(작음) |
| CAP-04 | 서포트+돌파 자동 입력 | vision, capture | ⏳ | 상세 화면 카드명 OCR 교차 확인 미구현(T04 열린 질문) → 후속(큼) |
| CAP-05 | 인자 자동 입력 | vision OCR, factors.addIndividual | ⏳ | 실기기 확인 대기 |
| CAP-06 | 녹화 영상 업로드 | capture 영상 FrameSource | ✅ | e2e live.spec |
| CAP-07 | 공통 검토 패널 | import LiveImport, live-review | ✅ | |
| SCR-01 | 이미지 보관 | features/screens, storage media, T10b | ✅ | |
| RCP-01 | 작업 공간 | features/receipts | ✅ | |
| RCP-02 | 사진 추가·영역 지정 | receipts | ✅ | |
| RCP-03 | 겹침 검사 후 이어붙이기 | vision planStitch | ✅ ⏳ | golden 일치. 실사진은 docs/07 PC #8 |
| RCP-04 | 결과 활용 | receipts | ✅ | |
| EXT-01 | 설치·실행 | apps/extension | ⏳ | 실제 인벤 페이지 확인 대기(docs/07 PC #7) |
| EXT-02 | 추가 필터 | extension engine | ⏳ | fixture 테스트 32개 |
| EXT-03 | 결과 표시 | extension content | ⏳ | |
| DOM-01 | 적성 등급 | domain/grades | ✅ | |
| DOM-02 | 인자로 적성 올리기 | domain/grades | ✅ | |
| DOM-03 | 거리 구분 | domain/race | ✅ | |
| DOM-04 | 적인자 종류 | domain/grades | ✅ | |
| DOM-05 | 가계도 기본 검증 | domain/lineage | ✅ | |
| DOM-06 | 스킬 조건 판정 | domain/conditions | ✅ | |
| DOM-07 | 보유 판정 | collection ownership | ✅ | |
| DOM-08 | 서버 기준(한국) | data/server-date, kr-jp-offset, domain/kr-release, 설정 > 한국 서버 일정 보정 | ✅ | T01 후속: 날짜 쌍 1~3개로 격차 모델 보정(저장·백업·초기화), 보유·덱 출시 판정과 미래시 일정에 바로 반영, '예상' 배지 툴팁에 근거(기본 모델/사용자 보정) |
| DOM-09 | 목표 모델 | domain/goal, features/goal | ✅ | |

## 가계도·덱·목표·공략·스킬

| ID | 이름 | 구현 위치 | 상태 | 메모 |
|---|---|---|---|---|
| PLN-01 | 기본 입력 | planner/Advanced, model | ✅ | |
| PLN-02 | 반드시 포함할 계승기 | planner/Advanced | ✅ | 칩 옆에 의상 초상화(미보유는 흐리게)와 보유/대여 필요 배지(#69) |
| PLN-03 | 대여 인자 등록·위치 고정 | planner/RentalDialog, store | ✅ | |
| PLN-04 | 자동 가계도 생성 | planner/Results, domain/lineage-search, workers/planner | ✅ | 결과는 이력 1칸(T09 결정) |
| PLN-05 | 기본 상성 계산 | domain/affinity | ✅ | 골든 일치 |
| PLN-06 | 트리 워크스페이스 | planner/Tree | ✅ | 줌·대응표·상세표는 제외(T09 결정). "처음으로"(화면을 연 때로 복귀, 되돌리기 가능, #69) |
| PLN-07 | 노드 카드 | planner/Tree | ✅ | 카드에 시작 보정 요약(필요/현재/부족, 도달 불가)·깊이 3 이상 준비 안내(#69) |
| PLN-08 | 위치 조건 모드 | planner/NodeDrawer, domain/lineage | ✅ | |
| PLN-09 | 캐릭터 선택 / 칸 이동 | planner/NodeDrawer, Tree | ✅ | |
| PLN-10 | 노드 상세·고정 설정 | planner/NodeDrawer | ✅ | 이 육성의 대여·등록 대여 원본(#69) |
| PLN-11 | 한 칸 추천 | planner/RecommendDialog | ✅ | |
| PLN-12 | 저장·출력 | planner/ImageDialog, image, SlotsDialog | ✅ | 임시 스톡·대응표·레거시 동기화 제외(T09 결정) |
| PLN-13 | 대회 공략 프리셋(가계도) | guides → goal.setActive | ➖ | T09 결정: 공략에서 목표로 연결 |
| PLN-14 | 기본 상성 패널 | planner/Tree 배지+"상성 근거" 펼침 | ✅ | 상성을 계승 확률에 반영(#28). 7항 근거·산식·출처 링크는 펼침으로(#69) |
| PLN-15 | 레거시 7칸 플래너 | — | ➖ | 명세상 삭제 |
| DECK-01 | 공략 주자 프리셋 | guides | ➖ | T07 결정 8: GDE·goal.setActive로 이동 |
| DECK-02 | 공략 기본값 패널 | guides/GuideDrawer | ➖ | T07 결정 8 |
| DECK-03 | 대회와 주자 설정 | goal/GoalEditor | ➖ | T07 결정 8: 목표로 이동 |
| DECK-04 | 직접 입력 대회 | goal/GoalEditor(custom) | ➖ | 목표로 이동 |
| DECK-05 | 본육성 덱 | deck/MainTab, domain/deck `routeDelta` | ✅ | T07 결정 18: 획득 가능 스킬 드로어, 공략 편성 비교(증감·미보유)·"이 편성 적용"(되돌리기), 유형/등급/보유 필터 |
| DECK-06 | 인자작 덱 추천 | domain/deck, deck/FactorTab | ✅ | |
| DECK-07 | 필수 스킬 확보 상세 | deck/FactorTab, domain/deck `requiredStatusOf` | ✅ | T07 결정 16: 필수마다 대회 금지·조건 불일치·고유·상위·덱 상태(경로 미확인은 단정 안 함) |
| DECK-08 | 카드별 추천 근거 | deck/SlotDrawer | ✅ | |
| DECK-09 | 추가 후보 카드 | deck/FactorTab | ✅ | |
| DECK-10 | 인자 비교 | deck/CompareTab | ✅ | T07 결정 17: 범위 추천 후보·모든 스킬·필수(충돌 포함)·별도 경로 |
| DECK-11 | 선행 개정 공략 오버레이 | guides 데이터 | ➖ | T07 결정 8, T08: 공략 데이터로 일반화 |
| DECK-12 | 서포트 성능 DB 비교 | deck/PerfTab | ✅ | |
| DECK-13 | 상세 다이얼로그화 | deck/SlotDrawer | ✅ | |
| GOAL-01 | 목표 설정 | goal/GoalEditor·RunnerPicker, GoalChip | ✅ | 최종 주자 선택(#52)·보유 주자 추천(#57). `runnerCardId`가 들어가 본육성 주자 스킬·공략 [덱 설계]·가계도 주자 대체값이 동작(2026-12-11 재점검) |
| GOAL-02 | 코스 분석 | domain/goal, GoalPage | ✅ | |
| GOAL-03 | 스킬 우선순위 | domain/goal, WhyDrawer | ✅ | |
| GOAL-04 | 균형 규칙 | domain/goal, BalanceEditor | ✅ | |
| GOAL-05 | 공유·설명 | WhyDrawer 등 | ✅ | |
| GOAL-06 | 온존 계산 | features/stamina(StaminaPage, store), domain/goal/stamina, intent `stamina.open` | ✅ | #51·#56·#60. 명세 항목 전부 구현, 계산기 6건 대조(T06 결정). 문구·주석 정리는 아래 "새 기능 대조" |
| GDE-01 | 공략 목록 | guides/GuidesPage | ✅ | |
| GDE-02 | 공략 상세 | guides/GuideDrawer | ✅ | |
| GDE-03 | 주자 프로필 전환 | guides/actions, deck/actions | ✅ | 목표 전환으로 대체. 덱이 비면 첫 본육성 프리셋 적용(미보유는 첫 장만 대여 칸): `deck.designFor`의 `mainDeck` 제안(T08 후속) |
| GDE-04 | 시나리오 기믹 공략 | guides(ScenarioTab·GimmickEditor·selectors·store), domain/guides(gimmicks), data `guides/scenario-gimmicks.json` | ✅ | 형식·판정·탭·사용자 편집(#112)·기본 기믹 데이터 27개(#122: 개선문·그랜드 라이브·그랜드 마스터즈는 인벤, 무인도·메카·대풍식제·트윙클 레전드는 GameTora, 항목마다 원문 링크). 메모: JP 이벤트명 4개는 이유에 원문과 '한국명 확인 필요'를 적어 둠(「それぞれの食」「“私の”レースのこと」「4.1 研究レポートの配布」「トレセンのススメ」). 아오하루·클라이맥스·U.A.F.는 고를 것이 없어 비움 |
| SKL-01 | 대회·주자 설정 | skills/RacePanel | ✅ | |
| SKL-02 | 스킬 목록 | skills/SkillsPage, domain/conditions | ✅ | |
| SKL-03 | 북마크 / 필수 지정 | skills/store, marks | ✅ | 목표별 분리: 필수 = 목표의 adjustments.required(intent `goal.setSkillRequired`), 북마크 = 목표별(copy-on-write). 목표 없으면 기본 세트 — T05 후속 |
| SKL-04 | 스킬 상세 | skills/SkillDrawer | ✅ | 재발동 간격(`SkillDetail.groups[].cooldown`, 거리 보정)·출처 링크(데이터 출처, 금지 시 공식 안내) — T05 후속 |
| SKL-05 | 인자 도감 | skills/FactorsTab | ✅ | |

## 인자 평가·스킬 구입·미래시·육성 도우미

| ID | 이름 | 구현 위치 | 상태 | 메모 |
|---|---|---|---|---|
| FAC-01 | 개체 등록 진입 | features/factors(FactorsPage, legacy-import) | ✅ | 인자 도감은 스킬 탭 `#/skills/factors`(T12 결정) |
| FAC-02 | 편집기: 사진 | factors/FactorEditor, image-io | ✅ | 인식 전 필수 체크 삭제(T12 결정) |
| FAC-03 | 사진 인식(OCR) | factors/recognize, workers/ocr | ⏳ | 합성 fixture 정확도만. 실기기 확인 대기(docs/07 PC #8) |
| FAC-04 | 텍스트로 추가 | FactorEditor, domain/factors/parse | ✅ | |
| FAC-05 | 인자 영수증 뷰 | FactorGrid, view | ✅ | |
| FAC-06 | 확인 절차 | FactorEditor | ✅ | |
| FAC-07 | 임시 저장 | factors/actions(saveDraft) | ✅ | |
| FAC-08 | 평가 기준 | CriteriaDialog, domain/factors/evaluate | ✅ | 대회·각질·마장은 목표로 이관(변경상자) |
| FAC-09 | 결과 표·비교 | FactorsPage 표(요약·분류별 보기), CompareDrawer | ✅ | 분류별 보기에서 11분류 열("N종 S★" + 별 미확인), 요약 보기에 히든 열, 마장 판정 "유효 a · 제외 b · 확인 c", 통과만 + shown/all개체(T12 후속) |
| FAC-10 | 평가 데이터 JSON | factorsBackupSlice, legacy-import | ✅ | 저장은 ZIP, 현행 JSON은 가져오기만(T12 결정) |
| SPB-01 | 기준 설정 | SkillBudgetPage | ✅ | 대회·각질은 목표로(변경상자) |
| SPB-02 | 구입 화면 OCR | ImportDrawer, domain/budget/parse | ⏳ | 합성 글자로만 시험. 실기기 확인 대기(docs/07) |
| SPB-03 | 목록 편집 | SkillBudgetPage, RowDrawer | ✅ | |
| SPB-04 | 비용 계산 | domain/budget/cost | ✅ | |
| SPB-05 | 포인트 배분 | domain/budget/optimize | ✅ | MCKP 골든 일치 |
| SPB-06 | 저장 | store skill-budget.state | ✅ | |
| SPB-07 | 초기화 | resetState | ✅ | |
| SPB-08 | 구입장 백업 | model toBackupJson/parseBackup | ✅ | ZIP 백업에도 포함 |
| FUT-01 | 현재 상태 입력 | future/StateDrawer | ✅ | |
| FUT-02 | 수입원 데이터 | domain/income, data/future, 오버라이드 | ✅ | PVP는 분류(`INCOME_CATEGORY_GROUP`), T14 결정 20 |
| FUT-03 | 픽업 일정 | future/PlanTab, build-data banner-map | ✅ | 대상 카드 이미지·메모, T14 결정 21 |
| FUT-03b | 이벤트 미래시 | EventsTab, collect future-news | ✅ | |
| FUT-04 | 가챠 계획 | PlanTab | ✅ | 카드 대신 표 행(UI 재설계) |
| FUT-05 | 기간 수입 | IncomeTab | ✅ | |
| FUT-06 | 가챠 기대값 | OddsTab, domain/gacha | ✅ | |
| FUT-07 | 시나리오 비교 | ScenarioTab | ✅ | |
| FUT-08 | 저장·내보내기 | future csv, backup slice | ✅ | 시트 CSV 가져오기는 파이프라인(T14 결정) |
| TRN-01 | 세션 시작 | training/DeckDialog·sources, deck·planner selectors, capture/recognizers/training | ⏳ | 덱(본육성·인자작)·가계도 육성 단계에서 불러오기 완료(T15 후속, deck·planner 공개 selector 추가). 자동 인식은 실기기 대기(docs/07) 시작 화면 판별은 실기기 탐침 색 필요(진단 줄 추가, 107). |
| TRN-02 | 진행 상황 | domain/training, TrainingPage | ⏳ | 합성 정확도만. 실기기(APK 106 태블릿) 결과 반영: "데뷔 이전" 시기·못 읽은 HUD도 스탯 표시, 체력 글자 우선(T15 후속). 재확인 대기(docs/07) 107 반영: 남은 턴(평가회 칸 구분)·체력 글자·의욕 '최상'. 108 반영: 새 육성이면 새 세션, 스탯 자릿수 손실 거름, 의욕 양호. 109 반영: 가짜 새 육성 막기(두 근거·연속·되돌리기), 스킬 Pt 오독 거름. |
| TRN-03 | 스킬 힌트 추적 | TrainingPage 힌트, skillBudget.importCandidates, domain/budget autoCost | ⏳ | 실기기 확인 대기. 이벤트 결과 대화창 "힌트 Lv UP"도 읽음(T15 후속). 스킬·힌트 화면 판별은 실기기 프레임 필요. 힌트 표 필요 Pt를 domain/budget(`autoCost`·`hintCost`) 한 곳으로 합침(T15 후속): 구입장과 같은 입력이면 같은 SP(단위 테스트, 상태 할인 0·4·10) 107 반영: 같은 결과 창 중복 힌트 한 번. 108 반영: 선택지 있던 이벤트의 결과 창 힌트도 읽음. |
| TRN-04 | 서포트 이벤트 잔여 | domain/training/events, T01b 데이터 | ⏳ | 선택지 단추를 밝은 띠로 찾음(태블릿 choices=0 수정, T15 후속). 덱 미설정 시 전체 제목 대조는 후속. 실기기 재확인 대기(docs/07) 107 반영: 덱이 비어도 공통 대조, 제목 색인으로 덱 밖 카드 이벤트 대조. |
| TRN-05 | 표시 방식 | apps/desktop overlay, training/Overlay | ⏳ | 실기기 확인 대기(docs/07 PC #6) |
| TRN-06 | 육성 기록 연결 | 기록 탭, factors.addIndividual | ✅ | |
| TRN-07 | 안드로이드 | apps/android(OverlayController, bubble), 설정 > 폰 | ⏳ | 자동 접힘(시간)·알림 방식(자동 펼침/배지만/진동) 설정 추가(T19 후속). 실기기 대기 |
| TRN-08 | 기믹 시점 공략 표시 | training/Gimmicks·state gimmickNow, guides scenarioGimmicks | ⏳ | 턴 기준 구현(T15): 덱 시나리오 + HUD 턴, 패널·오버레이·버블 카드, 숨긴 선택 제외. 화면 기준은 fixture 대기. 기본 기믹 데이터는 출처 대기 |
| TRN-09 | 덱 카드·인자별 스킬 보기 | training/DeckSkills·Overlay, domain/training deck-skills, planner selector parentIndividuals | ⏳ | 덱 줄(육성마·서포트·부모)·칸별 스킬(힌트 Lv·획득 체크·목표 등급)·부모 인자 연결(인자 평가 개체 선택·가계도 연결, 자동 추정 없음) 구현(T15). 습득 화면의 '획득' 인식은 실기기 프레임 대기 |
| TRN-10 | 처음 보는 이벤트 기록 | training/MyEvents·store training.myEvents, domain/training my-events, 버블 [이 이벤트 저장](#127) | ⏳ | 앱 창 저장·대조(데이터 → 내 기록)·'내 기록'·'데이터에 있음'·목록(검색·고치기·삭제)·백업(T15 #126), 버블 패널 [이 이벤트 저장] → 앱 저장 대화상자(T19 #127). 실제 '못 찾음' 이벤트 화면은 실기기 대기 |

## 화면에 일본어 원문·숫자 id가 보이는 곳

T09 조사(총괄 전달): 스킬 2,220개 중 한국어 이름이 없는 것 — 자리표시자 225개, 일본어 이름 그대로 164개. 우선 8개: 계승 91101411, 911161, 911271, 91101351(黄金を訪ねて) / 흰 204892, 204452, 204442, 204012(力業). 이름 보강은 출처(인벤 등)로 확인된 것만 넣는 별도 데이터 PR로 한다.

| 위치 | 보이는 것 | 비고 |
|---|---|---|
| `skills/src/SkillDrawer.tsx` 설명 | 스킬 설명 일본어(상세 설명 680개에 가나, 그중 약 505개는 이름은 한국어인 스킬) | **기본 상태에서 보이는 것 중 가장 큼.** 설명 한국어 데이터 필요 |
| `data/src/catalog-view.ts` `name ?? nameJa`, `title ?? titleJa` | 카드 의상명 26·서포트 칭호 37·이름 5·캐릭터 1 | 모두 미출시라 '미출시 포함'을 켰을 때만. 덱·가계도·그림 저장(`planner/src/image.ts`)·Picker로 번짐 |
| 명칭 미확인 스킬 이름(배지 없음) | `planner/src/Advanced.tsx`·`data.ts`(계승기 30개), `deck/src/FactorTab.tsx`·`CompareTab.tsx`·`SlotDrawer.tsx`, `skills/src/SkillDrawer.tsx`(계열)·`FactorsTab.tsx`, `goal/src/GoalPage.tsx`(미확인 포함·필수일 때), `skill-budget/src/SkillBudgetPage.tsx`(스킬 추가 선택지·표, 구입 가능 226개), `training/src/TrainingPage.tsx`(스킬 선택) | 스킬 도감 목록은 켰을 때만 '명칭 미확인' 배지와 함께(명세대로) |
| 이름 조회 실패 시 `?? id` | planner(Advanced·data·RecommendDialog alt), deck(SlotDrawer·FactorTab·CompareTab·PerfTab·MainTab alt), guides(model 대회 이름·GuideDrawer), skills(SkillDrawer·FactorsTab·model `스킬 ${id}`), import(LiveImport) | 데이터가 맞으면 보이지 않는 대체값. 공용 "이름 없음" 표기로 바꾸는 후속 |
| `domain/src/skills/describe.ts` | 사전에 없는 조건 키·값 원문 | 조건 문장 안 |
| `skills/src/RacePanel.tsx` 직접 입력 대회 | 경기장을 숫자 id로 입력 | 목표 편집기는 이름 선택지. 스킬 탭 임시 선택만 해당 |
| `future/src/EventsTab.tsx`·`PlanTab.tsx` | 이벤트 이름 39/176·요약 48건, 픽업 이름 7/96에 일본어 | 일본 공지 원문(`nameJa`는 `lang="ja"`로 의도 표시). 번역 데이터 후속 |
| `skill-budget/src/messages.ts` reasonText | 모르는 이유 코드 원문 | 대체값 |
| 의도된 id 표시 | `skills/src/messages.ts` `#id`(SKL-02), `planner/src/Results.tsx` `#칸번호` | 명세대로 |

## 후속 작업(재점검 2026-12-11, main 2160a6d)

해결: **GOAL-01**(#52 주자 선택, #57 보유 주자 추천), **PLN-02·06·07·10·14**(#69). 일부 개선: DECK-05(#52), PLN-14(#28). 나머지 18개는 코드가 그대로다.
크기: S = 한 화면·하루 안, M = 여러 파일·스키마 조금, L = 새 흐름·여러 작업에 걸침. 담당은 총괄이 배정한다(제안).

| ID | 담당(제안) | 남은 일 | 크기 |
|---|---|---|---|
| APP-05 | T00 | ✅ 해결(T00 후속): ui `StepDialog` + shell `Tour`. 첫 실행 여부는 store `shell.onboarding`(판 번호), 문구는 `tour-messages.ts`. e2e `e2e/web/tour.spec.ts`(데스크톱 폭·폰) | L |
| APP-07 | T12 | ✅ 해결(T12 후속): 인자 평가 목록에서 붙여넣으면 새 개체 편집기를 열고 이미지를 넘긴다 | S |
| COL-05 | T02(+T00) | ✅ 해결(T02 후속, #70): `cardAliases(id)`·`CARD_ALIASES`를 collection selectors로 공개하고 목표·가계도·육성 Picker keywords에 넣었다 | S |
| DOM-08 | T01(+T14) | ✅ 해결(T01 후속): 설정 > 한국 서버 일정 보정(날짜 쌍 입력·저장·백업·초기화), 보유·덱 출시 판정·미래시 일정 연결 | L |
| PLN-02 | T09 | 해결(#69) ~~필수 계승기 칩에 의상 초상화·보유/대여 필요 표시~~ | S |
| PLN-06 | T09 | 해결(#69) ~~"처음 입력으로 복귀"~~ | S |
| PLN-07 | T09 | 해결(#69) ~~노드 카드에 시작 보정 요약·준비 안내(`seedAdvice` 연결)~~ | S |
| PLN-10 | T09 | 해결(#69) ~~노드 상세에 이 육성의 대여·대여 원본~~ | S |
| PLN-14 | T09 | 해결(#69) ~~상성 7항 근거·산식·출처 링크~~ | S |
| ~~DECK-05~~ | T07 | ~~획득 가능 스킬 목록, 공략 편성 비교(증감·미보유)·"이 편성 적용", 유형/등급/보유 필터~~ 완료(T07 결정 18) | L |
| ~~DECK-07~~ | T07 | ~~대회 금지·조건 불일치·고유/상위 상태를 따로 표시~~ 완료(T07 결정 16) | S |
| ~~DECK-10~~ | T07 | ~~비교 범위 "필수(충돌 포함)"·"별도 획득 경로"~~ 완료(T07 결정 17) | M |
| GDE-03 | T08(+T07) | 덱이 비면 첫 본육성 프리셋 적용(미보유는 첫 장만 대여 칸) — ✅ 반영(`deck.designFor` mainDeck) | S |
| SKL-03 | T05(+T06) | 북마크·필수를 주자·목표별로 분리 | L (처리: T05 후속) |
| SKL-04 | T05(+T01) | 재발동 간격(스키마 추가)·출처 링크 | M (처리: T05 후속) |
| FAC-09 | T12 | ✅ 해결(T12 후속): 11분류·히든 열, 마장 유효/제외/확인 집계, 통과 개체만 보기 | M |
| ~~FUT-02~~ | T14(+T01) | ✅ 완료(T14 후속 4): PVP 수입원 분류(스키마·데이터·라벨). T14 결정 20 | S |
| ~~FUT-03~~ | T14 | ✅ 완료(T14 후속 4): 픽업 대상 카드 이미지·메모(`note`) 표시. T14 결정 21 | S |
| ~~TRN-01~~ | T15(+T07·T09) | ✅ 완료(T15 후속): `deckSelection`·`plannerTrainings` selector, 육성 시작 [불러오기]. 자동 인식은 실기기 대기 | M |
| ~~TRN-07~~ | T19 | ✅ 완료(T19 후속, #73): 버블 자동 접힘(시간 설정)·알림 방식(자동 펼침/배지만/진동). 실기기 대기 | M |

## 새 화면·폰 폭 점검(2026-12-15, main d8ece0d)

TRN-10 '내 이벤트 기록' 목록(육성 도우미 > 내 이벤트 탭·빈 화면 아래)과 저장·고치기 대화상자를 빌드본에서 데스크톱(1280)·폰(Pixel 7, Android WebView 폭) × 라이트·다크로 axe 검사하고 키보드로 열고 닫았다.

| 화면 | axe | 키보드 | 문구(05 원칙) |
|---|---|---|---|
| 내 이벤트 기록 목록 | 위반 0(4가지) | 검색·[고치기]·[삭제] 순서대로 | 짧음. 개인정보 안내는 ⓘ |
| 저장·고치기 대화상자 | 위반 0(4가지) | 열면 제목 칸에 초점, ESC로 닫으면 [고치기]로 복귀 | 짧음. 대화상자 제목을 '고치기' → '이벤트 고치기'로 |

폰 폭(Pixel 7) 확인:
- **셸 상단의 목표 칩·검색 단추가 폰 폭에서 이름이 없었다**(axe button-name, critical, 모든 화면): 폰 레이아웃이 글자를 `display: none`으로 숨겨 아이콘만 남았다 → 글자를 화면에서만 숨기고(시각적 숨김) 스크린 리더 이름으로 남겼다(`packages/ui/src/styles/app-shell.css`).
- 고친 뒤 20개 화면 모두 폰 폭 라이트·다크 axe 위반 0. 회귀 방지로 `e2e/web/a11y.spec.ts`의 axe 검사를 폰 프로젝트에서도 돌게 했다(`@phone`).
- 전체 흐름(보유 등록 → 목표 → 덱 → 가계도 → 평가 → 구입장 → ZIP 백업 왕복)을 폰 폭에서도 돌게 했다(`e2e/web/full-flow.spec.ts` `@phone`). 통과.

백업 왕복: 내 이벤트 기록(`training.myEvents`)도 ZIP으로 지운 뒤 되살아나는 것을 `features/training/src/state.test.ts`에 더했다.

## 새 화면 점검(2026-12-13, main c825fbe)

대상: 공략 > 시나리오 탭·기믹 편집기(GimmickEditor, GDE-04), 육성 도우미 덱 줄·스킬 보기(DeckSkills, TRN-09), 기믹 카드(TRN-08). 빌드본을 라이트·다크로 띄워 axe-core로 검사하고 키보드로 열고 닫았다. 기믹 카드는 사용자 기믹(전체 턴)을 만들고 합성 육성 녹화(`fixtures/capture/synthetic-training.webm`)로 HUD 턴을 채워 띄웠다.

| 화면 | axe(라이트·다크) | 키보드 | 문구(05 원칙) |
|---|---|---|---|
| 시나리오 탭(빈 상태·카드 목록) | 위반 0 | 탭·선택·[기믹 추가]·카드의 [고치기] 순서대로 | 짧음. 이유는 ⓘ 툴팁 |
| 기믹 편집기(새로·고치기) | 위반 0 (고친 뒤) | 열면 이름 칸에 초점, Tab이 칸 순서대로, ESC로 닫으면 [고치기]로 초점 복귀 | 짧음. 빈 추천 칸은 저장 때 빠짐 |
| 덱 줄·스킬 보기 대화상자 | 위반 0 | Enter로 열고 ESC로 닫으면 그 카드로 초점 복귀 | 짧음. 획득 설명은 ⓘ |
| 기믹 카드 | 위반 0 (고친 뒤) | — (읽기 전용, 원문 링크만) | 기믹 이름·시점·추천 선택·ⓘ 이유 |

T18에서 고친 것(작은 것):
- **Drawer가 `<aside role="dialog">`**였다(axe aria-allowed-role, 모든 드로어 공통) → `<div role="dialog">`(`packages/ui/src/components/Drawer.tsx`).
- 육성 도우미 진행 표·기록 표의 **빈 열 제목**(axe empty-table-header) → 스크린 리더용 "고치기"·"삭제".
- 덱 설정에서 **부모 1번과 서포트 1번이 같은 이름**("1번: 고르기")이었다 → "부모 1번: 고르기"·"서포트 1번: 고르기". 덱 줄의 빈 칸 이름도 "부모 1번"·"서포트 2번"으로.
- 회귀 방지: `e2e/web/a11y.spec.ts` 경로에 `guides/scenario`를 더했다.

남은 것(작음, 담당 제안): 저장 토스트가 기믹 편집기 아래쪽 버튼 줄을 잠깐 가린다(T00 토스트 위치, S).

백업 왕복: `guides.gimmickEdits`(공략 영역)와 육성 세션 기록(`training.sessions`, 획득 체크 `set-acquired`·부모 인자 연결 `link-parent` 포함)이 ZIP 백업에 들어가고 되살아나는 것을 단위 테스트로 확인했다(`features/guides/src/backup.test.ts` 새로, `features/training/src/state.test.ts` 백업 테스트에 지운 뒤 복원·`acquired`·`parentLinks` 확인 추가).

## 새 기능 대조(2026-12-11, main 2160a6d)

### GOAL-06 온존 계산(#51·#56·#60)

명세(`docs/01` GOAL-06)의 입력·시뮬레이션·판정 배지 4종·온존 라인 차이·도달도 막대·라스트 스퍼트·스태미나 승부·전력 스퍼트·극한 모드·목표에서 열기(`stamina.open { fromGoal }`)·목표 값 넣기·출처 표기가 모두 구현되어 있다. 맞지 않는 곳은 문구뿐이다.

| # | 내용 | 담당 | 크기 |
|---|---|---|---|
| G1 | 코드 주석이 이 기능을 GOAL-05라고 부른다(GOAL-05는 목표 프로필 공유·설명): `domain/src/goal/stamina.ts` 머리·`:337`, `features/stamina/src/index.ts:10`, `features/stamina/src/store.ts:10`, `schema/intents.ts:85`(주석만, 계약 변화 없음) → GOAL-06. ✅ 고침(T06 후속 PR) | T06 | S |
| G2 | 1200 초과분 절반은 코드가 **모든 스탯**에 적용한다(게임 규칙). 명세·도움말(`stamina/messages.ts`)은 스태미나만 말한다 → 명세 문구를 "표시 스탯(1200 초과분 절반)"으로. 메뉴 위치(도구, `#/stamina`)·'여유 있음' 기준(라인의 2% 이상) 한 줄 추가(선택). ✅ 고침(T06 후속 PR): 명세·메뉴 위치·기준 한 줄, 도움말은 스탯 묶음 아이콘에 '어느 스탯이든', 계산기 표시와 다른 점은 T06 결정 기록 | T06 | S |

### 미래시 패키지 일정·보상(#59, FUT-01·03b·04·05·07 ▶ 상자)

보유 재화 줄, 패키지 구매 일정(기간·횟수, 옛 구매 여부 마이그레이션), 패키지 데이터(`future/income.json` `packages` 5종), 일정 보상 아이콘·'랭크 기준'·'보상 미확인', 픽업 상세 '이 픽업 전 수입', 기간 수입·시나리오 비교 연동이 ▶ 상자대로 구현되어 있다.

| # | 내용 | 담당 | 크기 |
|---|---|---|---|
| F1 | 데일리 쥬얼팩 일정의 시작일을 비우면 30일 주기 기준일이 조회 구간 시작(`domain/src/income/index.ts`의 `addDays(range.from, 1)`)이 되어, 계획 화면과 기간 수입 탭에서 지급일·합계가 어긋날 수 있다 → 시작일 필수 또는 기준일 고정. ✅ 기준일 고정(T14 결정 19) | T14 | S |
| F2 | `eventReward`(`future/src/model.ts`)가 수입 항목의 구매 조건(`conditionMet`)을 보지 않는다. 지금 데이터에는 조건부 항목이 이벤트에 연결된 것이 0건이라 잠재 문제. ✅ 조건 확인 + 테스트 | T14 | S |
| F3 | 구매 일정 줄은 고칠 수 없고 지우고 다시 넣어야 한다(명세 위반 아님, 선택). ✅ 줄을 눌러 고침 | T14 | S |
| F4 | `docs/01` 정리: FUT-01 원래 항목(트레이닝 패스 없음/일반/프리미엄, 구매 여부·구매일), FUT-02 `condition` 설명, FUT-05 "구매 여부", FUT-07 문구를 "구매 일정" 기준으로. 데일리 쥬얼팩이 반복 규칙이 아니라 패키지가 된 것(T14 결정 16)도 반영. 코드는 ▶ 상자대로 '없음' 없이 프리미엄 아니면 일반. ✅ | T14 | S |

⏳ 항목 중 코드도 남은 것: CAP-03 "보유에 없던 N종" 요약(T04, S), CAP-04 서포트 상세 카드명 OCR 교차 확인(T04, L).

데이터(별도 데이터 PR, 출처 확인된 것만): 스킬 한국어 이름(우선 8개)·설명, 미래시 일본어 이름.

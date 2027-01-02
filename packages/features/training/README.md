# @uma/feature-training — 육성 도우미(T15, TRN-01~06)

육성 중 게임 화면을 **보기만** 하며 진행(턴·스탯·Pt·의욕), 스킬 힌트 Lv, 카드별 남은 이벤트, 이벤트 선택지 결과를 보여 준다. 입력 자동화·메모리 접근 없음, 프레임은 전송하지 않고, 사용자가 실시간 줄의 [지금 화면 저장]을 눌렀을 때만 한 장을 보관함에 넣는다(기록에는 읽은 글자·숫자만).

## 구조

| 파일                                                                                                  | 내용                                                                                                                     |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `state.ts`                                                                                            | 세션 기록(log) 시그널, 화면 인식 파이프라인(`registerTrainingRecognizers`), 사용자 수정                                  |
| `overlay-state.ts`                                                                                    | 오버레이 창 상태와 내용 보내기, 덱 줄·지금 기믹 파생 값                                                                  |
| `data.ts`                                                                                             | 도감·스킬 사전·덱 이벤트 대조표(`client.trainingEvents`만 사용, 출처 표기 포함)                                          |
| `model.ts`                                                                                            | 순수 계산: 선택지 문장, 이름·숫자 표시, 기록 요약·같은 덱, 기믹 카드, 진단 줄                                            |
| `deck-view.ts`, `overlay-model.ts`                                                                    | 순수 계산: 덱 칸 9개와 칸마다의 스킬, `OverlaySnapshot`(오버레이·안드로이드 버블 공용)                                   |
| `store.ts`                                                                                            | `training.sessions`(keyed: log + summary), `training.settings`(지금 세션·클릭 통과), `training.myEvents`(내 이벤트)      |
| `TrainingPage.tsx`                                                                                    | 화면 틀: 연결·탭 전환·대화상자. 위쪽은 `LiveBar.tsx`·`SessionHeader.tsx`(`DeckSkills.tsx`), 창 고르기 `SourcePicker.tsx` |
| `ProgressTab.tsx`, `HintsTab.tsx`, `EventsTab.tsx`, `HelperTab.tsx`, `RecordsTab.tsx`, `MyEvents.tsx` | 탭: 진행(그래프·타임라인·목표 비중)·힌트·남은 이벤트·이벤트 선택지·기록·내 이벤트                                        |
| `Review.tsx`, `DeckDialog.tsx`, `MyEventDialog.tsx`                                                   | 확인 필요 목록과 이벤트·스킬 고르기, 덱 고치기(`sources.ts`로 불러오기), 내 이벤트 저장                                  |
| `Overlay.tsx`, `overlay-entry.tsx`                                                                    | 오버레이 창(`@uma/feature-training/overlay`, 데스크톱 `overlay.html`이 mount)                                            |

- 상태는 언제나 `replay(log, 대조표)`(이벤트 소싱, `@uma/domain/training`). 인식이 틀리면 기록에 `reject`·`assign-*`·`set-*`를 더해 고친다.
- 읽히는 intent: `training.getBudgetSnapshot`(B19, 읽기 전용). 구입장이 지금 Pt의 상태, 확인한 힌트, 배운 스킬을 읽는다(`budget-snapshot.ts`, 번호는 `state.ts`의 `budgetSnapshotNow`).
- 보내는 intent: `skillBudget.importCandidates({ hints, points, mode: 'merge', open })`(T13, 육성 중 [추천 받기]는 open:false + `budgetPlan` 표시), `factors.addIndividual({ factors, source: 'training' })`(T12). 처리기가 없으면 버튼을 숨긴다.
- 추천 행동(TRN-13)은 `advice/`: `advice-state.ts`(언제 보일지), `view.ts`(문구), `AdviceCard.tsx`(앱·오버레이 공용), `menu-reads.ts`(이번 턴에 눌러 본 훈련)·`CompareTable.tsx`(훈련 비교). 규칙은 `@uma/domain/training-advice`. 배지·알림에는 쓰지 않는다.
- AI에게 물어보기(TRN-17)는 `ask/`: `ask-state.ts`(언제 보내고 버리는지. 요청은 여기의 `askAi`에서만 나간다), `view.ts`(표시용 값), `AskAi.tsx`(앱·오버레이 공용 단추와 답), `AiSettings.tsx`(제공자·동의·키·모델, 앱 창에만). 보낼 글과 답 확인은 `@uma/domain/training-ai`, 보내기와 키는 `Platform.ai`. 저장: `training.ai`(제공자·모델, 백업에 넣음), `training.aiDevice`(동의·쓴 토큰 수, 백업에 넣지 않음). 키는 저장소에 없다.
- UMA ASSIST(B18)는 `SkydiveAssistCard.tsx`(진행 탭의 접힌 줄, 누를 때만 복사)와 `skydive-assist.ts`(값 모으기). 나가는 글은 `@uma/domain/training`의 `assistSummary`가 고른 것이 전부다. 떼려면 이 둘과 `ProgressTab.tsx`의 한 줄, `messages.ts`의 `assist`를 지운다.
- 스킬 화면의 스킬 Pt(B13)는 `learned-pt.ts`가 산 뒤의 값만 가려내고, `state.ts`가 마지막 육성 화면의 기록에 적는다. 고르기만 한 값은 적지 않는다. 사지 않았어도 이 육성마의 화면에 들어와 고르기 전에 읽은 값이 기록보다 크면 적는다(결승의 보상, D503). 적은 뒤에 남의 스킬 화면인 것을 알면 `skill-owner.ts`가 되돌린다.
- 못 받은 힌트(TRN-14)는 `overlay-state.ts`의 `missingNow` → `missing-view.ts`(표시용 값) → `MissingHints.tsx`(오버레이·버블). 규칙은 `@uma/domain/training`의 `missingHints`·`isFactorRun`. 떼려면 이 셋과 `OverlaySnapshot.missing`만 지우면 된다.
- 공개 selector(`./selectors`): `currentRun` — 하던 육성의 턴과 마지막으로 바뀐 때(`current-run.ts`가 저장소만 읽는다). 홈이 쓴다(T30).
- 읽는 selector: `activeGoalProfile`(목표 등급·스탯 비중), `activeGuideTargets`(공략의 목표 스탯), `budgetPlan`(T13 추천 구입).
- 덱·가계도에서 불러오기: `@uma/feature-deck/selectors`의 `deckSelection`, `@uma/feature-planner/selectors`의 `plannerTrainings`를 읽어 `sources.ts`가 육성 덱으로 바꾼다(빈 칸은 덮어쓰지 않음).

캡처: `docs/*.png`(라이트·다크, 합성 육성 영상을 웹판에 넣어 인식한 결과. 오버레이는 데스크톱 렌더러 빌드).

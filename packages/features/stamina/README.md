# @uma/feature-stamina — 온존 계산 (GOAL-06)

코스·각질·스탯·적성·컨디션·회복·디버프로 한 레이스를 달려 보고, 지구력 온존을 피하는지와 끝까지 버티는지를 보여 준다. 메뉴는 도구, 경로는 `#/stamina`.

| 무엇                                                      | 파일                                                                                                              |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| FeatureModule(메뉴·store·백업·intent `stamina.open`·명령) | `src/index.ts`                                                                                                    |
| 입력 저장(`stamina.input` v1)                             | `src/store.ts`                                                                                                    |
| 폼 ↔ 계산 입력, 목표 값 채우기                            | `src/model.ts`, 테스트 `src/model.test.ts`                                                                        |
| 목표 값 채우기(자동·버튼·intent)                          | `src/useGoalFill.ts`                                                                                              |
| 화면                                                      | `src/StaminaPage.tsx`(불러오기·저장), `src/InputPanels.tsx`(입력), `src/ResultPanel.tsx`(결과), `src/stamina.css` |

- 계산은 `@uma/domain/goal`의 `simulateStamina`(순수 함수, 단위 테스트와 계산기 대조는 `packages/domain/src/goal/stamina.test.ts`).
- 목표는 `@uma/feature-goal/selectors`의 `activeGoalProfile`로만 읽는다. 목표 화면은 intent `stamina.open { fromGoal: true }`로 이 화면을 연다.
- 규칙·상수 출처와 대조표: `docs/tasks/T06-goal.md` 결정 기록 'GOAL-06'.

# @uma/feature-runners — 주자 점검 (RUN)

육성을 마친 주자를 현재 목표에 견줘 갖춘 것과 모자란 것을 보여 준다. 메뉴에는 없고 목표 화면의 [주자 점검]과 명령 팔레트로 연다. 경로는 `#/runners`.

| 무엇                                  | 파일                                                                    |
| ------------------------------------- | ----------------------------------------------------------------------- |
| FeatureModule(store·백업·명령)        | `src/index.ts`                                                          |
| 저장(`runners.state` v1)              | `src/store.ts`                                                          |
| 주자 고치기, 저장값 → 분석 입력(순수) | `src/model.ts`                                                          |
| 분석 결과 → 문구, 비교표(순수)        | `src/view.ts`                                                           |
| 글자 → 스킬(순수)                     | `src/recognize/skill-text.ts`                                           |
| 분석 호출, 목표 코스 읽기             | `src/state.ts`                                                          |
| 점검 화면                             | `src/RunnersPage.tsx`, `CheckList.tsx`, `NextSkills.tsx`, `Details.tsx` |
| 비교 화면                             | `src/CompareView.tsx`                                                   |
| 입력 드로어                           | `src/editor/`                                                           |

- 계산은 `@uma/domain/runner-analysis`에 있다. 이 패키지는 저장과 표시만 한다.
- 목표는 `@uma/feature-goal/selectors`, 공략 목표 스탯은 `@uma/feature-guides/selectors`로만 읽는다.
- 빠진 스킬은 intent `deck.designFor`로 넘긴다. 덱에 고정한 카드가 풀리므로 먼저 묻는다.
- 사진에서 읽은 값은 `review`에 열쇠(`stat:speed`, `apt:turf`, `skill:203781`)를 남기고, 확인하기 전에는 분석에 쓰지 않는다. 사진은 저장하지 않는다.

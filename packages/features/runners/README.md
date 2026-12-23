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
- 빠진 스킬은 intent `deck.wantSkills`로 덱의 챙길 스킬(DECK-14)에 더한다.
- 사진에서 읽은 값은 `review`에 열쇠(`stat:speed`, `apt:turf`, `skill:203781`)를 남기고, 확인하기 전에는 분석에 쓰지 않는다. 사진은 저장하지 않는다.

## 사진 읽기 (시험 중)

`src/recognize/`의 순수 함수와 `read-files.ts`(파일 → 픽셀 → OCR 엔진)로 나뉜다. 순수 부분은 `@uma/feature-runners/recognize`로 내보내 `tools/vision-check`가 잰다.

| 무엇                                | 파일            |
| ----------------------------------- | --------------- |
| 스탯 표 찾기, 스탯·적성 칸, 고른 탭 | `header.ts`     |
| 적성 글자                           | `letter.ts`     |
| 스킬 이름 줄 고르기                 | `name-lines.ts` |
| 글자 → 스킬                         | `skill-text.ts` |
| 사진 한 장                          | `photo.ts`      |
| 여러 장 합치기, 주자에 넣기         | `merge.ts`      |

정확도(2026-12-23, 폴드 실기기 캡처 4장. 모두 같은 주자의 **계승** 탭):

| 읽은 것                                    | 접은 화면 2장 | 펼친 화면 2장 |
| ------------------------------------------ | ------------- | ------------- |
| 스탯                                       | 10/10         | 10/10         |
| 적성(A·B·C·F만 나옴)                       | 20/20         | 20/20         |
| 목록의 스킬 이름(탭 색만 스킬로 바꿔 읽힘) | 15/15         | 6/9           |

- 틀리게 넣은 값은 없었다. 못 읽은 것은 비우거나 '비슷한 스킬'로 알린다.
- **스킬 탭의 실제 캡처로는 재지 않았다.** 위 이름 정확도는 같은 글꼴의 인자 목록으로 본 것이라 스킬 탭의 정확도가 아니다.
- 적성 S·D·E·G는 실제 화면이 없어 읽지 않고 비운다. 화면을 받으면 `letter.ts`의 `LETTERS`에 더한다.
- 안드로이드의 ML Kit으로는 재지 않았다. 스탯·적성은 OCR 엔진을 쓰지 않는다.

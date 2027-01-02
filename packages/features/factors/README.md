# @uma/feature-factors — 인자 평가 (FAC, T12)

메뉴 "육성 > 인자 평가"(`#/factors`, 편집기 `#/factors/<id>`·`#/factors/new`·임시 입력 `#/factors/draft`).

| 파일                                                                      | 역할                                                                                                                                                                      |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/store.ts`                                                            | store `factors.individuals`(keyed, `FactorIndividual`), `factors.prefs`(판정 기준·정렬·통과만·비교 선택), `factors.filters`(계승 전용만), `factors.draft`(임시 입력 하나) |
| `src/actions.ts`                                                          | 저장·삭제·임시 입력·사진 참조(retain/release)·`factors.addIndividual` 처리·시작 시 정리·BackupSlice                                                                       |
| `src/inherit-only.ts`                                                     | 계승 전용 표시(B12): store `factors.inheritOnly`(키 = 개체 id, 임시 입력은 `draft:<개체 id>`). 개체 레코드에는 없고 읽을 때 `inheritOnly`로 붙인다                        |
| `src/legacy-import.ts`                                                    | 현행 `인자평가-백업.json` 가져오기(새 id, 기존 뒤에 추가, 기준 덮어쓰기)                                                                                                  |
| `src/editor.ts`                                                           | 편집 규칙(인식 결과 반영, 텍스트 추가, 칩 수정, 모두 확인, 사진 분리) — 순수                                                                                              |
| `src/model.ts`                                                            | 판정·목표 점수·정렬 뷰모델 — 순수                                                                                                                                         |
| `src/selectors.ts`                                                        | 공개: `factorIndividuals { list, ready, byId, scored(profile), active }`                                                                                                  |
| `src/reroll/`                                                             | 재획득 비교(FAC-11, `#/factors/reroll`): store `factors.rerolls`, `factors.addRerollRound` 처리, 비교표와 회차 드로어                                                     |
| `src/raising.ts`                                                          | 키운 정보(FAC-12): store `factors.raisings`(키 = 개체 id), `factors.linkRaising` 처리(모르는 칸은 남긴다), 백업 조각                                                      |
| `src/photo-input.ts`                                                      | 인식할 사진 준비: 계승 상세 전체 화면이면 인자 목록만 자른다(D167). 본인과 부모를 나누는 규칙은 `src/recognize/detail.ts`                                                 |
| `src/origin/`                                                             | 흰 인자 출처와 겹침(FAC-12): 키운 정보 고르기, 출처 표시, 겹침 표. 덱 selector와 카드 데이터는 개체 화면에서만 읽는다                                                     |
| `src/recognize/`                                                          | 사진 인식(별 줄·금색 성분·카드 색·이름 이진화, 이름 칸을 쌓아 한 번에 OCR). `./recognize`로도 내보낸다(정확도 검증 `tools/vision-check` 전용)                             |
| `src/FactorsPage.tsx`, `ListHeader`·`columns`                             | 목록(목표 점수순·비교). 머리말(기준·백업·가져오기), 표의 열                                                                                                               |
| `src/FactorEditor.tsx`, `*Panel`, `ChipEditDialog`                        | 편집기: 저장·삭제와 배치. 사진·인자·점수 영역, 칩 수정                                                                                                                    |
| `src/editor-state.ts`, `use-photos.ts`, `use-recognize.ts`, `receipts.ts` | 편집기 훅과 동작: 편집 중인 값, 사진 넣기·자르기, 인식 진행, 영수증 왕복                                                                                                  |

- 계산은 `@uma/domain/factors`(사전·파싱·판정·목표 점수), 대회·각질은 현재 목표(`activeGoalProfile`). 능력치 비중은 목표에 맞는 공략의 목표 스탯(`domain/guides`의 `guideTargetsFor` + `client.guides(eventId)`, feature-guides는 import하지 않음), 없으면 코스 추정.
- 사진: 개체 `factors:<id>`, 임시 입력 `factors:draft`, 편집 중 새 사진 `factors:edit`. 개체를 지우거나 사진을 빼면 release한다.
- 영수증 왕복: `receipts.openWithImages`가 있을 때만 버튼이 보인다. 보내기 전 임시 입력에 저장하고, 결과 합성본을 임시 입력에 붙여 `#/factors/draft`로 돌아온다. 개체 이름이 있으면 `individualName`으로 함께 넘긴다(영수증 화면의 "평가 개체: {이름}").
- 인자 도감은 스킬 화면의 인자 탭(`#/skills/factors`, T05)을 쓴다.
- 정확도표: `docs/ocr-accuracy.md`(합성 fixture). 화면 캡처: `docs/*.png`.

# @uma/feature-skills — 스킬 도감·조건 판정 (SKL, T05)

메뉴 "계획 > 스킬"(`#/skills`, 인자 탭 `#/skills/factors`).

| 파일                                                                       | 역할                                                                                                                                                |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/store.ts`                                                             | store `skills.prefs`(v2): 대회 선택(목표가 없을 때)·각질·직접 입력 대회, `base`(목표 없음 북마크·필수), `byGoal`(목표별 북마크). v1→v2 마이그레이션 |
| `src/marks.ts`                                                             | 북마크·필수 계산(SKL-03): 현재 목표 기준 값, copy-on-write, 새 목표 필수 시작값(`seedGoal`)                                                         |
| `src/seed.ts`                                                              | 앱 시작 때 켜는 시드: 목표를 처음 볼 때 `base.required`를 intent `goal.setSkillRequired`로 넣음                                                     |
| `src/selectors.ts`                                                         | 공개: `skillBookmarks`, `requiredSkills`(현재 목표 기준 읽기 전용 Set 시그널)                                                                       |
| `src/model.ts`                                                             | 순수 뷰모델: 자동 대회 선택, 판정 행 만들기, 필터·정렬, 인자 효과 문장                                                                              |
| `src/data.ts`                                                              | T01 로더(스킬 인덱스+상세, 대회, 카탈로그, 인자, 마신차)                                                                                            |
| `src/SkillsPage.tsx`, `RacePanel.tsx`, `SkillDrawer.tsx`, `FactorsTab.tsx` | 화면                                                                                                                                                |

판정은 `@uma/domain/conditions`의 `judgeSkill`, 인덱스는 `@uma/domain/skills`의 `buildSkillIndex(index, details)`를 쓴다(상세가 있어야 디버프·페널티를 분류한다).

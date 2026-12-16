# T05 스킬 도감 · 조건 판정

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ✅ 완료(후속 SKL-03·SKL-04 포함) | T01 | SKL-01~05, DOM-06, 스킬·인자 상세 다이얼로그 | `feat/t05-skills` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T05-skills.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t05-skills로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

스킬 데이터 인덱스와 조건식 판정 엔진을 만들고, 스킬 도감 화면(북마크·필수·상세)을 완성한다.

## 범위

- `domain/conditions`: 조건식 파서(AST 캐시) + 정적 판정(마장·거리·경기장·회전·계절·날씨·상태·각질), 동적 조건은 통과
- `domain/event-rules`: 금지 스킬·금지 정책(디버프 금지 — 디버프 스킬이 '적합'으로 나오는 버그 수정)
- `domain/skills`: byId, 계열(families), 상위·하위 관계, 효과·조건 문장화
- `features/skills`: 검색·필터·정렬 선택, 적합 판정 표시(현재 목표 기준 — T06 전에는 임시 대회 선택), 북마크·필수 저장, 스킬 상세·인자 상세 다이얼로그

## 만들 위치

`packages/domain/{conditions,event-rules,skills}`, `packages/features/skills`

## 참고 자료

`docs/analysis/C-deck-skills.md`, `legacy/dist/race-conditions.js`, `event-rules.js`, `skill-information.js`

## 계약

- 내놓음: `judgeSkill(skill, raceContext, style)`, 스킬 인덱스 — T06, T07, T12, T13 사용

## 완료 기준

1. 골든 파일의 조건 판정 결과와 일치(`basis_distance` 키 오타 수정분은 의도된 차이로 기록)
2. 디버프 스킬 판정 테스트
3. 목록 1000개 이상 스크롤 성능(가상 스크롤)

## 범위 밖

- 목표 모델(T06)

## 결과

| 완료 기준 | 결과 | 확인 |
|---|---|---|
| 1. 골든 조건 판정 일치 | 현행 동작 재현 모드(근간 거리 키 `basis_distance`, 해로운 효과 분류 끔)에서 스킬 2,220개 × (cm39·loh12) × 각질 4 = 8케이스 **완전 일치**. 실제 판정과의 차이는 의도된 수정 3가지뿐임을 같은 테스트가 스킬마다 확인 | `tools/golden/test/conditions.test.ts` |
| 2. 디버프 스킬 판정 | 자기 페널티(×·서투름 등 62개)는 조건이 맞아도 `ng`(사유 `penalty`), 디버프 금지 대회에서는 이름 목록에 없는 디버프(예: 도망 금지령)도 `banned` | `domain/event-rules`·`conditions` 단위 테스트, 골든 대표 사례 |
| 3. 1000개 이상 스크롤 | `@uma/ui` `Table`에 `virtual` 추가. 스킬 2,2xx개 목록에서 그린 행이 100개 미만, 끝까지 스크롤해도 같음 | `Table.test.tsx`, `e2e/web/skills.spec.ts` |

골든 대비 의도된 차이(케이스당): 자기 페널티 35~39개(현행 적합 → 부적합), 근간 거리 키 수정 5개(현행 '확인 필요' → 일치/불일치), 디버프 금지 4개(cm39만, 현행 불일치 → 금지).

화면: 대회 선택(자동 = 진행 중이거나 다음 대회)·각질·직접 입력, 검색(이름·ID·설명)·분류·정렬(추천·이름·등급·Pt)·적합만·북마크·필수·한국어 미확인 포함, 가상 스크롤 표, 상세 패널(효과·지속·조건 문장과 원문·같은 계열 상하위·얻는 서포트·인자·마신차), 인자 탭(SKL-05).

| 밝게 | 어둡게 |
|---|---|
| ![](img/t05-skills-light.png) | ![](img/t05-skills-dark.png) |

## 후속 (T18 재점검)

| 항목 | 상태 | 내용 |
|---|---|---|
| SKL-04 재발동 간격·출처 링크 | ✅ [#67](https://github.com/dldnjsdn98-wq/uma/pull/67) | **계약 변경(추가)**: `SkillDetail.groups[].cooldown: number \| null`(1/10000초, 거리 보정 전, 원본 `cd`). 65개 분기에 값이 있다(모두 기본 30초). 상세 패널에 지속시간처럼 거리 보정한 "재발동 간격"과 "출처"(스킬 데이터 출처, 금지 스킬이면 공식 금지 안내 먼저)를 넣었다 |
| SKL-03 목표별 북마크·필수 | ✅ [#77](https://github.com/dldnjsdn98-wq/uma/pull/77) | 총괄 결정 A안 + copy-on-write. **계약 변경(추가)**: intent `goal.setSkillRequired`, selector `activeGoalAdjustments`(goal). store `skills.prefs` v2(마이그레이션·백업 왕복 테스트). 아래 결정 기록 |

## 열린 질문


## 결정 기록

- **계약 변경(총괄 승인)**: `@uma/schema/data` `SkillEffect`에 `target: number | null` 추가(null·1 = 자신). legacy skill-details의 값을 빌드에서 옮기고 generated를 다시 만들었다. 대상이 없으면 디버프(타인)와 자기 페널티를 구분할 수 없다.
- 판정 결과는 문자열 하나 대신 `SkillJudgement { verdict: 'ok'|'dynamic'|'ng'|'banned', reason, matches, unknownKeys }`로 했다(06 문서의 `'ok'|'ng'|'dynamic'`에 금지와 사유를 더함). 적합 = `ok`·`dynamic`(`isSuitable`).
- 근간 거리 조건 키를 데이터의 실제 키 `is_basis_distance`로 바로잡았다(현행 `basis_distance` 오타로 항상 통과).
- 해로운 효과 분류(`classifyHarm`): 타인 대상 감소 효과나 흥분 유발(종류 13) = 디버프, 자신 대상 불리한 효과만 있음(출발 지연 증가 포함) = 페널티. 대가가 있는 가속(목표 속도 + 지구력 감소 등)은 분류하지 않는다. 결과: 디버프 79·페널티 62.
- 디버프 금지 정책이면 이름 목록에 없는 디버프도 금지한다. 본체 고유·진화 면제는 목록 규칙과 같다. 공식 목록과 한국어 명칭이 다른 금색 디버프 4종(도망 금지령·스피드 그리드·모래 위의 무희·방심은 큰 적)이 빠지던 문제를 막는다.
- 직접 입력 대회는 금지 정책을 물려받지 않는다(`customRace`, DECK-04 버그 수정).
- 도감 추천순에서 "조건 일치 항 수 × 8" 가산을 없앴다(조건이 많을수록 위로 가는 편향). 적합 → 필수 → 북마크 → 대회 추천 → 정적 일치 → 한국어 명칭 → 이름. 필수여도 부적합이면 위로 오지 않는다(SKL-02). 사용자 정렬(이름·등급·Pt)을 추가했다.
- 계열은 union-find로 전이 폐쇄를 정확히 구한다(현행 4패스 근사). 상하위는 versions 안에서 등급 높은 순, 같은 등급은 id 오름차순(◎ → ○ → ×).
- 판정은 상세(details)까지 받아 해로운 효과를 분류해야 하므로 `buildSkillIndex(index, details)`로 쓴다. 상세 없이 만들면 분류 없이(현행처럼) 판정한다.
- 골든 대조 테스트는 생성 데이터·골든 파일을 읽어야 해서(node fs) `domain` 밖 `tools/golden/test`에 둔다. `domain`의 단위 테스트는 손으로 만든 입력만 쓴다.
- 기능 order 500(메뉴 '계획' 그룹). 첫 화면이 order 최솟값 기능이 되므로 `e2e/web/shell.spec.ts`의 "첫 화면 = 샘플 기능" 단정을 "메뉴의 첫 기능"으로 바꿨다(다른 기능이 붙어도 깨지지 않게).
- 상세는 05 원칙대로 Drawer(비모달)로 띄우고, 인자 상세는 같은 패널의 '인자' 절과 인자 탭의 패널로 보여 준다(모달 대신).
- 표가 많은 화면이라 표는 조밀 밀도(docs/05 5.5).
- (SKL-04) 재발동 간격은 원본에 `cd`가 있는 분기만 보인다(legacy와 같다). 값이 없는 분기를 "한 번만 발동"으로 단정하지 않는다: 원본이 기본값을 생략했는지 확인되지 않았다.
- (SKL-04) 출처는 스킬별 주소가 아니라 데이터 파일 출처(`skills/details.json` meta)다. 원본의 스킬별 `source`가 모두 같은 목록 주소라 따로 저장하지 않았다. 링크는 http(s)만 보인다.
- **SKL-03(총괄 결정 A안, 2026-12-11)**: 필수는 목표의 `adjustments.required` 하나로 통일했다.
  - 목표가 있을 때: 도감의 필수 체크는 intent `goal.setSkillRequired({ goalId, skillId, required })`로 목표를 고친다(**계약 변경: 추가**).
  - 목표가 없을 때: 도감의 기본 세트(`base.required`)를 고친다.
  - "주자별"은 "목표별"로 처리한다. 목표가 `runnerCardId`를 가져서, 주자가 다르면 목표가 다르다.
- **SKL-03 저장 형식**: `skills.prefs` v2 = `{ raceId, pace, useCustom, custom, base: { bookmarks, required }, byGoal: Record<goalId, { bookmarks: string[] | null }> }`.
  - v1→v2 마이그레이션은 전역 `bookmarks`·`required`를 `base`로 옮긴다(손실 없음).
  - 옛 v1 백업도 복원할 때 같은 체인으로 올라간다(테스트: `store.test.ts`).
- **SKL-03 목표별 북마크(copy-on-write)**: `byGoal[g].bookmarks`가 null이면 base를 보인다. 그 목표에서 처음 고칠 때 base를 복사해 반영하고, 그 뒤에는 base가 바뀌어도 따라가지 않는다.
- **SKL-03 목표가 없을 때 고친 필수 → 나중에 만든 목표(총괄 권장안)**: 새 목표의 필수 시작값은 `base.required`다.
  - 동작: 도감이 목표를 처음 볼 때 한 번(`byGoal`에 항목이 없을 때), `base.required` 중 목표에 없는 것만 `goal.setSkillRequired`로 더하고 항목을 만든다(`marks.ts` `seedGoal`).
  - 앱 시작 때(`FeatureModule.setup`) 켜서 도감을 열지 않아도 같다. 항목이 생긴 뒤에는 다시 넣지 않으므로, 목표에서 뺀 필수가 되살아나지 않는다.
  - 업데이트 직후 기존 목표들도 처음 볼 때 같은 방식으로 이전 전역 필수를 받는다. 예전에는 필수가 모든 목표에 공통이었으므로 동작이 이어진다.
  - goal이 skills를 읽으면 기능 패키지가 서로 의존하게 되므로, 시작값은 skills 쪽에서 intent로 넣는다.
- **SKL-03 공개 값**: `skillBookmarks`·`requiredSkills`(skills selectors)는 이름과 형식을 그대로 두고 "현재 목표 기준"으로 바꿨다. 덱(T07)은 수정이 없다.
  - 목표의 필수는 프로필 계산을 기다리지 않도록 goal의 새 selector `activeGoalAdjustments`(저장값을 바로 읽음)에서 읽는다.
  - 없어진 목표의 `byGoal` 항목은 다음 시드 때 정리한다.
- **거리 구분 경계(DOM-03, 사용자 결정 2026-12-16)**: 단거리 1000~1400m, 마일 1401~1800m, 중거리 1801~2400m, 장거리 2401m 이상. `domain/race` `distanceType`만 고쳤다(`meters <= 1400`).
  - 현행(<1600 단거리)과 다른 실제 코스는 삿포로 잔디 1500m 하나다(단거리 → 마일). 직접 입력한 1401~1599m 대회도 마일이 된다.
  - 근거: 게임의 6월 챔피언스 미팅 "SPRINT"가 한신 1400m(cm29)이고, 일본·영어 커뮤니티 자료도 1400m까지를 단거리로 둔다.
  - 코스 데이터(`courses/*.json`의 `distanceCategory`, GameTora 원본)는 1300~1500m를 마일로 둬서 이 경계와 다르다. 앱 실행 중에는 쓰지 않고, 휴리스틱 계수 맞춤 분석(`tools/build-data/src/analysis/heuristic-fit.ts`)만 쓴다. 그 분석에서 한신 1400m 표본이 마일로 묶였다. 계수를 이 경계로 다시 맞출지는 후속.
  - 골든 대조 케이스(cm39 2200m·loh12 2600m)는 영향이 없다.
- **'필수' 이름 나누기(사용자 결정 2026-12-16)**: "필수"는 목표의 스킬(도감·목표·덱)에만 쓴다. 가계도 "목표 계승기", 스킬 구입장 "우선 구매", 인자 평가 "조건 인자"로 화면 문구만 바꿨다. 저장 값·동작·계약은 그대로이고 서로 연동하지 않는다.
- **디버프 금지 플래그(2026-12-16, 총괄 승인, 계약 변경: 추가)**: `BanPolicy.forbidsDebuff?: boolean`을 넣었다.
  - 데이터 빌드(`tools/build-data/src/steps/competitions.ts`)가 값을 채운다. 원본에 값이 있으면 그 값을, 없으면 정책 이름("디버프 없음" 등)으로 정한다. 지금은 cm39만 정책이 있고 `true`다.
  - `banPolicyForbidsDebuff`는 플래그를 먼저 보고, 플래그가 없을 때만 이름으로 판단한다(옛 데이터·백업 호환).
  - 골든 대조는 그대로다(cm39 각질마다 디버프 금지 4개).

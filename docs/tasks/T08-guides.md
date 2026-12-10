# T08 공략 모음

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| 🟨 리뷰 | T06 | GDE-01~03 | `feat/t08-guides` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T08-guides.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t08-guides로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

대회별 공략을 데이터 파일로 분리하고, 공략을 고르면 목표·주자·필수 스킬이 채워지게 한다.

## 범위

- 공략 데이터 스키마(`guides/{eventId}/*.json` + 매니페스트), 현행 cm39·leader-guide 변환
- `features/guides`: 대회별 공략 목록·상세, 주자 선택 → `goal.setActive` + 필수 스킬 지정, 덱으로 보내기(`deck.designFor`)

## 만들 위치

`packages/features/guides`, `packages/data`(공략 로더)

## 참고 자료

`docs/analysis/B-lineage-planner.md`(공략 부분), `legacy/dist/guides.js`, `leader-guide.js`, `campaign*.js`

## 계약

- 사용: `goal.setActive`, `deck.designFor`

## 완료 기준

1. 현행 두 공략이 데이터로 표시되고 각질 필터 정상(현행 대도주 필터 버그 수정)
2. 새 공략을 JSON 추가만으로 등록 가능(문서화)

## 범위 밖

- 공략 내용 작성

## 완료 확인

1. ✅ 현행 두 공략(cm39 주자별 공략, 선행 개정 공략 6191261)이 데이터(`guides/cm39/*.json`, GuideFile v2)로 표시된다. 각질 선택지를 데이터에 있는 각질로 만들어 "대도주"가 생긴다(`model.test.ts`: `['all','escape','2']`, 대도주 필터 = 스즈카·터보).
2. ✅ `tools/build-data/sources/guides/{eventId}/{slug}.json`을 넣고 `pnpm build:data`만 돌리면 등록된다. 작성법·검사 항목은 `packages/features/guides/README.md`.

## 열린 질문

- 없음

## 결정 기록

- **계약 변경: `GuideFile` schemaVersion 1 → 2.** 본문(`body: unknown`)을 일반화한 형식(groups·runners·presets·links·scenario)으로 바꿨다. 매니페스트(`GuidesManifest`)는 그대로. 다른 소비자는 없었다(T07은 공략 데이터를 쓰지 않음).
- legacy 공략 2종은 빌드 때 변환한다(`tools/build-data/src/steps/guides.ts`). 다른 데이터처럼 legacy 산출물이 입력이다. 같은 키의 직접 작성 파일이 있으면 그쪽이 이긴다. 매니페스트는 키 순서로 자동 생성.
- 각질은 GoalPace 값(`escape`·`1`~`4`)을 쓴다. legacy `pace: 'leader'` + `style: '2'` → `'2'`.
- 개정 공략의 성능표·획득 경로(`routes`·`obtained`·`outside`)·이전 판 비교·카드 성능 사본은 옮기지 않았다(데이터에서 다시 계산 가능, analysis C 3.4·5장). 편성 목표 스킬(`targets`)·대여 칸·메모는 옮겼다.
- 현행 화면이 코드에 박아 둔 출처 이름표('인자작 공략'·'대도주 공략'·'선행 공략')는 공략 데이터의 `links[].label`로 옮겼다.
- 계승기 이름(`parentSkills`)은 공략의 계승기 목록(`inherited`)에서 id를 찾아 붙였다. 스킬 id를 못 맞춘 이름은 `id: null`로 두고 표시만 한다(목표·덱에서 뺌).
- 주자 한정이 없는 공략(개정 공략)은 "{각질} 공통" 칸으로 보인다. [덱 설계]는 현재 목표의 주자(`activeGoalProfile.goal.runnerCardId`)를 쓰고, 없으면 끈다.
- [덱 설계]는 먼저 `goal.setActive`로 목표를 맞춘 뒤 `deck.designFor`를 보낸다(덱이 현재 목표 프로필을 읽으므로). `targetSkills` = 필수 → 고른 편성의 목표 스킬 → 추천 순서(중복 없음). `deck.designFor` 처리기가 없으면(T07 전) 버튼을 숨긴다(`intents.has`).
- 현행 GDE-03의 "덱이 비어 있으면 첫 본육성 프리셋 적용·미보유 카드 대여 칸 처리"는 덱 화면(T07) 쪽 일이라 여기서는 편성을 보여 주기만 한다(보유 표시·대여 칸 표시).
- 메뉴에는 넣지 않았다(docs/05 3장: 목표의 "공략에서 시작"으로 통합). 목표 화면 머리에 [공략에서 시작] 버튼(경로 이동만, import 없음)을 더했다. 명령 팔레트에서 주자·스킬 이름으로 공략을 열 수 있다(`#/guides/{eventId}?open=…`).
- 공략 로더는 `@uma/data`의 `client.guides(eventId?)`로 추가했다(호환 추가).

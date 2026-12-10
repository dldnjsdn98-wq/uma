# @uma/feature-guides — 공략 모음(GDE, T08)

대회별 공략을 데이터 파일로 보여 주고, 공략을 고르면 목표와 덱 설계로 보낸다.
메뉴에는 없다. 목표 화면의 **[공략에서 시작]**, 명령 팔레트(주자·스킬 이름 검색), 주소 `#/guides/{eventId}`로 연다.

| 밝게                              | 어둡게                       |
| --------------------------------- | ---------------------------- |
| ![](docs/list-light.png)          | ![](docs/list-dark.png)      |
| ![](docs/detail-light.png)        | ![](docs/detail-dark.png)    |
| ![](docs/filter-escape-light.png) | ![](docs/goal-set-light.png) |

<img src="docs/phone-light.png" alt="폰 밝게" width="280">

## 동작

- **목록(GDE-01)**: 공략이 있는 대회만 고를 수 있고, 기본은 끝나지 않은 가장 가까운 대회(없으면 가장 최근). 검색(이름·각질·그룹 메모·필수/추천 스킬·편성 이름, 초성 가능)과 각질 필터. 각질 선택지는 데이터에 있는 각질로 만든다(현행 "대도주" 옵션 누락 버그 수정).
- 칸은 주자 공략(주자별) 또는 **주자 한정 없는 각질 공략**(예: "선행 공통", 그룹에 주자가 없을 때)이다.
- **상세(GDE-02)**: 그룹 메모·주자 조건·필수/추천/조건부/계승기·편성(서포트 6장, 보유 표시, 대여 칸)·메모·원문 링크.
- **[목표로 설정](GDE-03)**: `goal.setActive({ race: { kind: 'competition', competitionId: eventId }, pace, name, required })`. 같은 대회·각질 목표가 있으면 그것으로 전환하고 필수 스킬을 더한다(T06 계약).
- **[덱 설계]**: 목표를 맞춘 뒤 `deck.designFor({ cardId, targetSkills })`. 노릴 스킬 = 필수 → 고른 편성의 목표 스킬 → 추천(id 있는 것만). 주자 한정 없는 공략은 현재 목표의 주자를 쓰고, 그것도 없으면 버튼을 끈다. `deck.designFor` 처리기(T07)가 없으면 버튼을 숨긴다.
- 다른 기능과는 intent와 `@uma/feature-collection/selectors`(보유)·`@uma/feature-goal/selectors`(현재 목표 주자)로만 연결한다. 공개 selector는 없다.

## 새 공략 등록하기 (JSON 추가만으로)

1. `tools/build-data/sources/guides/{eventId}/{slug}.json`을 만든다.
   - `eventId`는 `packages/data/generated/competitions.json`의 대회 id(예: `cm40`). 없으면 빌드가 멈춘다.
   - `slug`는 소문자·숫자·하이픈. 파일 경로가 공략 키(`{eventId}/{slug}`)가 된다.
2. `pnpm build:data`를 돌린다. 공략 파일 검사 → `packages/data/generated/guides/{eventId}/{slug}.json` 생성 → 매니페스트(`guides/manifest.json`)를 다시 만든다. 코드는 고치지 않는다.
3. `pnpm test`(빌드 결과가 커밋본과 같은지 확인)를 돌리고 생성 파일과 함께 커밋한다.

빌드가 검사하는 것: 형식(`@uma/schema/data`의 `GuideFile`, schemaVersion 2), 키 = 파일 경로, 대회·육성 카드·서포트·스킬 id가 데이터에 있는지, 주자가 가리키는 그룹, 편성 6장·중복 없음·대여 카드가 편성 안에 있는지. 같은 키의 legacy 변환 공략(`cm39/campaign`, `cm39/revision-6191261`)보다 직접 작성한 파일이 이긴다.

### 형식

```jsonc
{
  "schemaVersion": 2,
  "key": "cm40/campaign", // = 파일 경로
  "eventId": "cm40",
  "kind": "campaign", // campaign = 주자별 공략, revision = 특정 글의 편성 선택안
  "title": "주자별 공략",
  "publishedAt": null, // 원문 게시 시각(ISO 8601) 또는 null
  "checkedAt": "2026-12-10", // 내용을 확인한 날(KST)
  "links": [{ "label": "선행 공략", "url": "https://…" }], // 화면 아래 "참고 자료"
  "scenario": null, // 또는 { "id", "name", "status", "source" } — source가 있으면 "{name} 도움말" 링크
  "groups": [
    {
      "id": "leader", // 그룹 id(주자가 가리킴)
      "pace": "2", // 'escape'(대도주) | '1' 도주 | '2' 선행 | '3' 선입 | '4' 추입
      "note": "그룹 메모(한두 줄)",
      "source": "https://…", // 원문
      "required": [{ "id": "201591", "name": "우마무스메 애호가" }], // 목표의 필수가 된다
      "recommended": [{ "id": "200362", "name": "직선 달인" }],
      "conditional": [],
      "parentSkills": [{ "id": "910681", "name": "훌륭한 진수성찬!" }], // 계승기
      "presets": [], // 주자를 가리지 않는 편성(아래 형식)
    },
  ],
  "runners": [
    {
      "cardId": "113301", // 육성 카드 id(6자리)
      "name": "크로노 제네시스", // 원문 표기(카드 데이터에 없을 때 대신 보임)
      "group": "leader",
      "condition": "주자 조건", // 또는 null
      "conditionSource": null,
      "presets": [
        {
          "id": "guide",
          "label": "공략 기반 기본 편성",
          "purpose": "main", // main = 본육성 덱, factor = 인자작 덱
          "cards": ["30242", "30209", "30256", "30234", "30233", "30257"], // 서포트 6장(슬롯 순서)
          "rental": null, // 대여 칸 카드 id(cards 안) 또는 null
          "targets": [], // 이 편성으로 노리는 스킬
          "note": null,
          "source": null,
        },
      ],
    },
  ],
  "inherited": [], // 선택: [{ id, name, cards }] 계승기와 그 스킬을 가진 카드
  "factorSupports": [], // 선택: 인자작 서포트 후보 id
  "notes": [], // 선택: 공략 전체 메모
}
```

- 스킬 `id`를 모르면 `null`로 둔다. 화면에는 ⓘ 표시와 함께 이름만 보이고 목표·덱에는 넣지 않는다.
- 주자가 없는 그룹은 "{각질} 공통" 칸으로 보인다(편성은 `groups[].presets`).

## 파일

| 파일              | 내용                                                                    |
| ----------------- | ----------------------------------------------------------------------- |
| `model.ts`        | 순수 함수: 공략 → 칸, 각질 선택지, 검색·필터, intent payload, 대회 선택 |
| `actions.ts`      | intent 보내기(`goal.setActive`, `deck.designFor`)                       |
| `data.ts`         | `client.guides()`·대회·카탈로그 로딩                                    |
| `GuidesPage.tsx`  | 목록 화면                                                               |
| `GuideDrawer.tsx` | 상세 패널                                                               |

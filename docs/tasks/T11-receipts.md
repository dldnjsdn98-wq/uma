# T11 인자 영수증 합치기

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| 🟨 리뷰 | T03 | RCP-01~04 | `feat/t11-receipts` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T11-receipts.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t11-receipts로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

연속 스크롤 사진을 겹침 없이 한 장으로 잇는다.

## 범위

- `features/receipts`: 사진 추가, 자동 순서·겹침 제거(T03 stitch, Worker), 수동 순서·오프셋 보정, PNG 저장, **작업 자동 저장**
- `receipts.openWithImages(images, returnTo)` — 인자 평가에서 넘어오고 합성본을 돌려줌

## 만들 위치

`packages/features/receipts`

## 참고 자료

`docs/analysis/D-factor-receipt-budget.md`, `legacy/dist/receipts.js`, `receipt-matcher.js`

## 계약

- 사용: stitch, media / 내놓음: `receipts.openWithImages`
- 사진(media): 넘겨받은 사진을 계속 보관·표시하려면 `retain(id, owner)`를 직접 호출하고, 지울 때 `release(id, owner)`한다(T10 확정, `packages/storage/README.md` "사진(media)"). `_media.*` store는 media가 스스로 등록하니 FeatureModule.storage에 넣지 않는다.

## 완료 기준

1. 현행 fixture 세트와 같은 합성 결과
2. 작업 중 앱을 닫았다 열어도 복원

## 범위 밖

- 없음

## 완료 기준 확인

1. ✅ `fixtures/golden/vision-stitch.json`(현행 receipts.js + receipt-matcher.js 기준값) 3개 시나리오를 기능 흐름(파일 추가 → 영역 → 합치기 → media 저장)으로 돌려 순서·잘라 낸 높이·같은 사진·출력 크기가 같다. 현행이 막은 시나리오는 같은 이유(`no-path`)로 막는다. 합성 픽셀도 원본과 같다(`packages/features/receipts/src/actions.test.ts`). 실제 게임 캡처 fixture가 없어 T03과 같은 합성 fixture(`fixtures/vision/synth.mjs`)를 썼다.
2. ✅ 고칠 때마다 store에 바로 저장한다. 같은 저장소(메모리·IndexedDB)를 새로 열면 열린 작업·사진·영역·수동 보정·결과가 그대로다(단위 테스트). 실제 브라우저에서 합친 뒤 새로고침해도 작업과 결과가 남는다(`e2e/web/receipts.spec.ts`).

## 열린 질문

- (T10, 사용자 결정 필요) 보관함에서 연 영수증 작업의 합성본을 보관함에 새 사진으로 넣을지. 지금은 보관함이 결과를 받지 않고, 합성본은 영수증 작업에 남는다(PNG 저장 가능).

## 결정 기록

- **수동 순서·오프셋 보정**: @uma/vision `planStitch`에 `order`(수동 순서)·`cuts`(이음매별 잘라 낼 원본 높이) 옵션을 추가했다(추가만, 기존 동작 그대로. 총괄에 알림). 합성 배치 로직을 기능 쪽에 복제하지 않기 위해서다. 화면에서는 [수동 보정]으로 바꾸면 자동 결과 순서·찾은 값을 채워 주고, 이음매마다 −/+로 고친다.
- **필수 확인 체크("고정 UI를 제외했습니다") 삭제**: docs/05 2장(인식 전 확인용 필수 체크박스 삭제) 따름. 대신 썸네일에 잘릴 부분을 빨강으로 보여 주고, 원본 화면은 영역을 자동 적용한다.
- **작업 자동 저장**: 현행은 통합 프로필 내보내기 때만 저장해 오래된 작업이 되살아났다. 모든 변경을 바로 `receipts.works`에 쓴다. 통합 백업에도 BackupSlice `receipts`로 포함한다(현행과 같이).
- **intent 결과 시점**: `receipts.openWithImages`의 Promise는 사용자가 [보내기]·[돌아가기]를 누르거나 작업을 지울 때 끝난다. 앱을 다시 열어 기다리는 쪽이 없으면 `returnTo?receiptComposite=<id>`로 알린다. 총괄 확정. 보관함(T10)은 await하지 않고 보낸 직후 "영수증으로 보냈습니다" 토스트를 띄우도록 이 PR에서 최소 수정했다(총괄 허용).
- **자동 감지 프리셋은 현행 그대로 스킬 목록 영역**: 분석 문서가 지적했듯 인자 목록에는 맞지 않지만, 완료 기준 1(현행과 같은 결과)과 명세 RCP-02를 따른다. [계승 인자 목록] 프리셋으로 바로 바꿀 수 있다.
- **PNG 번호**: localStorage 대신 store `receipts.receiptNumber`. 저장 대화상자에서 실제로 저장했을 때만 올린다.
- **작업 한도**: 작업당 20장(같은 사진 포함), 합성은 서로 다른 10장까지(엔진 상한, 현행과 같음). 한 장 40MB 상한(보관함과 같음).
- **같은 사진(media id)을 한 작업에 두 번 넣지 않는다**: 소유자 참조가 한 번만 세어지므로(media 규칙) 빼기 때 참조가 어긋나지 않게 한다. 내용이 같은 다른 파일은 엔진이 "같은 사진"으로 뺀다.
- **리뷰 반영(/code-review)**: 사진 넣기(put·retain + 목록 추가)·합성본 기록·시작 때 정리를 같은 잠금 안에서 처리(막 넣은 사진 참조를 정리가 놓던 경쟁 제거). 넘겨받은 사진을 하나도 못 읽으면 빈 작업을 남기지 않고 intent를 실패로 끝낸다. 수동 보정으로 바꿔도 같은 합성이면 결과를 남기고, 자동으로 돌아가면 제외 표시를 지운다. 합성본 저장 실패 시 넣은 PNG를 바로 놓는다.
- **보관함 → 영수증 [보내기]의 합성본**: 보관함은 결과를 받지 않는다(총괄 확정: await 없이 보냄). 보관함에서 연 작업의 [보내기]는 보관함으로 돌아갈 뿐이고 합성본은 영수증 작업에 남는다(PNG 저장 가능). 합성본을 보관함에 넣을지는 열린 질문.
- **(T12 연계, 2026-12-15 정리) intent 결과는 합성본만**: T12가 "결과에는 합성본만"(총괄 결정)으로 받는 쪽을 구현했다. 인자 평가는 합성본이 있으면 합성본 한 장으로 인식하므로 `resultCrop`·원본을 결과에 넣지 않는다(계약 변경 없음). 열린 질문 1 종료.
- **(T12 연계, 2026-12-15 정리) 독립 작업 [인자 평가로 보내기]도 합성본만**: 원본까지 보내면 사진별 인식과 합성본 인식이 겹친다. `factors.addIndividual({ images: [합성본], source: 'receipts', name: '영수증에서 가져온 개체' })`(이름은 현행과 같음)로 보내고, 돌아온 `individualId`의 화면(`#/factors/<id>`)으로 이동한다(RCP-04 "인자 자동평가 탭으로 이동"). 열린 질문 2 종료.
- **(2026-12-15) RCP-01 "평가 개체: {이름}" 표시**: 총괄 승인 계약 변경(추가) — `receipts.openWithImages` payload에 선택 필드 `individualName?: string`. 작업 link에 `individualName`(선택, 120자)을 저장하고 작업 막대·작업 목록에 표시한다. 없으면 예전처럼 "넘겨받은 작업". 저장 형식은 선택 필드 추가라 store 버전을 올리지 않았다(예전 작업도 그대로 읽힘, 테스트). 보내는 쪽(T12)은 총괄이 연결한다.
- **메뉴**: `nav: { hidden: true, parent: 'factors' }`(docs/05: 인자 평가 안의 도구). 보관함·명령 팔레트·intent로 연다.

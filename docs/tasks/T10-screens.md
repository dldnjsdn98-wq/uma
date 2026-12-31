# T10 스크린샷 보관함

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| 🟨 리뷰 | T00 | SCR-01 | `feat/t10-screens` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T10-screens.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t10-screens로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

육성 기록 이미지를 보관하고 다른 기능으로 보낸다.

## 범위

- `features/screens`: 추가(파일·붙여넣기·드래그), 태그·메모, 크게 보기(라이트박스), 삭제 확인, media 참조 카운트(고아 키 없음)
- 보내기: `imports.openWithImages`, `receipts.openWithImages`, `factors.addIndividual`
- 데스크톱: 폴더 감시로 게임 스크린샷 폴더 자동 가져오기(선택)

## 만들 위치

`packages/features/screens`, `packages/storage`(media 스토어)

## 참고 자료

`docs/analysis/D-factor-receipt-budget.md`(SCR), `legacy/dist/app.js`(screens 부분)

## 계약

- 내놓음: media 스토어 API(썸네일 생성, 참조 카운트) — T11, T12가 사용

## 완료 기준

1. 삭제 후 media 잔존 0(테스트)
2. 1000장 보관 시 목록 성능

## 범위 밖

- 없음

## 완료 기준 확인

1. **삭제 후 media 잔존 0**: `packages/features/screens/src/actions.test.ts`("완료 기준 1")가 3장 추가 → 삭제 후 `_media.info`·`_media.blob`·`_media.thumb` 0건을 확인한다. `packages/storage/src/media.test.ts`가 메모리·IndexedDB 두 백엔드에서 참조 해제·`releaseOwners`·`gc` 뒤 잔존 0을 확인한다. e2e `e2e/web/screens.spec.ts`가 실제 브라우저 IndexedDB에서 같은 것을 확인한다.
2. **1000장 목록 성능**: 가상 격자(보이는 줄 + 위아래 3줄만 DOM)와 썸네일 지연 로딩(최근 360장 object URL 캐시). `query.test.ts`가 5000장 검색·정렬 50ms 이내를, e2e가 1000장에서 그린 칸 200개 미만·맨 아래 스크롤·검색을 확인한다(로컬 측정: 새로고침 후 첫 칸까지 1초 미만).

## 열린 질문

- 데스크톱 폴더 감시(게임 스크린샷 폴더 자동 가져오기, 선택 범위): `Platform`에 폴더 선택·감시 API(`platform.files.watchFolder` 같은)와 Electron IPC가 필요해 **계약 변경**이다. 이번 PR에서는 하지 않았다. 필요하면 총괄이 T17(데스크톱)과 묶어 계약을 정한 뒤 후속 작업으로 붙인다. 레코드의 `source`에 `'folder'` 값은 미리 넣어 두었다.

## 결정 기록

- **media 저장소는 `@uma/storage`의 `mediaOf(storage)`**: `@uma/runtime` 컨텍스트를 바꾸지 않으려고 저장소마다 하나씩 캐시한다. store(`_media.info`·`_media.blob`·`_media.thumb`)는 media가 처음 쓸 때 스스로 등록한다(FeatureModule.storage에 넣지 않음, 여러 기능이 같이 써도 중복 정의 오류 없음).
- **참조는 숫자 카운트가 아니라 소유자 목록**(`'<기능>:<항목>'`): 같은 소유자의 retain은 한 번만 세고(멱등), 백업 복원 때 `releaseOwners('screens:')`로 그 기능 몫만 정리할 수 있다. 06 문서의 `retain(id)`·`release(id)` 계획을 `retain(id, owner)`·`release(id, owner)`로 바꿨다(T10 소유 API, 아직 쓰는 곳 없음).
- 쓰기 순서는 원본 → 썸네일 → 정보, 지우기는 정보 → 원본 → 썸네일. 중간에 끊겨도 남는 것은 정보 없는 Blob뿐이고 `gc()`가 치운다. 참조 변경은 저장소 안에서 한 줄로 실행한다.
- 썸네일: WebP, 짧은 변 256px(긴 변 1024px 상한, 확대 없음). 112px 칸을 2배 화면에서도 선명하게.
- 명세(SCR-01)의 "삭제(확인 없음)"은 ▶ 개선대로 확인 대화상자를 넣었다. 붙여넣기 기본 이름(`image.png`)은 비우고 화면에서는 추가 시각(KST)을 이름 대신 보여 준다.
- 한 장 상한 40MB(원본 그대로 보관하므로). 이미지 판별은 MIME + 실제 디코딩(`createImageBitmap`)으로 한다.
- 메뉴 순서 960(도구 그룹). 900 미만이면 첫 화면이 바뀌어 셸 e2e가 깨진다. 홈이 생기면 다시 정한다.
- 받는 기능(import·receipts·factors)이 아직 없어 보내기 버튼은 `intents.has()`로 꺼 둔다. 받는 쪽이 사진을 계속 쓰려면 직접 `retain`한다(README).
- 보류했던 스크린샷 폴더 자동 가져오기는 T10b에서 구현했다(`platform.folderWatch`, 보관함 머리 아이콘 메뉴, `screens.folderImport` store로 중복 방지).
- **리팩토링(2026-12-22, `docs/refactor/2026-12-22-리팩토링.md`)**: 동작·문구·저장 형식·공개 API는 그대로다. `ScreensPage.tsx`(832줄)를 `add-files`·`VirtualGrid`·`DetailDrawer`·`Lightbox`·`SendButtons`·`FolderMenu`·`labels`로 나누고, 화면에는 상태와 배치만 남겼다. 나누기 전에 화면 동작을 고정하는 테스트(`ScreensPage.test.tsx`)를 먼저 넣었다.
- **보관함 문제 7건(D26, 2026-12-22, `docs/reviews/2026-12-22-화면-점검-작업-분배.md`)**: 첫 읽기 실패에 [다시 시도], 원본을 못 읽을 때 안내, 저장 실패를 이미지 아님(`MediaError`)과 나눠 알림(`AddResult.failed`, 폴더 자동 가져오기도), 삭제·설정 저장 실패 문구를 넣었다. 레코드 수정과 삭제는 한 줄로 실행하고 태그 수정은 저장된 최신 값에서 계산한다(같은 창 안에서만. 여러 탭의 동시 수정은 막지 않는다). 크게 보는 사진은 순서가 아니라 id로 기억한다.
- **태그 칩 이름(D63, 2026-12-22)**: 상세의 × 칩은 동작을 `title` 대신 `aria-label`("비교 태그 빼기")로 전한다. `title`은 폰에서 읽을 수 없다.
- **시작 정리와 더하기가 겹칠 때(D297, 2026-12-25)**: `reconcileScreens`가 방금 더한 사진을 고아로 보고 지울 수 있었다. 더하는 중(복원 포함)인 소유자를 표시해 두고 정리가 건너뛴다. 읽는 순서는 사진 목록 → 더하는 중인 것 → 레코드여야 한다. 잠그지 않아 여러 장 더하기는 느려지지 않는다. 다른 탭에서 더하는 중인 사진은 이 표시로 막지 못한다.
- **새 모습(T30 2단계, 2026-12-30)**: 목록이 주인공이라 이름 제목을 그대로 두었다. [선택]은 머리에서 정렬 옆으로 옮겨 머리에는 [영수증 합치기]와 [사진 추가]만 둔다. 폰에서는 사진을 세 칸으로 채우고(공용 `uma-image-grid`와 같은 규칙, `phoneCell`) 태그는 한 줄로 넘긴다. 삭제의 붉은 채움은 확인 창에만 두고, 상세 미리보기는 화면 높이의 45%까지로 줄여 이름과 태그가 함께 보인다. 문구는 해요체로 고쳤다. 확인 창의 `취소`는 다른 기능과 같아 그대로 두었다.
- **폴더에서 온 사진의 저장 실패(D465, 2026-12-30)**: 저장하지 못한 파일은 '받음'으로 적지 않아, 감시가 다시 알리면 넣는다. 감시는 더 이른 파일이 쓰는 중이면 기준 시각을 올리지 않아 앱을 다시 켤 때 같은 파일을 또 알린다. 이미지가 아니거나 너무 큰 파일은 다시 해도 같으므로 전처럼 적는다.

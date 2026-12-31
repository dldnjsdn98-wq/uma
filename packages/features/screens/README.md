# @uma/feature-screens — 스크린샷 보관함(SCR-01)

메뉴 "보관함"(`#/screens`, 도구 그룹). 육성 기록 사진을 기기 안(IndexedDB)에 보관하고, 태그·메모를 달고, 다른 기능으로 보낸다.

| 밝게                        | 어둡게                     |
| --------------------------- | -------------------------- |
| ![](docs/screens-light.png) | ![](docs/screens-dark.png) |
| ![](docs/detail-light.png)  | ![](docs/detail-dark.png)  |
| ![](docs/select-light.png)  | ![](docs/select-dark.png)  |

## 동작

- **추가**: [사진 추가] 버튼(파일 여러 장), Ctrl+V 붙여넣기, 화면에 끌어 놓기. 이미지가 아니거나 40MB를 넘는 파일은 건너뛴다. 이미지인데 저장하지 못한 파일(저장 공간 부족 등)은 따로 알린다.
- **목록**: 3:4 썸네일 격자, 최신·오래된 순, 이름·태그·메모 검색(초성 포함), 태그 칩 필터(AND). 처음 읽지 못하면 안내와 [다시 시도]를 보인다. 보이는 줄만 그리는 가상 격자라 1000장 이상도 가볍다. 폰에서는 사진을 세 칸으로 채우고(본문이 312px보다 좁으면 두 칸) 태그는 한 줄로 옆으로 넘긴다.
- **상세(드로어)**: 미리보기, 이름·태그·메모 편집(입력칸을 벗어나면 저장), 크기·용량·추가 시각(KST).
- **크게 보기**: 원본을 대화상자로 연다. ←/→로 넘긴다. 닫으면 원본 URL을 해제한다. 원본이 없거나 읽지 못하면 안내를 보이고 넘기기는 그대로 된다. 보던 사진은 id로 기억해 새 사진이 들어와도 바뀌지 않는다.
- **선택**: 정렬 옆의 [선택]으로 여러 장을 골라 보내기·삭제. 삭제는 확인을 받는다.
- **스크린샷 폴더(데스크톱, T10b)**: 머리의 아이콘 메뉴에서 폴더를 지정하고 자동 가져오기를 켜면(기본 끔) `platform.folderWatch`가 알린 새 사진을 `source: 'folder'`로 넣는다. 같은 파일(이름+크기+수정 시각)은 다시 넣지 않는다. 웹·안드로이드에서는 메뉴가 없다.
- **지금 화면 저장(T04)**: 가져오기와 육성 도우미가 intent `screens.add`로 보낸 게임 화면 한 장을 `source: 'capture'`로 넣는다.
- **영수증 합치기**: 머리의 [영수증 합치기]로 `#/receipts`를 바로 연다(영수증 기능이 등록됐을 때만). 빈 보관함에서는 머리의 [사진 추가]를 숨기고 본문 빈 상태의 [사진 추가] 하나만 둔다.
- **보내기**: `imports.openWithImages`(보유 등록), `receipts.openWithImages`(영수증, `returnTo: '/screens'`), `factors.addIndividual`(인자 등록, `source: 'screens'`). 받는 기능이 등록되지 않았으면 버튼이 꺼진다.

## 코드

`ScreensPage.tsx`가 상태를 갖고 나머지를 엮는다. `add-files.ts`(파일·붙여넣기·끌어 놓기), `VirtualGrid.tsx`(보이는 줄만 그리는 격자), `DetailDrawer.tsx`, `Lightbox.tsx`, `SendButtons.tsx`, `FolderMenu.tsx`(데스크톱), `labels.ts`(이름·시각·용량 표시). 목록 계산은 `query.ts`, 저장은 `actions.ts`, 썸네일 URL은 `thumbs.ts`가 맡는다.

## 저장

| 무엇                                                            | 어디                                                                                                                                      |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 사진 레코드(`mediaId`, 이름, 태그, 메모, 크기, 추가 시각, 출처) | store `screens.items`(keyed, v1). 사진 하나 = 레코드 하나                                                                                 |
| 원본·썸네일                                                     | `@uma/storage`의 media 저장소. 소유자 `screens:<항목 id>`                                                                                 |
| 폴더 자동 가져오기 설정(켬/끔, 받은 파일 표시 최근 5,000개)     | store `screens.folderImport`(single, v1). 기기 전용이라 백업하지 않는다                                                                   |
| 백업                                                            | BackupSlice `screens`(v1): data = 레코드, media = `<mediaId>.<확장자>` 원본. 복원하면 보관함 참조만 바꾸고 다른 기능이 쓰는 사진은 남는다 |

삭제하면 레코드를 지우고 media 참조를 놓는다. 다른 기능이 `retain`하지 않았으면 원본·썸네일·정보가 모두 지워진다(고아 키 없음). 앱 시작 때 `reconcileScreens`가 레코드 없는 보관함 참조를 정리한다.

## 받는 기능에게

보낸 `MediaId`를 계속 쓰려면(작업 공간에 보관 등) 받는 쪽이 `mediaOf(getStorage()).retain(id, '<기능 id>:<항목 id>')`를 부르고, 다 쓰면 `release`한다. 보관함에서 지워도 그 사진은 남는다.

## 공개 selector

`@uma/feature-screens/selectors`: `screenCount`(보관한 사진 수, `ReadonlySignal<number>`)

## 테스트

- `src/actions.test.ts`: 추가·삭제(완료 기준 1: 삭제 후 media 잔존 0), retain한 사진 유지, 백업 왕복·검증
- `src/query.test.ts`: 검색·정렬·태그, 가상 격자 범위, 5000장 검색 50ms 이내
- `src/load-failure.test.tsx`: 첫 읽기 실패와 다시 시도
- `src/ScreensPage.test.tsx`: 화면 동작(추가·붙여넣기·끌어 놓기, 정렬·필터, 상세 편집, 넘겨 보기, 선택·보내기·삭제, 폴더 메뉴)
- `e2e/web/screens.spec.ts`: 추가→태그→크게 보기→선택 삭제 후 IndexedDB의 media 0건, 1000장에서 DOM 칸 200개 미만·스크롤·검색

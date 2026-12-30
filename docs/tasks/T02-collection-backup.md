# T02 보유 관리 · 백업

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| 🟨 리뷰 | T00, T01 | COL-01~06, BAK(새 ZIP 형식만), 02 문서 4.1·4.2 | `feat/t02-collection-backup` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T02-collection-backup.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t02-collection-backup로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

육성 우마무스메·서포트 카드 보유를 관리하고, 새 앱의 ZIP 백업 내보내기·가져오기를 만든다. 현행 데이터 이관은 하지 않는다(결정 16).

## 범위

- `features/collection`: 의상별 보유 체크, **캐릭터 단위 묶음 보기·일괄 체크**, 검색(공백 무시·초성·별칭), 필터(유형·등급·보유·돌파 미입력)
- 서포트 SSR **돌파 입력(0~4, 미입력)**, 레벨 표시(값은 T01이 교차 확인한 `limit-break` 데이터를 쓴다. 30/35/40/45/50은 임시값), 풀돌 통계
- `ownership` selector 공개(보유 여부, 돌파, 레벨) — DOM-07 규칙
- `collection.applyOwnership(diff)` intent(사진·화면 인식 결과 반영)
- 백업: 각 기능 BackupSlice를 모아 ZIP 내보내기(`manifest.json` + `data/*.json` + `media/*`), 가져오기(스키마 검증 → 확인 → 교체), 부분 내보내기·가져오기(보유목록만 등). 데스크톱 주기 자동 백업 옵션

## 만들 위치

`packages/features/collection`, `packages/storage/backup`

## 참고 자료

`docs/analysis/A-shell-collection.md`, `legacy/dist/app.js`, `profile-backup.js`, `support-search.js`

## 계약

- 내놓음: `ownership` selector, `collection.applyOwnership`, 백업 import 파이프라인(기능별 slice 등록 방식)

## 완료 기준

1. 보유·돌파를 입력하고 ZIP 내보내기 → 초기화 → 가져오기 하면 그대로 복원된다
2. 같은 파일을 두 번 연속 선택해도 가져오기가 된다
3. ZIP 내보내기 → 가져오기 왕복 시 데이터 동일(테스트)
4. 초성·공백 검색 단위 테스트

## 범위 밖

- 사진 인식(T03), 화면 인식(T04), 현행 백업·저장 데이터 이관(하지 않음)

## 완료 기준 확인

1. 보유·돌파 입력 → ZIP 내보내기 → 초기화 → 가져오기 복원: E2E `e2e/web/collection-backup.spec.ts`, 단위 `packages/features/collection/src/collection.test.ts` ✅
2. 같은 파일 두 번 연속 가져오기: 위 E2E(파일 선택 두 번), 단위 `backup-zip.test.ts` ✅
3. ZIP 왕복 데이터 동일(사진 포함): `packages/storage/src/backup-zip.test.ts` ✅
4. 초성·공백 검색: `packages/features/collection/src/search.test.ts` ✅

## 열린 질문

- 없음

## 결정 기록

- T30 2단계(2026-12-30, 보유·백업): 목록과 거르기는 그대로 두고 아래만 다듬었다.
  - 보유: 종류 고르기는 폭을 채우지 않는다(글자 200%에서 "육성 우마무스메"가 두 줄로 갈린다). 캐릭터 타일의 "2/3"은 "3벌 중 2벌"로 쓴다. 서포트 드로어는 레벨·의상 이름·출시일을 그림 옆에 두어 짧아졌다. 돌파 고르기도 폭을 채우지 않는다: 글자 200%에서 똑같이 나눈 칸보다 "미입력"이 넓다.
  - 백업: "영역"이라는 말을 화면에서 뺐다. 고르는 줄은 접힌 채로 "16개 모두"를 보여 준다. 가져오기 창은 되돌릴 수 없다는 말과 [백업으로 바꾸기]를 두고, 고르기는 접어 둔다. 이 앱에 없는 것이 섞인 백업은 펼쳐서 보인다. [취소] 대신 창의 [닫기]를 쓰며, 바꾸는 동안에는 [닫기]가 없다.
  - 가져오기(T04) 결과 패널: 격자 칸의 최소 폭을 0으로 해서 폭 360·글자 200%의 56px 넘침을 없앴다. 탭 줄은 패널 안에서 옆으로 넘긴다.
- UI/UX 점검 반영(2026-12-16, `docs/reviews/2026-12-16-UIUX-점검-보고서.md`, 스킬: impeccable craft-floor·harden, ui-ux-pro-max):
  - #08: 서포트 타일 부제에 특기 유형을 붙였다(카드 그림 오른쪽 위의 유형 아이콘을 가리지 않게 배지 대신 부제). 보유 SSR의 돌파 미입력은 "미입력" 경고 배지로 0돌과 구분한다. 보유한 서포트도 육성마처럼 강조 테두리를 쓴다(R·SR 포함, 보유 = 테두리).
  - #22: 격자를 48장씩 그리고 끝에 가까워지면 더 그린다(진짜 가상 스크롤은 공용 Table 쪽 작업이라 격자는 점진 렌더로 했다). 폰 서포트 문서 길이 53,380px → 5,403px(처음 화면 기준). `돌파 전체`는 등급 세그먼트 옆 인라인 폭, 폰에서는 필터 칩을 한 줄 가로 스크롤로 줄였다.
  - #19: 설정 백업의 [가져오기]를 `import` 아이콘으로 바꿔 보유 화면과 맞췄다(내보내기는 `download`). 보유의 [가져오기]는 이미 `import` 아이콘이었다.
  - #27: 보유 통계 라벨 `육성` → `육성마`(좁은 라벨). 탭은 `육성 우마무스메`·`서포트 카드` 그대로.
- (계약 변경, 추가만 · T07 요청 · 총괄 승인 2026-12-16) `ownership.error`(보유 데이터 불러오기 오류, 없으면 null)와 `ownership.retry()`를 공개했다. 불러오기가 실패하면 ready만 false로 남아 덱이 Skeleton에서 멈추던 문제를, 소비자가 오류와 [다시 시도]를 띄우게 해서 푼다. 테스트 `error.test.ts`(실패 → retry → 성공).

- 전체 코드 리뷰 반영(2026-12-15):
  - (중요 I3) 손상된 백업이 기존 데이터를 지우던 문제: `prepareRestore`가 키를 검사하고(문자열·중복 없음·single은 `''`만), IndexedDB `replaceAll`·`migrate`가 실패하면 `tx.abort()`로 되돌린다. fake-indexeddb 재현 테스트(`idb.test.ts`)를 추가했다.
  - 복원 원자성: 백엔드에 `replaceMany`(여러 store를 한 트랜잭션)를 더했다(**계약 변경: StorageBackend**). `storeBackupSlice`는 한 트랜잭션으로 바꾼다. 영역 사이(slice마다 다른 방식)는 `BackupSlice` 계약을 바꾸지 않고, `restoreBackup(..., { storage })`가 가져오기 전 저장소 전체를 떠 두었다가 실패하면 되돌리는 방식으로 묶었다.
  - 보관함(screens) 복원: 새 항목을 먼저 넣고 옛 참조를 나중에 놓는다. 실패한 사진이 있으면 건수를 담아 예외를 던진다(설정 화면 가져오기는 전체를 되돌린다).
  - 깨진 항목 하나가 백업 전체를 막던 문제: 내보낼 때 빼고(`dump`), 가져올 때 keyed store는 그 항목만 건너뛴다.
  - 설정의 '백업 폴더' 행 중복: 백업 섹션의 행을 없애고 데스크톱 설정(T17)의 행 하나로 합쳤다. 두 곳이 `folders-state`의 같은 값을 본다.
  - 사소: 파일 열기 실패 알림, '지금 백업'의 알림이 겹치던 것, 마지막 자동 백업 시각을 KST로 표시, `collection.applyOwnership` payload를 런타임에 정리(범위 밖 돌파는 모름, 잘못된 id는 뺌).

- (총괄 승인, T01 #83 제안) 표시 규칙(DOM-08): ① 보유로 등록한 카드·서포트는 '미출시 포함'과 관계없이 항상 보인다(보유가 곧 출시 증거). ② krDate가 없고 krEstimated가 오늘(KST)보다 7일 이상 지난 항목은 '출시(추정)'으로 보고 숨기지 않는다. 보유 화면 타일에 "출시(추정)" 배지, 예상일은 툴팁. 규칙은 `@uma/domain/kr-release`(순수 함수·단위 테스트. 루트 .gitignore의 `release/`에 걸리지 않게 이름을 kr-release로 했다)에 두고 `@uma/data`의 `isVisible`·`releaseState`가 따른다. 보유 예외까지 넣은 목록은 collection selectors `listedCards`·`listedSupports`로 공개했고, 보유 화면, 목표 RunnerPicker, 가계도, 덱(본육성·인자작·성능 비교·추천 후보)이 쓴다.

- 버그 수정(T07 발견): `ownership.ready`는 hasSupport·supportLB·level을 한 번 불러야 카탈로그 불러오기를 시작해서, 덱 화면으로 바로 들어가면 로딩이 끝나지 않았다. ready가 처음 계산될 때 불러오기를 시작하고, collection `setup`이 앱 시작 때 미리 불러오게 했다. 단위 `ready.test.ts`, e2e "#/deck로 바로 들어가도 로딩이 끝난다".
- 사용자 제보 "라인크래프트" 검색 실패: 원인은 표기 차이(데이터는 인벤 표기 "라인 크라프트")뿐이었다. 가져오기의 직접 추가 목록은 출시·가챠 필터 없이 전체 카드를 보여 준다. 110901·110902에 별칭 "라인 크래프트"를 넣고, 가져오기(T03) 직접 추가 Picker keywords에도 `cardAliases`를 넣었다. 모음 한 글자 차이(래/라 등)를 일반 규칙으로 넓게 잡는 방식은 매/마, 개/가 같은 오탐이 늘어 쓰지 않았다. 새 표기 차이는 별칭으로 더한다.

- 보유 격자를 공용 `uma-image-grid`(T00 #181: 폰에서도 격자가 왼쪽 시작선에 맞음)로 바꿨다. 드로어 안 의상 격자만 `--uma-grid-col: 5rem`으로 칸을 좁힌다.
- 외부 리뷰(2026-12-25) 처리:
  - D283: `storeBackupSlice`는 아는 store가 하나도 없는 자료(null, 배열, 빈 객체 등)와 store 값이 망가진 자료를 거부한다. 전에는 빈 값으로 덮고 성공으로 끝났다. 일부 store만 없는 옛 백업은 지금처럼 복원하고 없는 store는 비운다.
  - D282: `storage.snapshot()`이 사진 store를 먼저 등록한다. 실제 앱은 시작할 때 이미 등록돼 있어 생기지 않던 문제지만 순서에 기대지 않게 했다. 사진 store 정의는 `media-stores.ts`로 옮겼다(공개 이름은 그대로).
  - D284: JSON 항목은 풀기 전에 적힌 크기로 거른다. 크기를 속여도 fflate는 적힌 크기까지만 풀어 따로 막지 않는다.
  - 복원하는 동안 확인 창을 닫거나 다시 시작할 수 없다. 화면을 떠났다 돌아와도 같다.
  - D264: 보유 목록은 조건·보유·목록이 바뀔 때만 다시 거른다.
- R·SR 보유 가정은 한국에 나온 카드에만 쓴다(총괄 결정, 2026-12-24). 확정 날짜 전이거나 예상 상태면 미보유, 출시(추정)이면 보유다. 화면과 selector가 `isAssumedOwned` 하나를 쓴다. 전에는 '미출시 포함'과 'R·SR도 후보에 넣기'를 함께 켜면 안 나온 SR이 덱의 내 칸에 들어갔다.
- 출시 배지: 확정은 "12/29 출시", 예상은 "예상 12/29", 예상일이 7일 지나면 "출시(추정)", 날짜를 전혀 모르면 "출시일 모름"(지금 데이터에는 없음). 올해가 아니면 연도를 붙인다. 직접 보유로 등록한 카드는 배지를 달지 않는다(보유가 곧 출시 증거. R·SR의 보유 가정은 등록이 아니라 배지를 단다). 서랍의 출시일 설명은 보유와 관계없이 적는다(보유를 켤 때 아래 스위치가 움직이지 않게).
- D63: "출시(추정)"의 예상일과 근거를 상세 서랍에 글자로 적는다(배지의 `title`은 폰에서 읽을 수 없음). 육성마는 캐릭터 서랍에 의상별로, SSR 서포트는 서포트 서랍에 적는다. R·SR은 서랍이 없어 배지 툴팁뿐이다.
- D14: 조금씩 그리는 격자가 캐릭터별 48명, 큰 화면 96장에서 멈추던 것을 고쳤다. 끝 표시 요소가 붙을 때와 묶음을 더 그릴 때마다 새로 관찰한다.
- 리팩토링(2026-12-22, 동작 그대로): 보유 화면은 `CardsTab`·`SupportsTab`·`card-list`(거르기)·`progressive`(조금씩 그리기)로, 저장소는 `store-handle`(읽고 쓰는 손잡이)·`restore`(복원 검사)·`image-codec`(썸네일)으로 나눴다.
- (총괄 확정) `collection.applyOwnership`: 합집합, 돌파는 큰 값, `null`은 "모름"(보유 중이면 기존 값 유지, 새 카드는 미입력). 계산용 `ownership.level()`은 미입력을 **0돌**로 본다(02 문서 4.1.1의 "풀돌 취급"을 대체). 화면에는 미입력 배지(점선 마름모)와 ⓘ "돌파를 모르면 0돌로 계산해요".
- (총괄 조정) 자동 백업은 `Platform.backupFolder`(capability `backupFolder`)로 한다. 폴더 고르기·허용 저장은 T17 `Platform.folders` 몫이고, T02는 폴더 바로 아래 `.zip` 이름만 쓰기·목록·지우기. 폴더 미설정이면 `BACKUP_FOLDER_UNSET` 오류 → 화면에 "폴더를 정하지 않았어요" 배지, `platform.folders`가 있으면 [폴더 선택].
- (총괄 결정) 상세 드로어가 격자를 가리는 문제: `@uma/ui` Drawer에 opt-in `docked`를 더했다. 넓은 화면(1024px 이상, `breakpoint.wide`)에서는 본문(`.uma-shell-main`) 오른쪽 여백을 드로어 폭만큼 늘려 옆에 붙는 패널이 되고, 좁은 화면에서는 기존처럼 겹쳐 뜬다. 보유 화면의 두 드로어가 쓴다. ui 갤러리에 "옆 패널 드로어(docked)" 예시.
- T17 병합 후 연결: main은 `registerBackupFolderIpc(handle, () => getFolder('backup'))`로 T17의 보낸 쪽 검사 래퍼를 거쳐 등록한다. [폴더 선택]은 `platform.folders.choose('backup')`.
- 레벨표는 T01 `limit-break.json`(SSR 30/35/40/45/50, SR 25~45, R 20~40)을 그대로 쓴다. R·SR은 계속 "모두 보유, 풀돌 가정"이라 돌파 입력이 없다(selector `supportLB`는 4).
- D40: 겹친 `SingleStore.update`가 앞의 변경을 덮던 것을 고쳤다. single의 쓰기와 백업 복원은 store 이름마다 부른 순서대로 하나씩 돈다(줄은 `createStorage`가 가진다). 앞의 것이 실패해도 다음 것은 돌고, 다른 store는 기다리지 않는다. 읽기와 keyed 접근은 줄에 서지 않고 먼저 줄 선 작업만 기다린다: single의 쓰기만 줄 세우면 기다리던 쓰기가 복원한 값을 덮거나 화면이 이전 값으로 돌아간다. keyed에는 `update`가 없어 읽고 고쳐 쓰는 순서는 쓰는 쪽이 맡는다. 다른 탭과의 동시 수정은 다루지 않는다.
- store `collection` v1에는 SSR만 저장한다. 모르는 id·SSR이 아닌 서포트는 intent에서 건너뛴다.
- 백업 화면은 설정 화면의 "백업" 섹션(`features/shell/src/BackupSection.tsx`). 가져오기는 풀기 → 영역별 확인 대화상자(이 앱에 없는 영역은 "이 앱에 없음") → 교체. 부분 내보내기는 "백업할 것 고르기"에서 끈다.
- 자동 백업 설정은 새 store `shell.backup`(자동 여부·주기 매일/매주·보관 개수·마지막 시각). 기기마다 달라 백업에 넣지 않는다. 파일 이름 `인자공방-자동백업-YYYY-MM-DD.zip`(KST), 같은 날은 덮어쓰고, 보관 개수를 넘는 자동 백업만 지운다(직접 만든 ZIP은 그대로).
- ZIP: `fflate`. 내보내기는 스트리밍(`Zip` + `ZipPassThrough`로 사진은 압축 없이), 가져오기는 `unzipSync`(선언 크기로 한도 검사).
- 별칭은 현행의 세 개(수스즈·터보·크로노)만 카드 id 기준으로 옮겼다. 후속(COL-05, T18 재점검): `cardAliases(id)`·`CARD_ALIASES`를 selectors로 공개하고 목표 RunnerPicker, 가계도 NodeDrawer·RentalDialog·고급 주자, 육성 DeckDialog의 keywords에 넣었다(training에 collection 의존 추가).
- 보유 화면이 첫 메뉴(order 20)가 되어 앱 첫 화면이 `#/collection`이 됐다. E2E 셸 테스트의 첫 화면 기대값을 고쳤다.
- D8: `ownership.retry()`와 보유 화면의 [다시 시도]가 진행 중인 요청에 합쳐져, 그 요청이 실패하면 누른 것이 사라지던 것을 고쳤다. 누르면 오류를 비우고(로딩 표시) 새로 불러온다. 이전 요청의 늦은 실패는 무시한다(`useLoad`의 retry와 같은 방식).

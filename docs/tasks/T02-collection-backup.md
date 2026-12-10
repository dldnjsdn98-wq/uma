# T02 보유 관리 · 백업

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ⬜ 대기 | T00, T01 | COL-01~06, BAK(새 ZIP 형식만), 02 문서 4.1·4.2 | `feat/t02-collection-backup` |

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

## 열린 질문

- (작업 중 기록)

## 결정 기록

- (작업 중 기록)

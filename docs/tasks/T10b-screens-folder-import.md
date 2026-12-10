# T10b 스크린샷 폴더 자동 가져오기 (데스크톱)

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| 🟦 진행 | T10, T17(병합됨) | SCR-01(데스크톱 선택 범위) | `feat/t10b-screens-folder-import` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T10b-screens-folder-import.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t10b-screens-folder-import로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

데스크톱에서 게임 스크린샷 폴더를 한 번 지정하면, 새로 생긴 이미지가 보관함에 자동으로 들어온다. T10이 보류한 선택 범위다(T10 결정 기록 참고).

## 범위

- **계약(총괄 확정, 추가만)**
  - `platform.folders`의 종류에 `'screenshots'`를 더한다: `choose('screenshots')`, `open('screenshots')`, `get()`의 `screenshots: string | null`.
  - `platform.folderWatch?`(capability `folderWatch`, 데스크톱만): `{ start(onFiles: (files: File[]) => void): () => void }`. 설정된 screenshots 폴더 **바로 아래**(하위 폴더 제외)에 새로 생긴 `.png`·`.jpg`·`.jpeg`·`.webp`만, 파일 크기 상한(예: 30MB) 안에서 알린다. 경로는 렌더러에 넘기지 않고 이름과 바이트만 넘긴다.
  - main: 감시는 `fs.watch` 또는 chokidar 중 가벼운 쪽. 쓰기가 끝날 때까지 기다린다(크기 안정 확인). 앱 시작 전에 있던 파일은 가져오지 않고, 마지막 가져온 시각 이후 것만 가져온다.
- **보관함(T10 코드)**: 설정 > 보관함(또는 보관함 화면 메뉴)에 [스크린샷 폴더 지정]과 자동 가져오기 켜기/끄기(기본 끔). 켜져 있으면 `addScreens(deps, files, 'folder')`로 넣는다. 같은 파일 중복 방지(이름+크기+수정 시각 해시).
- 웹·안드로이드에서는 메뉴를 숨긴다(`platform.has('folderWatch')`).
- docs/06 platform 줄, T10·T17 지시서 결정 기록에 한 줄씩.

## 완료 기준

1. main 쪽 단위 테스트: 확장자·크기·하위 폴더·쓰기 중 파일·앱 시작 전 파일 걸러내기
2. 보관함 단위 테스트: 자동 가져오기 켬/끔, 중복 방지
3. 데스크톱 e2e(가능하면): 임시 폴더에 PNG를 넣으면 보관함 개수가 늘어남
4. `/security-review`에서 경로 이탈·임의 파일 읽기 문제 없음
5. `pnpm test`, `pnpm lint`, `pnpm typecheck` 통과

## 범위 밖

- 게임 화면 실시간 캡처(T04), 사진 인식(T03)

## 열린 질문

- (작업 중 기록)

## 결정 기록

- 계약 모양은 총괄이 정했다(2026-12-10): folders에 'screenshots' 추가 + folderWatch 신설.

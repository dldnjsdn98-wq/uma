# T16 크롬 확장: 인벤 친구 필터

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ⬜ 대기 | T01 | EXT-01~03 | `feat/t16-extension` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T16-extension.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t16-extension로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

인벤 친구 목록 페이지에 흰 인자 수·GⅠ 승수·기간 필터를 붙이는 확장을 다시 만든다.

## 범위

- `apps/extension`(MV3, storage 권한, `uma.inven.co.kr/dataninfo/friends/*`), 공용 인자 분류 사전·정규화(`packages/core`, `packages/data`) 사용
- 필터: 흰 인자 수, GⅠ 승수, 기간, **청·적인자 조건 추가**, 초상화 표시
- 패키징 스크립트(zip)

## 만들 위치

`apps/extension`

## 참고 자료

`docs/01-기능명세.md` 16장, `legacy/chrome-extension/`

## 계약

- 사용: 인자 분류 사전(T01)

## 완료 기준

1. 인벤 페이지 HTML fixture로 파싱·필터 테스트
2. 실제 페이지 수동 확인(사용자)

## 범위 밖

- 앱 안 친구 검색 탭(옮기지 않음)

## 열린 질문

- (작업 중 기록)

## 결정 기록

- (작업 중 기록)

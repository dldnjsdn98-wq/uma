# T04 게임 화면 실시간 인식

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ⬜ 대기 | T03 (T00 Platform) | CAP-01~07, IMP 변경 상자 | `feat/t04-screen-capture` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T04-screen-capture.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t04-screen-capture로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

데스크톱 앱이 게임 창을 캡처해 보유 목록·서포트(+돌파)·인자를 실시간으로 인식하고, 공통 검토 패널에서 확인 후 반영한다.

## 범위

- `packages/platform` electron: `desktopCapturer` 창 선택·기억, 캡처 스트림 / web: `getDisplayMedia`
- `packages/capture`: `FrameSource`(창 캡처·화면 공유·영상 파일·이미지), 샘플러(초당 2~4, 변화 없으면 건너뜀), 게임 영역 자동 자르기, 화면 프로필(해상도·비율별 레이아웃, 데이터 파일)
- `ScreenRecognizer` 등록 구조 + 화면 판별기(보유 목록 / 서포트 목록·상세 / 인자 상세 / 스킬 구입 / 기타)
- 인식기: 말 보유(ORB + 위치 추적 중복 제거), 서포트 + **돌파 아이콘 인식**, 인자(스크롤 추적 + OCR + 별 수 + 프레임 다수결)
- `features/import`에 실시간 진입·공통 검토 패널(CAP-07): 후보·일치도·프레임 썸네일, 자동 선택 기준값, 반영 전 변경 요약
- 인자 결과는 `factors.addIndividual` intent로 보냄(T12 전에는 임시 저장)

## 만들 위치

`packages/{capture,platform}`, `packages/vision`(판별기·돌파·추적·다수결 추가), `packages/features/import`

## 참고 자료

`docs/01-기능명세.md` 17장, T03 엔진 README

## 계약

- 내놓음: FrameSource, ScreenRecognizer 등록 API, 화면 프로필 형식 — T15가 육성 화면 인식기를 추가해 재사용

## 완료 기준

1. 게임 화면 녹화 fixture를 재생해 보유·돌파·인자 인식 정확도 측정표(화면 종류별)
2. PC 클라이언트 실제 창으로 수동 확인(사용자 협조)
3. 프레임 처리 중 UI 프레임 드롭 없음(Worker·OffscreenCanvas)
4. 화면과 프레임을 디스크에 저장하지 않음(사용자가 스냅샷을 요청한 경우만)

## 범위 밖

- 육성 화면(T15), 스킬 구입 화면 상세 처리(T13)

## 주의

- **착수 전 필요**: 사용자에게 PC 클라이언트 녹화 샘플(보유 목록, 서포트 목록·상세, 인자 상세) 요청.
- 게임 입력 자동화·메모리 접근 금지.

## 열린 질문

- (작업 중 기록)

## 결정 기록

- (작업 중 기록)

# T19 안드로이드 실시간 인식·알림

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ⬜ 대기 | T04, T15 (T00 셸, T03 엔진) | TRN-07, CAP-01~07, 02 문서 2.4, 결정 17 | `feat/t19-android-live` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T19-android-live.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t19-android-live로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

폰에서 게임을 하는 동안 안드로이드 앱이 게임 화면을 읽어 **실시간으로 알려 준다.** 육성 중 스킬 힌트·진행·남은 서포트 이벤트·이벤트 선택지 결과를 게임 위에 떠 있는 패널로 보여 주고, 보유·인자 실시간 인식도 지원한다. iOS는 하지 않는다.

## 범위

- `apps/android`: Capacitor 프로젝트(공용 렌더러 번들 사용), minSdk 29 이상, targetSdk 최신
- Kotlin 플러그인
  - `ScreenCapturePlugin`: MediaProjection 허락 요청, 포그라운드 서비스(type `mediaProjection`, 상시 알림), 축소 프레임(초당 1~3장, 변화 없으면 건너뜀)을 공급
  - `OverlayPlugin`: `SYSTEM_ALERT_WINDOW` 권한 안내, 떠 있는 버블(배지) + 접이식 패널(작은 WebView로 공용 오버레이 라우트 표시), 크기·투명도·위치 기억, 화면 회전 대응
  - `NativeOcrPlugin`: ML Kit 한국어 텍스트 인식 → `OcrEngine` 구현
- `packages/platform` android 구현, `packages/capture`에 `FrameSource` android 구현
- 폰 화면 프로필(세로, 주요 해상도·비율) 데이터 추가 — T04 형식 그대로
- `features/training` 오버레이 라우트를 폰 크기에 맞춤(TRN-07: 버블 배지, 이벤트 화면 감지 시 선택지 자동 펼침, 알림 방식 설정)
- CAP 실시간 보유·인자 인식을 폰에서 실행: 게임 화면에서 스크롤 → 버블에 "N종 발견" → 앱으로 돌아와 공통 검토 패널(CAP-07)에서 확인
- 권한·배터리 최적화 예외(삼성 등) 안내 화면
- APK 빌드·서명(개발 키) 스크립트, GitHub Releases 업로드용 CI(선택)

## 만들 위치

`apps/android`, `packages/platform`(android), `packages/capture`(android FrameSource), `packages/vision`(OcrEngine 네이티브 어댑터), `packages/features/training`(오버레이 라우트 반응형)

## 참고 자료

`docs/02-리빌드-기획.md` 2.4, `docs/01-기능명세.md` 17장·20장, T04·T15 README(FrameSource, ScreenRecognizer, 오버레이 라우트)

## 계약

- 사용: FrameSource, ScreenRecognizer, OcrEngine, 오버레이 라우트, `activeGoalProfile`
- 내놓음: Platform android, FrameSource android, OcrEngine(ML Kit) — **기존 인터페이스를 바꾸지 않고 구현만 추가**한다. 바꿔야 하면 계약 변경 절차

## 완료 기준

1. 실기기에서 게임 화면 캡처가 검은 화면 없이 되는지 확인(FLAG_SECURE 여부) — **가장 먼저 확인하고 결과를 결정 기록에 남긴다**
2. 폰 육성 녹화 fixture 재생 시 힌트·이벤트 인식 정확도가 PC(T15)와 같은 수준(표)
3. 게임 플레이 중 버블·패널이 동작하고, 30분 육성 동안 서비스가 끊기지 않음(사용자 확인), 발열·배터리 사용 측정
4. 프레임을 저장·전송하지 않음(코드 검토 + 네트워크 권한 없음 또는 최소)
5. ZIP 백업으로 PC 앱과 기록·보유 데이터를 주고받기
6. APK 설치 안내 문서(권한 허용 순서 포함)

## 범위 밖

- iOS, 접근성 서비스를 이용한 게임 조작(금지), 서버 동기화, Play 스토어 등록(검토만)

## 주의

- 안드로이드 SDK·Gradle 다운로드에 네트워크 허용 목록 추가가 필요할 수 있다(dl.google.com, maven.google.com 등). 막히면 환경 설정을 요청한다.
- 실기기 테스트는 사용자 협조가 필요하다. 빌드한 APK와 확인 체크리스트를 사용자에게 전달한다.
- Android 14 이상은 캡처 세션마다 허락이 필요하고, 포그라운드 서비스 유형 선언이 필수다.

## 열린 질문

- (작업 중 기록)

## 결정 기록

- **두 단계로 나눈다**(총괄, 2026-12-10). 1단계(T15와 무관): Capacitor 프로젝트, Kotlin 플러그인 3종, android Platform·FrameSource, 폰 프로필 틀, 권한 안내 화면, CI APK 빌드(아티팩트). 2단계(T15 병합 후): 육성 도우미 오버레이 라우트 연결, CAP 실시간 인식, 실기기 확인. 실기기 확인은 `docs/07-실기기-연결-준비.md` 순서를 따른다.

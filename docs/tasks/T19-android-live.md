# T19 안드로이드 실시간 인식·알림

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ✅ 1·2단계와 후속 병합(PR #22·#24·#45·#48·#55·#73·#82·#101·#107·#111·#120) · 실기기 통과: 전체 화면 공유 위 상태 표시줄 자리 남김(#101, APK 108), 버블 지킴이·큰 백업 조각 저장(#120, APK 111) | T04, T15 (T00 셸, T03 엔진) | TRN-07, CAP-01~07, 02 문서 2.4, 결정 17 | `feat/t19-android-live` |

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

- ~~(1단계, 총괄) 기능 코드가 네이티브 OCR을 고르는 방법~~ → 결정: 앱 주입(아래 2단계 결정). 원래 질문: 지금은 `@uma/platform`의 `createAndroidOcr(bridge)`로만 만든다. 2단계에서 육성 도우미·CAP가 `has('nativeOcr')`일 때 이것을 쓰려면 (가) `Platform.ocr?: OcrEngine` 추가(계약 변경) 또는 (나) 앱(`apps/android`)이 만들어 runtime에 주입, 중 하나가 필요하다. 2단계 착수 전에 정한다.
- ~~(1단계, 총괄·T15) 오버레이를 Platform에 넣는 모양~~ → 총괄 예고(2026-12-10): T15가 `platform.overlay?`(`open(page, opts)`·`close()`·`setClickThrough(on)`·`onState(cb)`·`publish(page, data)`, 패널 쪽 `subscribeOverlay(page, cb)`)를 더한다. 1단계는 같은 모양의 임시 타입 `PlatformOverlayDraft`로 구현했고, T15 병합 뒤 main을 합칠 때 공용 정의로 바꾼다. `SCREEN_KINDS` `training-*`·`ScreenLayout.regions?`도 그때 폰 프로필 틀에 자리만 둔다.

## 결정 기록

- **두 단계로 나눈다**(총괄, 2026-12-10). 1단계(T15와 무관): Capacitor 프로젝트, Kotlin 플러그인 3종, android Platform·FrameSource, 폰 프로필 틀, 권한 안내 화면, CI APK 빌드(아티팩트). 2단계(T15 병합 후): 육성 도우미 오버레이 라우트 연결, CAP 실시간 인식, 실기기 확인. 실기기 확인은 `docs/07-실기기-연결-준비.md` 순서를 따른다.
- **1단계 구현 결정**(2026-12-10, T19 1단계)
  - **틀**: Capacitor 9.1.0(공용 렌더러 `@uma/app` 번들을 WebView에), AGP 9.4.1 내장 Kotlin, minSdk 29 · compileSdk/targetSdk 37. Capacitor CLI 9는 Node 24가 필요해 안드로이드 CI만 Node 24를 쓴다. 플러그인은 npm 패키지로 나누지 않고 앱 모듈 안 Kotlin 클래스로 두고 `MainActivity.registerPlugin`으로 등록한다.
  - **로컬 빌드 불가 → CI로 검증**: 이 환경은 `dl.google.com`이 막혀 있고 `maven.google.com`도 그쪽으로 넘어가 SDK·AndroidX·ML Kit를 받을 수 없다(총괄에 알림). Gradle 빌드·Kotlin 단위 테스트는 `.github/workflows/android.yml`에서 돈다. 안드로이드 API를 쓰지 않는 순수 Kotlin(FrameGate·FrameMailbox·OverlayGeometry)은 로컬 JVM에서도 테스트했다.
  - **프레임 전달**: 네이티브가 VirtualDisplay를 짧은 변 720px로 만들고(회전·단일 앱 캡처 크기 변화 시 resize), 초당 fps장만 보고, 16×16 회색조 서명 차 1.5 미만이면 건너뛴다(T04 샘플러와 같은 기준). 보낼 프레임만 JPEG(품질 90, 선택 PNG) base64로 메모리 한 장에 둔다. JS는 `nextFrame(afterSeq)`로 당겨 간다(밀리면 중간 프레임은 덮어씀). 화면이 멈춰 새 그림이 안 오면 2초마다 마지막 프레임을 새 순번으로 다시 올린다(다수결 표).
  - **공유 계약 그대로**: `Platform`·`FrameSource`·`OcrEngine`에 필드를 더하지 않았다. 안드로이드 캡처는 `picker: 'browser'`(시스템 허락 창이 고름, `listSources()`는 빈 배열), `FrameSourceKind 'android'`는 T04가 이미 둔 값. 오버레이는 T15 예고 모양의 임시 `PlatformOverlayDraft`(Platform 인터페이스는 그대로, `AndroidPlatform` 반환 타입에만 붙음), 권한 안내는 앱이 `AndroidBridge`로 직접 다룬다. 새 공개 API는 추가만: `createAndroidPlatform`(임시 `overlay` 포함)·`createAndroidOcr`·`ANDROID_CAPTURE_DEFAULTS`·`AndroidBridge`(platform), `androidFrameSource`·`loadPhoneProfiles`(capture), `createNativeOcr`(vision), `bytesToBase64`·`base64ToBytes`(core).
  - **개인정보·규칙**: INTERNET 권한을 두지 않는다(앱 화면은 APK 번들을 WebView가 직접 읽음; 라이브러리가 끌고 오는 INTERNET·ACCESS_NETWORK_STATE도 병합에서 뺀다 — 2026-12-15 결정 기록). `allowBackup=false`, 클라우드 백업·기기 이전에서 앱 데이터를 제외(옮길 때는 ZIP 백업). 캡처 서비스는 `exported=false`, 상시 알림에 [중지]. 접근성 서비스·입력 주입 없음. 패널 WebView는 `https://appassets.androidplatform.net`(APK 번들)만 열고 이동·외부 요청을 막으며, 네이티브 다리는 그 출처에만 넣는 `WebViewCompat.addWebMessageListener`를 쓴다(`addJavascriptInterface` 안 씀).
  - **캡처 점검(완료 기준 1 준비)**: 폰 준비 화면의 [시험] → 게임으로 가서 몇 초 → [확인]. 앱이 백그라운드여도 네이티브 서비스가 본 프레임 수와 거의 검은 프레임 수(평균 밝기 < 10, 표준편차 < 4)만 센다(그림은 남기지 않음). 결과 "검은 화면 M/N"이면 FLAG_SECURE.
  - **폰 프로필 틀**: T04 `default.json`은 건드리지 않고 `profiles/phone.json`에 18:9·20:9·21:9(portrait-tall 복사본, 보정 필요)를 따로 둔다. 19.5:9는 `portrait-tall`. 가장 가까운 비율이 고르므로 함께 넘기면 된다.
  - **CI 액션**: 공식 액션을 주 버전으로 고정(checkout·setup-node·setup-java·gradle/actions/setup-gradle·cache·upload-artifact @v4). `android-actions/setup-android@v3`는 러너의 `sdkmanager --licenses`에서 실패해 빼고, 러너에 깔린 SDK(+ Gradle 자동 설치)를 쓴다.
  - **서명·버전**: PR 실행은 공용 키에 손대지 않고 그 실행에서만 쓰는 임시 키로 서명한다(보안 검토: 포크 PR이 캐시에서 키를 빼 갈 수 있음). main push·수동 실행은 비밀값 `ANDROID_DEV_KEYSTORE_B64`가 있으면 그 키, 없으면 Actions 캐시에 둔 개발 키(처음 실행 때 생성)로 서명한다. 키 파일은 커밋하지 않는다. `versionCode` = 실행 번호(덮어 설치 가능). 캐시는 브랜치마다 따로라 main에서 처음 만든 APK는 키가 달라 지우고 다시 설치해야 한다 → 고정하려면 비밀값 등록(README).
  - **남은 한계(2단계에서 본다)**: ~~오버레이 창은 앱 프로세스에 붙어 있어 캡처 서비스 없이 앱을 오래 백그라운드에 두면 시스템이 거둘 수 있다~~ → 버블 지킴이로 대비(아래 결정 기록 2026-12-14). ~~ZIP 저장은 base64 한 번에 넘겨 큰 백업(사진 많음)은 메모리를 많이 쓴다~~ → 조각 저장(같은 항목). APK 약 100MB(공용 데이터·이미지 포함).
- **2단계 구현 결정**(2026-12-11, T15 병합 뒤)
  - **OCR은 앱 주입**(총괄 결정, 2026-12-10): `Platform` 계약은 그대로 두고 `@uma/workers/ocr`에 `setOcrProvider(provider | null)`을 더했다. `apps/android` 진입점이 `setOcrProvider(() => createAndroidOcr(bridge))`로 ML Kit 엔진을 넣고, 기능 코드(육성·가져오기·인자·구입장)는 지금처럼 `ocrEngine(base)`로 받는다. 공급자가 없으면 tesseract.js(데스크톱·웹 그대로).
  - **오버레이 = 공용 `PlatformOverlay`**(T15 `types.ts`): 1단계 임시 타입 `PlatformOverlayDraft`·`OverlayStateDraft`·`AndroidPlatform`을 지웠다. 안드로이드 `platform.overlay`: `open('training', { clickThrough })` = 버블 띄우기 + 클릭 통과 맞추기 + 패널 펼치기, `close` = 버블·패널 내리기, `onState` = `{ open: 버블 표시, clickThrough }`, `publish` = 패널로 보내고 마지막 값을 기억해 패널이 'ready'를 보내면 다시 보냄.
  - **패널 = T15 오버레이 그대로**: `overlay.html`이 `mountTrainingOverlay(root, platform, { subscribe })`를 부른다. 패널 WebView는 앱과 출처가 달라 BroadcastChannel이 닿지 않으므로 T15 진입점에 구독 함수 주입(`MountOverlayOptions.subscribe`, 추가만)을 더하고, 패널은 네이티브 다리 메시지로 받는다. 패널의 닫기·클릭 통과 단추는 네이티브로 가고, 네이티브가 상태(`state`)를 패널에 돌려준다. 클릭 통과 중에는 패널을 누를 수 없으므로 **버블 길게 누르기**로 끈다.
  - **CAP 실시간 인식**: 육성(T15)·가져오기(T04)의 `startLive`가 모두 `platform.capture.start()`(picker 'browser')를 쓰므로 안드로이드에서는 `androidFrameSource` → 기존 파이프라인 → `registerTrainingRecognizers`·기본 인식기 → `entryFromRecognition`·`replay`로 그대로 이어진다(기능 코드 수정 없음). 앱이 뒤에 있어도 돌도록 WebView 렌더러 우선순위를 IMPORTANT로 둔다(파이프라인은 타이머가 아니라 네이티브 콜백·Worker 메시지로 돈다).
  - **"N종 발견"·이벤트 알림(TRN-07 일부)**: `@uma/feature-import/selectors`의 `liveFound`(추가, 읽기 전용: 인식 중인지·검토 목록 종류 수)를 앱이 읽어 버블 배지 "N"으로 띄우고, 처음 발견하면 버블을 띄운다. 육성 오버레이 값에 이벤트가 생기면 패널을 저절로 펼치고 배지 "!". 알림 방식 설정(소리·진동 등)은 하지 않았다(실기기 확인 뒤 필요하면).
  - **폰 육성 프로필(추정치)**: `phone.json`에 19.5:9(`portrait-tall`)·18:9·20:9·21:9의 `training-*` 5종을 넣었다. PC 9:16 레이아웃이 폭에 맞춰 세로 가운데 놓인다고 보고 y·높이만 비율로 옮긴 값이라 **실기기 보정 필요**. `loadScreenProfiles()`가 이제 `default.json` + `phone.json`을 합친다(`mergeProfiles`: 같은 id는 없는 화면 종류만 더하고 기존 값을 덮어쓰지 않음). 데스크톱·웹은 9:16이 고르므로 영향 없음.
  - **흰 화면 재발 방지**(총괄 수정 1eadff2 반영): JS `registerPlugin` 이름이 Kotlin과 달라(Device ↔ UmaDevice) 시작이 실패하던 1단계 버그. `plugin-names.test.ts`가 플러그인 이름에 더해 **JS에서 부르는 메서드가 그 Kotlin 플러그인의 `@PluginMethod`인지**도 검사한다. 시작 실패는 오류 화면(main().catch).
  - **WebView 디버깅은 디버그 빌드에서만**: `capacitor.config.json`의 `webContentsDebuggingEnabled: false`를 지워 Capacitor 기본값(APK가 debuggable일 때만 켬)을 쓴다. 개발용 APK는 `chrome://inspect`로 볼 수 있고 릴리스 빌드는 꺼진다.
- **완료 기준 1 통과: 게임이 화면 캡처를 막지 않는다**(실기기, 2026-12-11, APK #12 = 1eadff2). 폰 준비 > 화면 캡처 점검 결과 "정상 720×1680 · 223장", 검은 프레임 0 → FLAG_SECURE 없음. 축소 프레임 720×1680은 **21:9**(폰 원본 약 1080×2520)이라 `phone-21x9` 프로필이 고른다(테스트로 고정). 2단계 폰 프로필은 21:9를 우선 보정한다(육성 화면 영역은 아직 추정치). 기종·Android 버전: (사용자 확인 후 기록)
  - **버블·패널은 안전 영역 안에**(실기기 2차 피드백): 위치·크기를 화면 전체가 아니라 시스템 막대·노치(컷아웃)를 뺀 영역으로 맞춘다(`OverlayGeometry.inset`, 보이지 않는 막대 자리도 비움 — 몰입 모드 게임에서도 노치를 덮지 않게). 메인 앱의 상단바 겹침은 총괄 수정(`fitWebViewToSafeArea`·`setSystemBars`)을 main에서 받아 살린다.
- **1단계 실기기 체크리스트 완료**(실기기 3차, 2026-12-11, APK #15 = ddc34a6): 설치·권한, 캡처 점검(검은 프레임 0), 상시 알림·[중지], 버블 이동·위치 기억, 패널 펼침·이동·크기·밖 터치 통과, 회전, 패널 버튼([점검]), 안전 영역·하단 탭·막대 색, 백업 ZIP 저장 모두 통과.
- **시스템 뒤로가기**(사용자 요청, 2026-12-11): 전에는 뒤로가기를 처리하는 곳이 없어 앱이 바로 뒤로 갔다. `MainActivity`가 `OnBackPressedCallback`으로 받아 ① 페이지에 `uma:back`(cancelable)을 보내 떠 있는 층이 닫혔으면 끝 ② `webView.canGoBack()`이면 `goBack()`(공용 라우터는 pushState + hashchange라 그대로 이전 화면) ③ 첫 화면이면 기본 동작(앱을 뒤로). 판단은 `BackNavigation`(순수 함수, JVM 테스트). `@uma/ui` `layers.ts`가 `uma:back`을 들어 맨 위 층(대화상자·드로어·팝오버·명령 팔레트)을 ESC와 같이 닫는다(웹·데스크톱에는 이 이벤트가 오지 않아 영향 없음). 안드로이드에는 앞으로가기 제스처가 없어 다루지 않는다.
- **버블 다시 띄우기**(실기기 APK #22 피드백, 2026-12-11): 패널 닫기로 버블을 닫으면 다시 띄울 길이 없었다(육성 [오버레이 열기]·보유 첫 발견 자동 표시뿐, 폰 준비 화면은 앱 안에서 들어갈 길이 없음). ① 캡처 중 상시 알림에 **[버블 띄우기]**(버블이 꺼져 있고 권한이 있을 때만, 버블 상태가 바뀌면 알림을 다시 그림) ② **설정 > 폰 > 폰 준비 [열기]**(안드로이드에서만, `ANDROID_SETUP_HASH`)에서 [버블 띄우기]. ③ 패널·버블을 닫으면 네이티브 `state`(shown:false) → `platform.overlay.onState` → 육성 `overlayState.open=false`로 동기화됨을 테스트로 확인(육성 화면 버튼이 [오버레이 열기]로 돌아감). 테스트: 알림 판단 JVM, 설정 행, 동기화(platform·training), 알림 동작이 onStartCommand에서 처리되는지(plugin-names).
- **연결하면 버블이 사라짐**(APK #22 추가 보고): 캡처 허락 창 등으로 시스템이 버블 창을 떼어 내도 앱은 참조를 붙잡고 있어 `show()`가 "이미 떠 있음"으로 끝났다. 버블에 붙음 상태 감시(`OnAttachStateChangeListener`)를 달아 시스템이 떼어 내면 참조를 버리고 상태를 알리며, `removeView`는 이미 떨어진 창이면 무시한다. **캡처 중에는 버블을 유지**: 캡처 서비스가 시작되면 버블을 띄우고(네이티브), 가져오기는 화면을 읽기 시작하면 발견 0건이어도 버블을 띄운다(배지는 발견이 있을 때만).
- **인식 0건 진단**: 보유·서포트 스크롤에서 0건은 폰 프로필이 추정치라 예상된 결과일 수 있다. 설정 '개발 중 기능'을 켜면 안드로이드 가져오기 상태 줄에 마지막 프레임의 `화면 종류 · 프로필 · 크기 · 게임 영역`이 보인다(판정 점수는 엔진이 내지 않아 프로필·영역으로 대신, 프레임은 남기지 않음). 폰 녹화 → 프레임 추출(720폭으로 줄임) → `measure` → `phone.json` 보정 절차를 `fixtures/capture/recordings/README.md`에 폰 기준으로 더했다.
- **폰 게임 영역 자동 자르기**(총괄 지시·사용자 승인, 2026-12-11, 해상도 전체 커버 1단계): 네이티브 캡처 서비스가 프레임에서 실제 게임 영역을 찾아 **잘라서** 보낸다(`GameArea`, 순수 함수 + 합성 프레임 JVM 테스트). 가장자리부터 걷는 띠: 거의 전부 어두운 줄(레터박스·노치 여백, 최대 25%), 그리고 시스템 막대 두께 힌트(`status_bar_height`·`navigation_bar_height`·디스플레이 컷아웃, 프레임 크기로 환산 +30%) 안에서 60% 이상 어둡거나 한 색인 줄(상태 표시줄 시계·아이콘, 제스처 막대 허용). 힌트 밖의 색 띠는 게임 머리줄일 수 있어 걷지 않는다. 남은 영역이 절반 이하이거나 가운데가 거의 검으면(로딩) 자르지 않는다. 같은 값(±2px)이 3프레임 이어지면 고정하고 회전·크기 변화(resize)에서 다시 찾는다. **공유 계약 변경 없음**: 파이프라인은 잘린 프레임을 그대로 받아 그 비율로 프로필을 고른다(기존 `detectGameArea`는 남은 검은 띠만 더 걷는다). 프레임 메타에 `area`·`fullWidth`·`fullHeight`(추가), `androidFrameSource().gameArea()`(진단용), 점검 화면 [확인] 결과에 게임 영역 크기, 가져오기 진단 줄에 `원본 → 게임 x,y W×H(비율) · 화면 종류 · 프로필`. 레이아웃 계산(기준점·비율 대응)과 판정 지점 주변 탐색은 T04 몫.
- **클릭 통과 UX**(실기기 APK #35 피드백, 2026-12-11): 패널의 클릭 통과 단추가 사이드바 탭처럼 보였고, 켜면 패널이 눌리지 않는데 끄는 방법(버블 길게 누르기)을 알 수 없었다. ① 전용 아이콘(`click-through` = Lucide PointerOff, `IconName` 추가)과 상태에 따른 이름([클릭 통과 켜기]/[클릭 통과 끄기], `aria-pressed`) ② 켜져 있으면 오버레이 상단에 띠 "클릭 통과 중 · 버블을 길게 눌러 끄기"(데스크톱은 "육성 화면에서 끄기"), 도움말도 플랫폼별(`m.clickThroughHelp(kind)`·`m.clickThroughOffHint(kind)`) ③ 버블: 클릭 통과 중 강조색 테두리 + 아이콘 흐리게, 접근성 이름 "클릭 통과 중. 길게 눌러 끄기" ④ 처음 켤 때 토스트 "클릭 통과 중 · 버블을 길게 눌러 끄기" 한 번, 버블 길게 누르기로 바꿀 때 "켜짐/꺼짐". 판단은 `ClickThroughUi`(순수 함수, JVM 테스트).
- **패널에 가져오기 카드**(사용자 요청, 2026-12-11): 버블 패널에는 육성 도우미만 있어 가져오기 중 판정 상태를 보려면 게임을 떠나야 했다. 인식 중이면 패널 위쪽에 카드(화면 종류·발견 수 우마무스메/서포트/인자·[일시정지]/[다시 시작], 개발 중 기능이면 진단 줄). 버블 배지와 같은 상태(`@uma/feature-import/selectors`의 `liveStatus`, 숫자·이름만)를 `overlay.publish('imports', …)`로 보낸다. **계약 변경(추가)**: `OverlayPage`에 `'imports'`, intent `imports.setPaused({ paused })`(받는 쪽 import). 패널 메시지에 `imports-pause`(패널 → 앱).
- **자르기 진단 보강**(실기기 APK #35: 원본 720×1680 → 게임 0,40 720×1640): 위 40줄만 걷고 아래는 그대로였다. 아래: 제스처 막대 기기에서 전체 화면 게임은 바 영역까지 그리므로(투명 제스처 막대) 띠가 없어 걷지 않는 게 맞다. 위 40줄 = 상태 표시줄 두께 힌트와 같다 → 실제 검은 상태 표시줄일 수도, 게임 상단이 단색이라 막대 규칙에 걸렸을 수도 있다. 이를 가리도록 진단 줄에 **가장자리별 자른 이유**(`[위 40(검정 n·막대 m)]`: 검정 = 거의 검은 줄, 막대 = 시스템 막대 두께 안에서 60% 이상 한 색이라 걷은 줄)를 더했다. 오늘 밤 녹화(상태 표시줄 보이는지)와 함께 보고 막대 규칙을 조인다. T04가 판정 실패 진단으로 `FrameInfo.probeHits: { kind, hit, total }[]`를 내면 진단 줄 끝에 "후보 owned-cards 2/3, …"로 붙는다(자리 마련).
- **패널 크기 조절 안 됨**(실기기 APK #35): 오른쪽 아래 손잡이가 보이지 않는 28dp 영역이었고, 패널 오른쪽 끝이 화면 가장자리에 가까우면 시스템 뒤로가기 제스처 영역과 겹쳐 끌기를 가로챘다. 또 크기를 화면 안으로 맞출 때 x를 옮기면서 창 위치에는 반영하지 않았다. → 보이는 빗금 손잡이(20dp) + **48dp 터치 영역**, 손잡이·옮기기 막대에 `systemGestureExclusionRects`, 크기 계산은 `OverlayGeometry.resized`(왼쪽 위 고정, 최소 200dp, 안전 영역 끝에서 자름, JVM 테스트). 회전은 게임이 세로 전용이라 생략.
- **폴드 펼친 화면**(실측 APK #35: 원본 720×798 → 게임 0,0 720×798(0.9023) · other · 프로필 없음): 게임은 태블릿 배치가 아니라 세로 UI를 가운데 두고 좌우를 **배경 아트**로 채운다(검은 여백 아님) → 띠 자르기로는 못 잡는다. ① 남은 영역이 넓으면(폭/높이 > 0.7) **가운데 9:16 기둥**을 게임 영역으로 내고, 예상 경계 ±15% 안에서 세로 경계선(열 사이 밝기 차 합이 큰 곳, 줄마다 평균 24 이상)을 찾아 양쪽이 예상 폭 ±8%로 맞으면 x를 보정, 아니면 가운데 정렬(`GameArea.pillar`, 합성 프레임 JVM 테스트). 진단 줄 이유에 `기둥 x+w(경계 보정|가운데)`. T04 판정 점수로 기둥·전체를 고르게 두 후보를 넘기는 방식은 파이프라인 계약이 필요해 이번엔 네이티브가 기둥으로 자른다(필요하면 T04와 후속). ② 캡처 크기 기준을 "짧은 변 720"에서 **"게임 영역 폭 720"**(게임 폭 ≈ min(화면 폭, 높이×9/16)), 긴 변 상한 1920으로. 폰 세로는 그대로(720×1560·720×1680), 폴드 펼침(예 1812×2008)은 720×798 → 1154×1280(기둥 449 → 720폭).
  - **T04와 인터페이스 맞춤**(총괄, 2026-12-11): 기둥은 네이티브가 **자르지 않고** 영역 후보로 보낸다(프레임 메타 `candidates`, 보낸 프레임 좌표). `androidFrameSource().areaCandidates(): NormRect[]`(프레임 정규화 [x,y,w,h])가 T04 파이프라인 옵션 `areaCandidates?: () => NormRect[]`에 그대로 들어간다. T04 옵션이 main에 들어오면 `startLive`에서 `areaCandidates: () => source.areaCandidates?.() ?? []`로 연결한다.
  - **정정 — 기둥 아님**(총괄이 펼친 화면 녹화 1080×1200 확인, 2026-12-11): 게임은 가운데 기둥이 아니라 **높이 기준 배율에 UI를 좌우 가장자리에 붙이는** 배치다(제목 띠·HUD 왼쪽 끝, 서포트 아이콘·SKIP 오른쪽 끝). 게임 영역은 전체 화면(상태 표시줄만 제외)이고 레이아웃은 T04가 가로 기준점으로 처리한다. → 위 ①의 기둥 찾기는 **기본 꺼짐**(`start({ areaCandidates: true })`일 때만, 인터페이스는 남김). ②는 다시 고쳐 **짧은 변 720, 넓은 화면(짧은 변/긴 변 > 0.7)은 짧은 변 1080**, 긴 변 1920까지(`FrameGate.scaledSize`). 폴드 펼침 1812×2008 → 1080×1196(녹화 원본과 같은 수준). 비용: 픽셀 수가 main 720×798 대비 ×2.25 — 캡처 버퍼(ARGB, 세션 동안 재사용) 2.3MB → 5.2MB, JS 디코드 프레임도 같은 비율(분석 Worker는 최근 3장만), 인코딩 실측 9ms → 20ms 안팎 예상(초당 2장이라 여유). 폰 세로는 그대로.
- **알림 겹침 대기**(총괄, 2026-12-11: 육성 녹화 일부 프레임에 상태 표시줄·채팅 알림이 겹침): 네이티브 `OverlayGuard` — 보낼 프레임을 게임 영역 16×40 밝기 격자로 줄여 마지막으로 보낸 프레임과 비교, **위쪽 20%만 바뀌고 아래는 그대로**면 알림으로 보고 그 프레임을 보내지 않는다(다음 프레임 기다림). 위쪽이 원래대로 돌아오거나 아래까지 바뀌면(화면 전환) 보내고, 6초가 지나도 그대로면 받아들인다(게임 자체 변화일 때 최악 6초 지연). 버린 수는 `stats().held`. 판정 지점 단위가 아니라 위쪽 띠 단위인 이유: 판정 지점은 화면 종류·프로필마다 달라 네이티브가 모르고, 알림은 늘 위에서 내려온다. 한계: 알림이 뜬 채로 화면이 바뀌면 그 프레임은 보내고(알림이 판정을 흔들 수 있음 — 인식기 다수결이 거른다), 그 뒤 알림이 사라질 때 최대 6초 기다린다.
- **육성 도우미 진단 줄**(사용자 요청, 2026-12-11): HUD 판정이 실패해도 원인을 볼 곳이 없었다. 진단 형식(`toFrameDiag`·`diagText`·`candidatesText`)을 `@uma/capture`(`diag.ts`)로 옮겨 가져오기·육성이 같이 쓴다(#46의 후보 탐침 형식 그대로 + 안드로이드 자른 이유). 육성: 설정 '개발 중 기능'이면 파이프라인 `diagnostics`를 켜고 육성 화면 상태 줄 아래와 오버레이(데스크톱 창·안드로이드 패널)에 `원본 → 게임 영역(비율) [자른 이유] · 화면 종류 · 프로필 · 후보 …`. 오버레이 값 `OverlaySnapshot.diag?`(추가, 숫자·이름만).

- **위 자르기 오인 수정**(실기기 폴드 프레임 24장, `fixtures/capture/fold`, 2026-12-11): 상태 표시줄 힌트 두께 안에서 "한 색 띠"도 막대로 보던 규칙이 전체 화면 게임의 **헤더 띠**를 상태 표시줄로 오인해 24장 모두 위를 16~92px(아래 8~16px) 잘랐다(실측 진단 `위 40(막대 40)`의 원인). → 힌트 안에서도 **검은 줄(60% 이상 순검정)만** 막대로 본다. 밝은 단색 상태 표시줄은 헤더와 구별이 안 돼 걷지 않는다(게임이 몰입 모드라 실제로는 안 보인다). 또 '검정' 기준을 밝기 40 → **16**으로: 이벤트 중 어두워진 장면(밝기 25~35)을 레터박스로 오인해 위를 92px 자르던 프레임(`fold_training_16`)이 있었다. JVM 테스트 `GameAreaFixtureTest`가 서비스와 같은 순서(캡처 크기 → 폭 1/4, 실기기 막대 힌트)로 24장 모두 자르지 않음을 확인한다(fixture가 없으면 건너뜀).
- **안전 영역 후보**(T04 실측, 2026-12-11): 접은 화면(커버 1080×2520)은 배경을 전체에 그리고 목록·HUD UI를 상태 표시줄 자리(위 101px) 아래 안전 영역에 둔다 → 자동 자르기로 걷히지 않는다. 소스가 상태 표시줄·컷아웃 위 두께(`status_bar_height`·`DisplayCutout.safeInsetTop`, 프레임 px 환산)로 **안전 영역 후보** `[0, top/H, 1, 1−top/H]`를 `areaCandidates()`로 **기본으로** 넘긴다(`GameArea.safeArea`: 이미 그만큼 잘랐으면 남은 만큼, 두께 0이거나 높이 1/4 이상이면 없음). T04 분석기가 전체 프레임과 판정 점수로 겨뤄 고른다(다이얼로그는 전체가 이김). 기둥 후보는 여전히 선택.
- **알림 보류 수 진단**: 프레임 메타 `held`(지금까지 알림 겹침으로 보내지 않은 수) → `AndroidGameArea.held` → 진단 줄 `· 알림 보류 n`(0이면 안 보임).
- **버블 알림 방식·자동 접힘**(T18 재점검 TRN-07 후속, 2026-12-11): 설정 > 폰에 `이벤트 알림`(자동 펼침 / 배지만 / 진동)과 `자동 접힘`(접지 않음 / 5·10·20초, 자동 펼침일 때만 보임)을 넣었다. 기본값은 지금 동작(자동 펼침·접지 않음). 값은 셸 설정(`shell.settings` v4, `bubbleAlert`·`bubbleCollapseSec`, v3 → v4 이전은 기본값)에 두고 앱 진입점이 `appSettings` selector로 읽어 `wireBubble(bridge, platform, prefs)`에 넘긴다(이벤트가 뜰 때마다 다시 읽음). 모든 방식에서 배지 "!"는 그대로. 자동 접힘은 이벤트로 **자동 펼친** 경우에만 타이머를 걸고, 새 이벤트가 뜨면 다시 센다(사용자가 그 사이 접어도 문제없음). 진동은 `UmaDevice.vibrate({ ms })`(200ms, `VIBRATE` 일반 권한 — 설치 때 허용, 묻지 않음). 패널 크기·투명도·위치 기억은 기존 OverlayPrefs(SharedPreferences)로 되어 있다.
- **게임을 앞에 두면 처리가 멈추던 문제**(실기기 OnePlus OPD2413·Android 16·APK 104·단일 앱 공유, 2026-12-11: 앱이 뒤에 있으면 8분에 프레임 63 → 68): 네이티브 캡처(HandlerThread, keepAlive 2초)는 계속 올리는데 JS가 받아 가지 않는 쪽으로 보고 원인 두 가지를 고쳤다. ① 앱 창이 안 보이면 WebView(Chromium)가 페이지를 hidden으로 바꾸고 이어지는 타이머를 1초에 한 번, 5분 뒤에는 1분에 한 번까지 묶는다(intensive wake-up throttling) — 증상(몇 분 뒤 거의 멈춤)과 맞는다. 인식 경로의 ORB 매칭(`packages/vision/src/orb.ts`)이 프레임 하나에 수십 번 `setTimeout(0)`으로 양보한다. → 양보를 **MessageChannel**로 바꿨다(메시지는 타이머 제한을 받지 않음, 취소 메시지 처리 틈은 그대로). ② 그래도 남는 숨은 페이지 제한을 피하려고, **캡처 중에는 WebView 창 가시성을 VISIBLE로 넘긴다**(`KeepVisibleWebView` — Capacitor 레이아웃 `capacitor_bridge_layout_main`을 덮어써 교체, `CaptureSession` 시작·끝 리스너, 끝나면 실제 값으로). 창이 화면에 없으니 그리기·rAF는 돌지 않고 렌더링 비용은 늘지 않는다. **배터리·발열**: 앱이 앞에 있을 때와 같은 처리량(초당 최대 fps 설정값, 변화 없으면 2초에 한 장)이 뒤에서도 유지될 뿐 추가 작업은 없다 — 원래 설계한 비용이고, 지금까지는 버그로 그만큼 덜 쓰고 있었다. 캡처를 멈추면(알림의 [중지]) 바로 원래대로.
  - **진단**: 네이티브 `FrameFlow`(올림·JS 요청·넘김 수, JVM 테스트)를 `stats()`(`published`·`requests`·`delivered`)와 logcat(태그 `UmaCapture`, 30초마다 요약, JS 요청이 15초 넘게 끊기고 그동안 3장 넘게 올렸으면 한 번 경고)로 보인다. 진단 줄(개발 중 기능)에 `네이티브 #순번 받음 n` — 순번과 받음 차이가 벌어지면 JS가 밀린 것.

- **전체 화면 공유에서 위 32px 잘림**(T04 보고, APK 107 OnePlus 태블릿, 2026-12-12): 전체 화면 MediaProjection은 상태 표시줄·컷아웃 자리를 순검정으로 칠해 보낸다(스크린샷에는 게임이 보임, 단일 앱 공유는 0,0,720×1148로 정상). 그 줄을 레터박스로 걷어 영역 비율이 0.626 → 0.645로 바뀌고 세로 기준점이 2.8% 밀려 제목 띠 탐침이 빗나갔다(kind=other). 게임은 밀린 게 아니라 가려진 것이므로 → **위 가장자리의 검은 띠가 상태 표시줄 두께 힌트(+30%) 안에서 끝나면 자르지 않고 남긴다**(`GameArea.keepMaskedTop`, 진단 `위 32(검정 막대 32, 남김)`). 그 자리를 뺀 영역은 지금처럼 안전 영역 후보로 보내 파이프라인이 판정 점수로 고른다. 힌트보다 두꺼운 검은 띠(진짜 레터박스)와 힌트를 모를 때는 예전처럼 자른다. 아래(내비게이션 바)는 그대로.
- **APK 108 실기기 후속(OnePlus 태블릿, 2026-12-13)**
  - **전체 화면 공유에 우리 버블·패널이 찍혀 인식에 섞임**: 네이티브가 프레임마다 그 프레임에 실제로 찍힌 오버레이 사각형을 보낸다(`occlusions`, 보낸 프레임 좌표 → JS `androidFrameSource().occlusions(): NormRect[]`). "찍힘"은 패널이 열린 프레임에서 패널 위 여백(손잡이 줄, 바탕색만 있는 곳) 띠가 바탕색과 70% 이상 맞는지로 정하고(`OverlayOcclusion`, 세션 동안 유지), 단일 앱 공유처럼 찍히지 않으면 비워 게임을 괜히 가리지 않는다. 판정에서 빼는 일은 파이프라인(T04) 몫: 가림 안 탐침·영역은 빼고 핵심 지점이 다 가려지면 그 프레임은 건너뛰기를 제안했다(프레임 통째 건너뛰기만 하면 이벤트 패널이 열린 동안 인식이 멈춘다). 진단 줄에 `오버레이 가림 n`.
  - **이벤트 자동 펼침이 훈련 버튼·서포트 아이콘을 가림**: 알림 방식 기본값을 **배지만**으로(`shell.settings` v5; v4 기본값 그대로인 자동 펼침·접지 않음만 배지만으로 옮기고, 바꾼 값은 그대로). 패널 기본 위치·크기를 화면 위쪽(y 0, 높이 34%)으로 — 훈련 버튼(아래)·이벤트 선택지(가운데 아래)를 덜 가린다(한 번 옮기거나 크기를 바꾼 사용자는 그 값 유지).
  - **패널 [닫기]에 오버레이 전체가 닫힘**: 패널의 [닫기]는 이제 **패널만 접어 버블로**(`collapse`). 버블·오버레이 끄기는 캡처 알림의 **[버블 숨기기]**(버블이 떠 있을 때, 없을 때는 [버블 띄우기])와 앱에서.
- **'남은 한계' 대비**(기기 없이 할 수 있는 후속, 2026-12-14)
  - **버블 지킴이**: 캡처 없이 버블만 떠 있을 때(폰 준비의 [버블 띄우기]·앱의 오버레이 열기) 앱을 오래 뒤에 두면 시스템이 프로세스와 함께 버블을 거둘 수 있었다. → `OverlayKeepAliveService`(포그라운드 서비스, 유형 `specialUse`, 중요도 최소의 상시 알림 "버블 표시 중" + [버블 숨기기])를 버블이 떠 있고 캡처가 아닐 때만 돌린다(`OverlayKeepAlive.shouldRun`, JVM 테스트). 캡처 중에는 캡처 서비스가 지키므로 내린다(알림 둘 방지). 버블 상태·캡처 시작·끝 리스너로 켜고 끈다. 하는 일은 알림을 띄워 두는 것뿐이고 화면·입력·네트워크를 다루지 않는다. 다른 앱 위에 표시 권한과 보이는 오버레이 창이 있어 뒤에서도 시작할 수 있다(Android 12+ 예외); 시작이 막히면 지킴 없이 계속. 배터리: 알림만 있어 추가 작업 없음.
  - **조각 저장**: 백업 ZIP을 base64 한 덩어리로 넘기면 JS 바이트·base64 문자열·브리지 JSON·네이티브 문자열·디코드 버퍼가 겹쳐 원본의 몇 배를 썼다. → 512KB보다 큰 파일은 `beginSave`(위치 고르기) → `writeChunk`(512KB씩 base64, Blob에서 한 조각씩만 읽음) → `endSave`로 저장. 중간 실패면 `endSave(ok=false)`로 반쯤 쓴 파일을 지운다. 네이티브 세션은 `SaveSessions`(JVM 테스트: 순서 쓰기·모르는 token 거절·버려진 세션 정리). 작은 파일과 이 메서드가 없는 빌드는 예전 `saveFile` 그대로.
- **실기기 확인(APK 111, OnePlus 태블릿, 2026-12-14)**: #120 통과. 버블 지킴이 — 캡처 없이 버블과 "버블 표시 중" 알림이 12분 유지, [버블 숨기기] 동작, 화면 공유를 켜면 캡처 알림 하나만 남음. 큰 백업 저장 — ZIP 끝까지 저장, 위치 고르기에서 취소하면 파일이 남지 않음. 지시서 '남은 한계' 두 항목 해소.

- **버블 패널 [이 이벤트 저장]**(T15 TRN-10 연결, 2026-12-15): 패널이 `mountTrainingOverlay(…, { subscribe, onSaveEvent })`로 단추를 켠다(데이터·내 기록 어디에도 없는 이벤트일 때만 보임 — 표시 조건은 OverlayView). 누르면 패널 → 앱 `{ type: 'training-save-event' }`(bubble.ts가 intent `training.saveUnknownEvent`로)와 `open-app`(네이티브가 패널을 접고 앱 화면을 앞으로)을 차례로 보낸다. 저장 대화상자는 앱 화면에서 열리므로 사용자가 바로 이름·선택지를 확인하고 저장한다(자동 저장 없음). 버블에서 앱을 띄우는 것은 다른 앱 위에 표시 권한이 있어 뒤에서도 허용된다.
- **못 찾은 이벤트도 버블로 알림**(코드 리뷰 지적, 2026-12-15): 버블은 오버레이 값의 `event`만 이벤트로 봐서, 데이터에 없는 이벤트(`unknownEvent`, [이 이벤트 저장] 대상)에는 배지 "!"·자동 펼침·진동이 없었다(저장 단추를 보려면 패널을 직접 열어야 함). → `eventOnScreen`이 `event` 또는 `unknownEvent`가 있으면 이벤트로 본다. 알림 방식 설정은 그대로 따른다. docs/06 패널 메시지 줄에 `imports-pause`·`training-save-event`, 버블 줄에 알림 방식을 적었다.
- **전체 코드 리뷰 후속**(2026-12-15)
  - **INTERNET 권한 제거(중요 I5)**: 매니페스트가 INTERNET을 선언하지 않아도, ML Kit(`text-recognition-korean`)이 끌고 오는 사용 통계 전송(`transport-backend-cct`)의 매니페스트가 INTERNET·ACCESS_NETWORK_STATE를 선언해 병합으로 APK에 들어갔다. → 두 권한을 `tools:node="remove"`로 뺐다. 한국어 인식 모델은 번들(`text-recognition-korean`, play-services 다운로드형 아님)이라 네트워크 없이 동작하고, 통계 전송은 권한이 없어 조용히 실패한다. android.yml에 빌드한 APK를 `aapt2 dump permissions`로 확인해 네트워크 권한이 있으면 실패하는 단계를 넣었다(이 환경은 안드로이드 빌드 불가 — 첫 확인은 총괄 assembleDebug). JS 테스트가 매니페스트의 remove 선언을 지킨다.
  - **CSP**: 앱 화면(`index.html`)·패널(`overlay.html`)에 데스크톱과 같은 CSP(번들 스크립트만, 외부 연결 없음). Capacitor 다리는 문서 시작 스크립트(`addDocumentStartJavaScript`)로 들어와 막히지 않는다(아주 오래된 WebView의 인라인 주입 대체 경로만 막힘 — minSdk 29 기기는 WebView 업데이트로 지원). 빌드한 번들을 Chromium에서 열어 주요 화면·패널에 CSP 위반이 없음을 확인했다.
    - 2026-12-22(D35): 앱 화면 CSP에 `media-src 'self' blob:`을 더했다. 고른 녹화 영상은 `blob:` 주소의 `<video>`로 읽는데 `default-src 'self'`에 막혀 [녹화 영상]이 0프레임에서 멈췄다(데스크톱 D2와 같은 원인).
  - **overlay.onState 첫 상태(보통 25)**: 안드로이드도 구독하자마자 지금 상태(`overlay.state()`)를 한 번 알린다(데스크톱과 같게) — 폰 준비 화면에서 먼저 띄운 버블을 육성 도우미가 안다. 늦게 온 첫 상태가 먼저 온 변화를 덮지 않는다.
  - **사소**: 캡처 프레임 크기를 recycle 전에 읽고, 캡처 종료 때 해제(VirtualDisplay·ImageReader·MediaProjection)를 캡처 스레드에서 해 처리 중인 프레임과의 경쟁을 없앴다. PR 실행 요약에는 임시 키 인증서 값을 남기지 않는다. 서드파티 액션 SHA 고정은 이 세션이 다른 저장소를 읽을 수 없어 하지 못했다(총괄 몫으로 남김). docs/06 `AndroidBridge.device`·`platform.overlay` 줄 보강.

- **D28 렌더러 종료 처리**(2026-12-22): 패널 WebView의 렌더러가 죽으면 패널만 버리고 버블은 두며, 다음에 펼칠 때 새로 만든다. 앱 화면(Capacitor) WebView는 패널과 렌더러를 함께 쓸 수 있어 둘 중 하나라도 처리하지 않으면 앱이 끝나므로 함께 처리한다: 캡처를 끝내고 화면을 다시 만든다. 뜬 지 10초 안에 죽으면 되풀이를 막으려고 시스템에 맡긴다(`RendererRecovery`).

- **D59 ② 버블·패널 자리**(2026-12-22): 상태 표시줄이 보일 때 버블·패널이 계산한 자리보다 그 두께만큼 아래에 떴고, 인식에서 빼는 가림 영역도 어긋났다. 자리는 `OverlayScreen.safe`가 막대·노치를 이미 비워 구하는데 시스템이 창을 한 번 더 내렸기 때문이다. 창을 화면 전체 기준으로 놓게 했다(`fitInsetsTypes = 0`, 컷아웃 ALWAYS). Android 10은 막대 두께를 시스템 치수와 컷아웃으로 구한다.

- **UI/UX 점검 #10 안드로이드 연결**(2026-12-16, T15 #178 후속): 패널의 [다시 시작](라이브 일시 정지 중)은 패널 → 앱 `{ type: 'training-resume' }` → bubble.ts가 intent `training.setPaused({ paused: false })`(T15 추가, 기존 일시 정지 상태를 그대로 씀). 빈 상태의 [앱 열기]는 기존 네이티브 `open-app`(패널 접고 앱 앞으로). 클릭 통과 끄는 법은 켜진 동안 패널 띠("버블을 길게 눌러 끄기")·처음 켤 때 토스트·버블 고리로 이미 안내돼 네이티브 변경 없음(보고서는 꺼진 상태 캡처). 버블이 가리는 정도·드래그·길게 누르기 조작감은 다음 APK 점검표 16번으로 넘겼다. 캡처: `docs/tasks/img/t19-panel-{paused,empty}-{light,dark}.png`(360×640, 네이티브 다리를 흉내 낸 패널 페이지).

- **리팩토링**(2026-12-22, `docs/refactor/2026-12-22-리팩토링.md`): 동작·공개 API 변경 없음. `OverlayController`(창 상태·알림)에서 `BubbleWindow`·`PanelWindow`(뷰와 창 위치), `PanelWeb`(패널 WebView), `OverlayTouch`(끌기), `OverlayScreen`(화면 크기·안전 영역)을 나누고, `ScreenCaptureService`(서비스 수명·투영·알림)에서 `FrameProcessor`(캡처 스레드, 그림 한 장 처리)와 `CaptureScreen`(화면 크기·막대 두께)을 나눴다. 순수 계산 `barHints`·`toSent`는 `GameArea`로 옮기고 테스트를 붙였다. 캡처 알림 만들기는 "알림 단추 동작은 모두 onStartCommand가 처리한다" 테스트가 서비스 파일을 보므로 그대로 뒀다.

- **K5 테두리 연결 부분**(2026-12-22, TRN-12): `platform.overlay.setOutlines(outlines)`. 그리기와 지우기를 함수 하나로 하고(줄 때마다 전체 교체, `[]`면 지우기), 좌표는 T15가 인식 결과를 그대로 넘기게 마지막 캡처 프레임 기준 0~1로 정했다. 네이티브 다리의 `setOutlines?`는 선택이라 그리기(E4)가 병합되기 전에도 `false`만 돌려준다. **계약 변경(추가)**: `PlatformOverlay`.

- **E4 목표 스킬 테두리 그리기**(2026-12-22, TRN-12): `OutlineOverlay`(버블·패널과 따로 뜨는 전체 화면 창 하나)가 그린다.
  - **터치**: 창은 터치를 받지 않고(FLAG_NOT_TOUCHABLE) 불투명도는 시스템 한도(`maximumObscuringOpacityForTouch`, 보통 0.8) 이하다. Android 12+는 이보다 진한 다른 앱 창 아래로 터치를 보내지 않는다.
  - **캡처**: 전체 화면 공유에 찍힌 테두리는 `OutlineEraser`가 보내기 전에 둘레 픽셀로 메운다. 오버레이 가림(`occlusions`)으로 넘기면 표시한 줄을 인식기가 아예 읽지 않게 되므로 쓰지 않았다. 선 색이 실제로 찍힌 테두리만 메워, 단일 앱 공유 프레임은 건드리지 않는다. 합성 스킬 화면 10장(스크롤 중 한 프레임 늦은 테두리 포함)에서 메운 뒤 인식 사건이 원본과 모두 같았고, 메우지 않으면 달라졌다.
  - **그리는 자리**(`OutlineShape`): 선은 줄 바깥, 표시("필수"·"목표")는 줄 상자의 가로 62~72%·위쪽 25% 안(스킬 이름과 필요 Pt 사이, T15 요청). 그리기와 메우기가 같은 계산을 쓴다.
  - **스스로 지우는 때**: 회전·화면 크기 변화, 캡처 끝, 앱 하나만 공유하다 그 앱이 가려질 때(Android 14+). 그리지 못하면(권한 없음, 캡처 중 아님, 앱 하나만 공유해 화면에서의 자리를 모름) 남은 것도 지우고 `false`. 목록이 움직일 때 지우는 일은 줄 위치를 아는 T15가 `setOutlines([])`로 한다.
  - **멈춘 화면의 프레임**: `FrameSource.passSimilar(ms)`(**계약 변경(추가)**)로 비슷한 화면 거르기를 잠깐 멈춘다. 화면이 완전히 멈추면 안드로이드가 새 그림을 주지 않으므로 마지막으로 본 그림을 다시 처리한다. 초당 장수 제한이나 비슷함 때문에 보내지 않은 가장 새 그림을 들고 있다가 보낸다(전에는 마지막으로 보낸 그림만 되풀이해, 스크롤 끝의 작은 움직임이 빠졌다). 테두리를 그린 동안에는 거르는 기준을 1.5 → 0.5로 낮춰 목록 한 줄 움직임도 바로 보낸다.

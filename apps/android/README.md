# @uma/android — 안드로이드 앱(T19)

폰에서 게임을 하는 동안 화면을 읽어 게임 위 버블·패널로 알려 주는 앱이다. 데스크톱·웹과 같은 공용 렌더러(`@uma/app`)를 Capacitor WebView에 띄우고, 안드로이드 전용 부분만 Kotlin 플러그인으로 만든다.

- 화면은 **읽기만** 한다. 접근성 서비스·입력 주입·다른 앱 메모리 접근을 쓰지 않는다.
- 프레임은 기기 메모리에서만 다루고 **저장·전송하지 않는다.** 앱에 네트워크 권한(INTERNET)이 없다.
- minSdk 29(Android 10), targetSdk 37.

| 구성                  | 위치                                                 | 하는 일                                                                                                                   |
| --------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 앱 진입점             | `src/main.tsx`                                       | 권한 안내(처음 실행·권한 빠짐) → `bootstrap({ platform: createAndroidPlatform(bridge) })`                                 |
| 플러그인 다리         | `src/native.ts`                                      | Capacitor 플러그인 → `AndroidBridge`(@uma/platform)                                                                       |
| 권한·캡처 점검 화면   | `src/setup/`                                         | 알림 → 다른 앱 위에 표시 → 배터리 최적화 예외 → 화면 캡처 시험(검은 화면 판정) → 버블                                     |
| 떠 있는 패널          | `overlay.html`, `src/overlay/`                       | 패널 WebView 내용: T15 육성 도우미 오버레이(`mountTrainingOverlay`)를 네이티브 다리로 받은 값으로 그린다                  |
| 버블 알림             | `src/bubble.ts`                                      | 가져오기 발견 수를 배지 "N"으로, 육성 이벤트 화면이면 패널 펼침 + 배지 "!"                                                |
| OCR 주입              | `src/main.tsx`                                       | `setOcrProvider(() => createAndroidOcr(bridge))`: 기능 코드의 `ocrEngine()`이 ML Kit를 쓴다                               |
| `ScreenCapturePlugin` | `android/app/src/main/java/kr/gongbang/uma/capture/` | MediaProjection + 포그라운드 서비스(type mediaProjection, 상시 알림의 [중지]). 축소 프레임 초당 1~3장, 변화 없으면 건너뜀 |
| `OverlayPlugin`       | `…/overlay/`                                         | 버블(배지·끌어서 옮김·가장자리 붙음) + 접이식 패널(옮기기·크기·투명도). 위치·크기 기억, 회전 대응                         |
| `NativeOcrPlugin`     | `…/ocr/`                                             | ML Kit 한국어 인식(모델은 APK에 포함) → `createAndroidOcr(bridge)`가 `OcrEngine`으로 감싼다                               |
| `DevicePlugin`        | `…/device/`                                          | 권한 상태, 설정 화면 열기, 파일 저장(시스템 문서 창), 알림                                                                |

## 빌드

```bash
pnpm install
pnpm --filter @uma/android build                 # 공용 렌더러 번들(dist/: index.html + overlay.html)
cd apps/android && pnpm exec cap sync android    # Node 24 이상(Capacitor CLI 9)
cd android && ./gradlew testDebugUnitTest assembleDebug
# → android/app/build/outputs/apk/debug/app-debug.apk
```

- 안드로이드 SDK(compileSdk 37)와 JDK 21이 필요하다. SDK·구글 Maven(dl.google.com)에 접속할 수 없는 환경이면 CI로 만든다.
- **CI**: `.github/workflows/android.yml`. `apps/android`·`packages/platform`·`packages/capture` 등이 바뀐 PR·main push와 수동 실행(Actions > Android (debug APK) > Run workflow)에서 APK를 만들어 아티팩트 `uma-android-debug-<실행 번호>`로 올린다(14일 보관).
- **서명**: 개발 키. main push·수동 실행은 비밀값 `ANDROID_DEV_KEYSTORE_B64`가 있으면 그 키, 없으면 Actions 캐시에 둔 키(처음 실행 때 만듦)로 서명한다. **PR 실행은 PR 코드가 공용 키를 빼 가지 못하게 그 실행에서만 쓰는 임시 키로 서명한다** → PR APK끼리는 덮어 설치가 안 된다(지우고 설치). 계속 쓸 APK는 main 병합 뒤 main 실행(또는 Actions > Android (debug APK) > Run workflow)에서 받는다. 키가 바뀌면 덮어 설치가 안 되므로 지우고 다시 설치한다(먼저 ZIP 백업). 키를 고정하려면 아래처럼 만들어 비밀값으로 등록한다(파일은 커밋하지 않는다).

  ```bash
  keytool -genkeypair -keystore dev.keystore -storepass android -keypass android \
    -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Uma Gongbang Dev, C=KR"
  base64 -w0 dev.keystore   # → 저장소 Settings > Secrets and variables > Actions > ANDROID_DEV_KEYSTORE_B64
  ```

## 폰에 설치하기

1. PR(또는 Actions 실행) 페이지의 **Artifacts**에서 `uma-android-debug-<번호>`를 받는다(GitHub 로그인 필요). 압축을 풀면 `uma-android-debug-<번호>.apk`가 있다.
   - 폰 브라우저로 바로 받거나, PC에서 받아 USB·메신저 "나에게 보내기"·클라우드로 옮긴다.
   - (선택) PC에 USB 디버깅으로 연결했다면 `adb install -r uma-android-debug-<번호>.apk`.
2. 폰에서 APK를 열면 "출처를 알 수 없는 앱" 허용을 묻는다 → 그 앱(파일 관리자·브라우저)에 **이 출처 허용** → 설치.
   - Play 프로텍트 경고가 뜨면 **세부정보 > 무시하고 설치**(개발 키로 서명했기 때문).
3. 앱을 처음 열면 **폰 준비** 화면이 뜬다. 위에서부터 차례로 허용한다.

| 순서 | 항목                      | 누르면                                         | 허용 방법                                                                                                               |
| ---- | ------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 1    | 알림                      | 시스템 알림 권한 창(Android 13+)               | **허용**. 화면을 읽는 동안 상시 알림이 떠 있어야 한다                                                                   |
| 2    | 다른 앱 위에 표시         | 설정 > 다른 앱 위에 표시                       | 목록에서 "인자 공방" → **허용** → 뒤로                                                                                  |
| 3    | 배터리 최적화 예외        | "배터리 최적화를 중지할까요?" 창               | **허용**. 삼성은 추가로 설정 > 배터리 > 백그라운드 사용 한도 > **사용 안 함 앱**에 "인자 공방"을 넣고, 절전 모드를 끈다 |
| 4    | 화면 캡처 [시험] → [확인] | "화면을 녹화/전송하도록 허용할까요?" 시스템 창 | **전체 화면**을 고르고 시작(Android 14+는 매번 묻는다). 게임으로 가서 몇 초 있다가 돌아와 [확인]                        |
| 5    | 버블 [띄우기]             | 화면 가장자리에 버블                           | 버블을 누르면 패널이 펼쳐진다                                                                                           |

## 확인 체크리스트(docs/07 "폰에서 할 일")

실기기 확인 결과는 `docs/tasks/T19-android-live.md` 결정 기록에 남긴다. APK는 main 실행(또는 수동 실행)의 아티팩트를 쓴다.

**1. 설치·권한**

- [ ] APK가 설치되고 앱이 열린다(흰 화면·빈 화면이 아니다). 기종·Android 버전: \_\_\_\_
- [ ] 폰 준비 화면에서 알림·다른 앱 위에 표시·배터리 최적화 예외가 모두 "허용됨"이 된다
- [ ] **화면 캡처 점검: 게임 화면에서 검은 프레임이 0인지(배지 "정상 W×H · N장")** ← 완료 기준 1, 가장 먼저
  - 방법: 게임을 실행해 둔다 → 앱의 폰 준비에서 화면 캡처 [시험] → 허락 창에서 전체 화면·시작 → 최근 앱 버튼으로 **게임에 가서 5초 이상** 화면을 움직인다 → 앱으로 돌아와 [확인]. 네이티브 서비스가 본 프레임 수와 검은 프레임 수만 센다(그림은 남기지 않음)
  - "검은 화면 M/N"이면 게임이 캡처를 막는 것(FLAG_SECURE). 숫자 그대로 결정 기록에 적는다
- [ ] 상시 알림 "게임 화면을 읽는 중"이 보이고 [중지]로 멈춘다

**2. 보유·인자 실시간 인식(CAP)**

- [ ] 보유 > 가져오기 > 게임 화면 연결 → 허락 창에서 전체 화면 → 게임으로 가서 보유 목록을 천천히 스크롤
- [ ] 처음 발견하면 버블이 뜨고 배지에 발견 수 "N"이 오른다
- [ ] 서포트 목록(돌파 표시)·인자 상세도 스크롤해 본다
- [ ] 앱으로 돌아와 검토 목록이 맞는지(맞은 수/본 수 메모), [반영]

**3. 육성 도우미 오버레이(TRN)**

- [ ] 육성 > 게임 화면 연결 → [오버레이 열기] → 게임에서 육성
- [ ] 버블을 누르면 패널이 펼쳐지고 턴·스탯·Pt·힌트·남은 이벤트가 보인다(값이 틀리면 화면 이름과 함께 메모 — 폰 프로필은 추정치)
- [ ] 이벤트 화면에서 패널이 저절로 펼쳐지고 배지 "!", 선택지 결과가 보인다
- [ ] 패널: 위쪽 손잡이로 옮기기, 오른쪽 아래로 크기 바꾸기, 패널 밖을 누르면 게임이 그대로 반응한다
- [ ] 클릭 통과: 패널의 단추로 켜면 패널을 눌러도 게임이 반응한다. **버블을 길게 누르면** 다시 꺼진다
- [ ] 화면을 돌렸다 되돌려도 버블·패널이 화면 안에 있다, 앱을 다시 열어도 위치가 같다
- [ ] 30분 육성 동안 서비스가 끊기지 않는다. 발열·배터리 사용(설정 > 배터리) 메모

**4. 보정·데이터**

- [ ] 폰 화면 녹화(세로: 보유 목록·육성 HUD·이벤트·스킬) 몇 개 → `packages/capture/profiles/phone.json` 보정(지금 육성 화면 좌표는 추정치)
- [ ] 설정 > 백업에서 ZIP 내보내기 → 저장 위치를 고르는 창이 뜨고 파일이 생긴다 → PC 앱에서 가져오기(반대 방향도)

## 막혔을 때

| 증상                    | 확인                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------ |
| "앱이 설치되지 않음"    | 예전 APK와 서명 키가 다르다 → 기존 앱을 지우고 설치(먼저 ZIP 백업)                   |
| 버블이 안 뜬다          | 다른 앱 위에 표시 권한. 삼성 "한 손 조작"·게임 런처의 "알림 차단" 설정도 확인        |
| 한참 뒤 캡처가 끊긴다   | 배터리 최적화 예외·삼성 백그라운드 사용 한도. 상시 알림을 지우지 않는다              |
| 캡처가 검은 화면        | 게임이 FLAG_SECURE로 막는 경우. 결정 기록에 남긴다                                   |
| 앱이 흰 화면에서 멈춘다 | USB 디버깅 연결 후 PC 크롬 `chrome://inspect`는 개발 빌드에서 꺼져 있다. `adb logcat | grep -i uma` 로그를 남긴다 |

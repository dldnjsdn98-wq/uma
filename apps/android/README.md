# @uma/android — 안드로이드 앱(T19)

폰에서 게임을 하는 동안 화면을 읽어 게임 위 버블·패널로 알려 주는 앱이다. 데스크톱·웹과 같은 공용 렌더러(`@uma/app`)를 Capacitor WebView에 띄우고, 안드로이드 전용 부분만 Kotlin 플러그인으로 만든다.

- 화면은 **읽기만** 한다. 접근성 서비스·입력 주입·다른 앱 메모리 접근을 쓰지 않는다.
- 프레임은 기기 메모리에서만 다루고 **저장·전송하지 않는다.** 인터넷(INTERNET)은 사용자가 자기 API 키를 넣고 [AI에게 물어보기]를 누를 때만 쓴다(TRN-17). 시스템 WebView가 스스로 하는 연결도 막는다(`WebNetworkBlock`, D344). ML Kit의 사용 통계 전송은 빌드에서 뺐고, CI가 빌드한 APK에서 권한 목록과 전송 코드가 없는지 확인한다(`scripts/check-apk.sh`).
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
| `AiPlugin`            | `…/ai/`                                              | AI에게 물어보기(T23): 정해진 두 주소로만 요청, 키는 Android Keystore로 암호화. 로그를 남기지 않는다                       |
| `QuickTileService` 등 | `…/quick/`                                           | 빠른 설정 타일과 앱 아이콘 바로 가기: 연결 중이면 패널을 펴고, 아니면 앱을 열어 연결을 시작한다(T19b)                     |
| `DevicePlugin`        | `…/device/`                                          | 권한 상태, 설정 화면 열기, 파일 저장(시스템 문서 창), 알림                                                                |

## 빌드

```bash
pnpm install
pnpm --filter @uma/android build                 # 공용 렌더러 번들(dist/: index.html + overlay.html)
cd apps/android && pnpm exec cap sync android    # Node 24 이상(Capacitor CLI 9)
cd android && ./gradlew testDebugUnitTest assembleDebug
# → android/app/build/outputs/apk/debug/app-debug.apk
```

- 네이티브 라이브러리를 더하거나 빼면 `tools/vite-static/licenses/android-*.txt`의 목록과 `about.ts`의 개수도 고친다. 다르면 빌드가 멈추며 이름을 알려 준다.
- 안드로이드 SDK(compileSdk 37)와 JDK 21이 필요하다. SDK·구글 Maven(dl.google.com)에 접속할 수 없는 환경이면 CI로 만든다.
- **CI**: `.github/workflows/android.yml`. `apps/android`·`packages/platform`·`packages/capture` 등이 바뀐 PR·main push와 수동 실행(Actions > Android (debug APK) > Run workflow)에서 APK를 만들어 아티팩트 `uma-android-debug-<실행 번호>`로 올린다(14일 보관).
- **서명**: 개발 키. main push·수동 실행은 비밀값 `ANDROID_DEV_KEYSTORE_B64`가 있으면 그 키, 없으면 Actions 캐시에 둔 키(처음 실행 때 만듦)로 서명한다. **PR 실행은 PR 코드가 공용 키를 빼 가지 못하게 그 실행에서만 쓰는 임시 키로 서명한다** → PR APK끼리는 덮어 설치가 안 된다(지우고 설치). 계속 쓸 APK는 main 병합 뒤 main 실행(또는 Actions > Android (debug APK) > Run workflow)에서 받는다. 키가 바뀌면 덮어 설치가 안 되므로 지우고 다시 설치한다(먼저 ZIP 백업). 키를 고정하려면 아래처럼 만들어 비밀값으로 등록한다(파일은 커밋하지 않는다).

  ```bash
  keytool -genkeypair -keystore dev.keystore -storepass android -keypass android \
    -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Uma Gongbang Dev, C=KR"
  base64 -w0 dev.keystore   # → 저장소 Settings > Secrets and variables > Actions > ANDROID_DEV_KEYSTORE_B64
  ```

### 배포용 빌드(T27)

나눠 줄 수 있는 빌드(debuggable 아님)다. 웹 번들과 `cap sync`까지는 개발용과 같고, 마지막에 `apps/android/android`에서 아래 한 줄을 부른다. 공개로 올리는 일은 따로 정한다.

```bash
UMA_DEBUG_KEYSTORE=<공용 키 파일> UMA_VERSION_CODE=<번호> ./gradlew assembleRelease && ../scripts/check-apk.sh app/build/outputs/apk/release/app-release.apk release
# → app/build/outputs/apk/release/app-release.apk (검사에 ANDROID_HOME이 필요하다)
```

|             | 개발용(debug)                                | 배포용(release)               |
| ----------- | -------------------------------------------- | ----------------------------- |
| 버전 이름   | `0.1.0-dev`, CI는 `0.1.0-dev.<번호>`         | `0.1.0+<번호>`                |
| 번호        | `UMA_VERSION_CODE`. 둘이 이어 쓴다           | 같다. 없으면 빌드가 멈춘다    |
| 서명        | 공용 키. 없으면 그 PC의 debug 키             | 공용 키. 없으면 빌드가 멈춘다 |
| logcat      | `UmaCapture` 진단 줄이 나온다(실기기 점검용) | 진단 줄이 나오지 않는다       |
| PC에서 보기 | `chrome://inspect`, `run-as`                 | 안 된다                       |

- 서명 키와 앱 id가 같아 서로 덮어 설치할 수 있고 자료가 남는다. 번호는 설치한 것보다 낮으면 안 된다.
- 이름 바꾸기(난독화)와 줄이기를 하지 않는다. `check-apk.sh`가 통계 전송 코드를 클래스 이름으로 찾고, 줄여도 크기가 6%만 준다.
- 검사는 서명 지문이 공용 키와 같은지도 본다. 자기 키로 시험할 때만 `UMA_EXPECT_CERT=<지문>`을 앞에 붙인다.
- CI는 main push와 수동 실행에서만 만들어 검사하고, 파일은 올리지 않는다. **CI의 키(캐시)는 총괄이 로컬에서 쓰는 공용 키와 달라서** CI의 APK와 총괄이 준 APK는 서로 덮어 설치되지 않는다. 같게 하려면 공용 키를 비밀값 `ANDROID_DEV_KEYSTORE_B64`로 등록한다.

## 폰에 설치하기

1. PR(또는 Actions 실행) 페이지의 **Artifacts**에서 `uma-android-debug-<번호>`를 받는다(GitHub 로그인 필요). 압축을 풀면 `uma-android-debug-<번호>.apk`가 있다.
   - 폰 브라우저로 바로 받거나, PC에서 받아 USB·메신저 "나에게 보내기"·클라우드로 옮긴다.
   - (선택) PC에 USB 디버깅으로 연결했다면 `adb install -r uma-android-debug-<번호>.apk`.
2. 폰에서 APK를 열면 "출처를 알 수 없는 앱" 허용을 묻는다 → 그 앱(파일 관리자·브라우저)에 **이 출처 허용** → 설치.
   - Play 프로텍트 경고가 뜨면 **세부정보 > 무시하고 설치**(개발 키로 서명했기 때문).
3. 앱을 처음 열면 **폰 준비** 화면이 뜬다(제목은 지금 할 일을 말한다). 필수(1, 2)와 권장(3)을 허용하고 시험(4, 5)을 해 본 뒤 아래 [앱 열기]를 누른다.

| 순서 | 항목                               | 누르면                                         | 허용 방법                                                                                                               |
| ---- | ---------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 1    | 알림                               | 시스템 알림 권한 창(Android 13+)               | **허용**. 화면을 읽는 동안 상시 알림이 떠 있어야 한다                                                                   |
| 2    | 다른 앱 위에 표시                  | 설정 > 다른 앱 위에 표시                       | 목록에서 "인자 공방" → **허용** → 뒤로                                                                                  |
| 3    | 배터리 최적화 예외                 | "배터리 최적화를 중지할까요?" 창               | **허용**. 삼성은 추가로 설정 > 배터리 > 백그라운드 사용 한도 > **사용 안 함 앱**에 "인자 공방"을 넣고, 절전 모드를 끈다 |
| 4    | 화면 캡처 [시험하기] → [결과 보기] | "화면을 녹화/전송하도록 허용할까요?" 시스템 창 | **전체 화면**을 고르고 시작(Android 14+는 매번 묻는다). 게임으로 가서 몇 초 있다가 돌아와 [결과 보기]                   |
| 5    | 버블 [띄우기]                      | 화면 가장자리에 버블                           | 버블을 누르면 패널이 펼쳐진다                                                                                           |

## 타일과 바로 가기(T19b)

- **타일**: 빠른 설정을 펴고 연필(편집)에서 "인자 공방"을 끌어 넣는다. **바로 가기**: 앱 아이콘을 길게 누르면 [게임 화면 연결]이 나온다.
- 누르면 화면 공유 허락을 묻고 육성 도우미로 연결한다. 이미 연결 중이면 게임 위에 패널만 편다.
- 연결되면 버블을 띄우고 앱을 뒤로 보낸다(설정 > 폰 > [연결하면 게임으로 가기]). 게임 앱을 앞으로 부르고, 못 찾으면 바로 앞에 쓰던 앱이 보인다(D349). 게임의 패키지 이름은 기기에서 확인한 적이 없다. 게임을 앞에 두고 아래를 부르면 이름을 볼 수 있다.

  ```bash
  adb shell dumpsys window | grep -E "mCurrentFocus|mFocusedApp"
  ```

- 다른 앱이 부를 수 있는 구성 요소는 앱 화면과 타일뿐이고, 타일에는 시스템만 붙을 수 있다. CI가 APK에서 확인한다(`scripts/check-apk.sh`).

## 인터넷 연결 확인(D344)

키가 없으면 앱은 인터넷에 아무것도 주고받지 않아야 한다. 주소 이름과 바이트 수만 적고, 기록 파일은 본 뒤 지운다.

**언제 느는지**: 키를 지우고(설정에서 [지우기]) 시작한다. `now`는 지금까지의 합계와 살아 있는 연결을 보인다. 저장 파일이나 메모리는 보지 않는다.

```bash
adb shell dumpsys webviewupdate | grep -i "current webview"      # WebView 버전: ____
U=$(adb shell dumpsys package kr.gongbang.uma | grep -m1 -oE '(userId|appId)=[0-9]+' | cut -d= -f2)
now() {
  adb shell dumpsys netstats --poll > /dev/null
  adb shell dumpsys netstats detail | grep -A 6 "uid=$U "         # rb = 받음, tb = 보냄(바이트)
  adb shell "cat /proc/net/tcp /proc/net/tcp6" | awk -v u="$U" '$8 == u && $4 == "01" { print "연결:", $3 }'  # 끝이 :01BB면 443
}
```

아래를 순서대로 하고, 단계마다 30초 기다렸다가 `now`를 부른다. 앞 단계보다 는 만큼만 적는다. **기대값은 모두 0이고 연결이 없다.** 0이 아닌 첫 단계가 실마리다.

| 단계                                                  | 받음 | 보냄 | 연결 |
| ----------------------------------------------------- | ---- | ---- | ---- |
| 0. `adb shell am force-stop kr.gongbang.uma` 뒤(기준) |      |      |      |
| 1. 앱을 켜고 홈 화면에 그대로 둔다                    |      |      |      |
| 2. 홈으로 나갔다가 앱을 다시 앞으로 가져온다          |      |      |      |
| 3. 스킬처럼 검색 칸이 있는 화면을 연다(누르지 않는다) |      |      |      |
| 4. 검색 칸을 누르고 한 글자 쓴다                      |      |      |      |
| 5. 화면 공유를 시작하고 게임으로 가서 1분 있는다      |      |      |      |
| 6. 앱을 다시 앞으로 가져온다                          |      |      |      |

막는 것이 다른 것을 건드리지 않았는지도 본다: 앱 화면과 그림이 다 나오는지, 미래시의 유튜브 링크가 유튜브나 브라우저로 열리는지, 키를 넣고 [AI에게 물어보기]가 되는지(이때는 바이트가 는다).

**어디로 가는지**(WebView 128 이상): WebView의 연결 기록을 켠다.

1. `adb shell am start -a com.android.webview.SHOW_DEV_UI` → Flags → `net-log`를 Enabled로.
2. `adb shell am force-stop kr.gongbang.uma` 뒤 앱을 열고, 다른 앱으로 갔다가 돌아오기를 두 번 한다. 앱을 닫는다.
3. WebView DevTools의 Net logs에서 파일을 PC로 공유하고 이름만 뽑는다. 다 보면 파일을 지우고 Flags를 되돌린다.

   ```bash
   python3 -c "import re,sys; print(sorted(set(re.findall(r'https?://([\w.-]+)', open(sys.argv[1], encoding='utf-8').read()))))" 기록.json
   ```

- `localhost`와 `appassets.androidplatform.net`은 APK 안의 화면이다. 다른 이름이 WebView가 스스로 연결하려 한 곳이다. 막는 설정이 있으면 이름은 남아도 `ERR_PROXY_CONNECTION_FAILED`로 끝난다.
- 바이트는 느는데 기록에 다른 이름이 없으면 WebView가 아니다. 총괄에 알린다.

## 확인 체크리스트(docs/07 "폰에서 할 일")

실기기 확인 결과는 `docs/tasks/T19-android-live.md` 결정 기록에 남긴다. APK는 main 실행(또는 수동 실행)의 아티팩트를 쓴다.

**1. 설치·권한**

- [ ] APK가 설치되고 앱이 열린다(흰 화면·빈 화면이 아니다). 기종·Android 버전: \_\_\_\_
- [ ] 폰 준비 화면에서 알림·다른 앱 위에 표시·배터리 최적화 예외가 모두 "허용했어요"가 된다
- [ ] **화면 캡처 점검: 게임 화면에서 검은 프레임이 0인지(배지 "잘 보여요", 그 아래 받은 장수와 크기)** ← 완료 기준 1, 가장 먼저
  - 방법: 게임을 실행해 둔다 → 앱의 폰 준비에서 화면 캡처 [시험하기] → 허락 창에서 전체 화면·시작 → 최근 앱 버튼으로 **게임에 가서 5초 이상** 화면을 움직인다 → 앱으로 돌아와 [결과 보기]. 네이티브 서비스가 본 프레임 수와 검은 프레임 수만 센다(그림은 남기지 않음)
  - "검게 보여요"(N장 중 M장)이면 게임이 캡처를 막는 것(FLAG_SECURE). 숫자 그대로 결정 기록에 적는다
- [ ] 상시 알림 "게임 화면을 읽는 중"이 보이고 [중지]로 멈춘다. 버블과 패널도 사라지고 다른 알림이 남지 않는다(D493)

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
- [ ] 버블을 끌면 화면 아래 가운데에 X 원이 나온다. 그 위에 놓으면 버블과 패널이 닫히고 인식은 계속된다(알림의 [버블 띄우기]로 끌기 전 자리에 다시). 아래 가장자리의 다른 곳에 놓으면 닫히지 않는다
- [ ] 화면을 돌렸다 되돌려도 버블·패널이 화면 안에 있다, 앱을 다시 열어도 위치가 같다
- [ ] 30분 육성 동안 서비스가 끊기지 않는다. 발열·배터리 사용(설정 > 배터리) 메모

**4. 보정·데이터**

- [ ] 폰 화면 녹화(세로: 보유 목록·육성 HUD·이벤트·스킬) 몇 개 → `packages/capture/profiles/phone.json` 보정(지금 육성 화면 좌표는 추정치)
- [ ] 설정 > 백업에서 ZIP 내보내기 → 저장 위치를 고르는 창이 뜨고 파일이 생긴다 → PC 앱에서 가져오기(반대 방향도)

## 막혔을 때

| 증상                             | 확인                                                                                                                                                                                                                                                                          |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "앱이 설치되지 않음"             | 예전 APK와 서명 키가 다르다 → 기존 앱을 지우고 설치(먼저 ZIP 백업)                                                                                                                                                                                                            |
| 패널이 눌리지 않는다             | 클릭 통과가 켜진 상태(버블에 테두리, 패널 위 "클릭 통과 중" 띠). **버블을 길게 누르면** 꺼진다                                                                                                                                                                                |
| 버블을 닫았는데 다시 띄우고 싶다 | 상시 알림의 [버블 띄우기](캡처 중), 또는 설정 > 폰 > 폰 준비 [열기] > [버블 띄우기], 또는 육성 [오버레이 열기]                                                                                                                                                                |
| 버블이 안 뜬다                   | 다른 앱 위에 표시 권한. 삼성 "한 손 조작"·게임 런처의 "알림 차단" 설정도 확인                                                                                                                                                                                                 |
| 한참 뒤 캡처가 끊긴다            | 배터리 최적화 예외·삼성 백그라운드 사용 한도. 상시 알림을 지우지 않는다                                                                                                                                                                                                       |
| 캡처가 검은 화면                 | 게임이 FLAG_SECURE로 막는 경우. 결정 기록에 남긴다                                                                                                                                                                                                                            |
| 앱이 흰 화면에서 멈춘다          | 시작에 실패하면 이제 오류 화면이 뜬다. 개발용 APK는 USB 디버깅 연결 후 PC 크롬 `chrome://inspect`로 WebView를 볼 수 있다(디버그 빌드에서만 켜짐). 화면의 console은 `UmaCapture` 진단 줄만 logcat에 남는다(API 키가 남지 않게, T23). `adb logcat \| grep -i uma` 로그도 남긴다 |

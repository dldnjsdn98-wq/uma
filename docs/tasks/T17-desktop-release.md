# T17 데스크톱 배포·자동 업데이트

| 상태 | 선행 작업 | 명세 | 작업 브랜치 |
|---|---|---|---|
| ✅ 완료 | T00 | 02 문서 2.1·2.2 | `feat/t17-desktop-release` |

**시작 문구** (새 채팅에 붙여 넣기)

```
docs/tasks/T17-desktop-release.md 작업을 맡아 줘.
CLAUDE.md와 docs/04-총괄-운영.md를 먼저 읽고, 지시서의 범위·계약·완료 기준대로 진행해.
작업 브랜치는 feat/t17-desktop-release로 만들고, 끝나면 지시서 상태와 현황표를 갱신해.
```

## 목표

데스크톱 앱 설치본을 만들고 업데이트를 배포할 수 있게 한다.

## 범위

- electron-builder 설정(Windows NSIS 우선, macOS dmg 선택), 앱 아이콘·이름
- 자동 업데이트(GitHub Releases 등), 업데이트 채널(안정/베타)
- 데이터 폴더 위치·백업 폴더 설정, 충돌 로그(로컬)
- 코드 서명 필요성·비용 검토(결정은 사용자)
- 웹판 Cloudflare Pages 배포 파이프라인

## 만들 위치

`apps/desktop`(빌드 설정), CI 릴리스 워크플로

## 참고 자료

`docs/02-리빌드-기획.md` 2장

## 계약

- 사용: 셸·Platform

## 완료 기준

1. CI가 태그 push 시 설치본 생성 — `release.yml`. 같은 잡을 이 PR(패키징 경로 변경)에서 `--publish never`로 돌려 Windows·macOS·Linux 설치본 생성을 확인
2. 설치 → 실행 → 업데이트 시나리오 확인 — 컨테이너에서 Linux AppImage로 확인: v0.1.0 실행 → 로컬 generic 배포처의 v0.2.0 발견·내려받기 → 설정에서 "다시 시작해 설치" → 파일이 v0.2.0 sha512와 일치, 다시 실행하면 버전 0.2.0. Windows NSIS 실제 설치는 사용자 PC에서 확인 필요

## 범위 밖

- 없음

## 열린 질문

- ~~**코드 서명(결정: 사용자)**~~ → 해결: 당분간 서명 없음(결정 기록). 아래는 검토 결과. 가격은 2026-12 기준 대략값이라 구매 전에 다시 확인한다.
  | 대상 | 서명이 없으면 | 선택지(대략 비용) |
  |---|---|---|
  | Windows | 설치 때 SmartScreen "PC를 보호했습니다" 경고(추가 정보 → 실행). 자동 업데이트는 서명 없이도 동작 | Azure Trusted Signing(월 약 $10, 신원 확인·개인 자격 지역 제한 확인 필요) / OV 인증서(연 $200~400, 하드웨어 토큰·HSM 필요) / EV(연 $300~600, 지금은 SmartScreen을 바로 통과하지 않음) |
  | macOS | Gatekeeper가 막음(우클릭 → 열기). **자동 업데이트가 동작하지 않는다**(Squirrel.Mac은 서명 필수) | Apple Developer Program 연 $99(서명 + 공증) |
  - 권장: 처음에는 Windows 서명 없이 베타 사용자에게 배포하고, 사용자가 늘면 Azure Trusted Signing부터 검토. macOS는 요청이 있을 때 결정.
  - CI는 준비돼 있다: `CSC_LINK`·`CSC_KEY_PASSWORD` 비밀값을 넣으면 서명한다(Azure Trusted Signing은 electron-builder `win.azureSignOptions` 추가 필요).

## 결정 기록

- **코드 서명 = 당분간 없음**(사용자 결정, 2026-12-10). Windows는 서명 없이 배포한다(SmartScreen 경고 안내를 배포 안내문에 넣는다). 사용자가 늘면 Azure Trusted Signing부터 다시 검토한다. macOS는 요청이 있을 때 정한다.
  - 배포 안내문(2026-12-15): `apps/desktop/build/release-notes.md`를 electron-builder `releaseInfo.releaseNotesFile`로 넣어 Releases 본문·업데이트 메타에 들어간다. Windows SmartScreen(추가 정보 → 실행), 자동 업데이트, 지워도 데이터 유지, macOS 우클릭 → 열기·자동 업데이트 없음을 적었다.

- **업데이트 배포처 = 공개 GitHub 저장소**(사용자 결정, 2026-12-10). 이 저장소는 비공개로 두고, 설치 파일과 업데이트 메타(latest.yml 등)만 별도 공개 저장소(예: `uma-releases`)의 Releases에 올린다. electron-updater provider는 `github`(owner/repo 설정값), 설정 하나로 generic URL로 바꿀 수 있게 둔다. 올리기는 CI에서 공개 저장소 쓰기 권한 토큰(Actions 비밀값)으로 하고, 토큰은 커밋하지 않는다. 공개 저장소 생성과 토큰 등록은 사용자가 한다.

- **배포본 자원 = `app://bundle/` 커스텀 프로토콜**(T00에서 넘김). `out/renderer`를 서빙하고 root 밖 경로·다른 호스트는 404. `file://`은 fetch·origin이 불안정해서 쓰지 않는다. DATA_BASE·ASSET_BASE 상대 경로는 그대로 동작(e2e로 `data/cards.json` fetch 확인). 주의: Node의 `URL.origin`은 비표준 scheme에서 `"null"`이라 출처 비교는 scheme+host로 한다(`isSameOrigin`).
- **글꼴 라이선스 링크(T00에서 넘김) = 앱 안 새 창**. 앱에 든 같은 출처 `.txt`만 preload 없는 sandbox 창으로 열고, 그 창은 다른 곳으로 이동·새 창을 막는다. `shell.openExternal`은 http(s)만 그대로.
- **appVersion**: 배포본에서 `npm_package_version`이 없어 0.0.0이 되던 문제를 고쳤다. main이 `app.getVersion()`과 설치본 여부를 `additionalArguments`로 preload에 넘긴다.
- **Platform 계약 추가**(총괄 조정 완료): `folders?`·`updater?`. `folders.choose`는 06 초안의 `string | null` 대신 바뀐 `AppFolders | null`을 돌려준다(화면이 다시 묻지 않게). 백업 폴더에 쓰기는 T02 `backupFolder`, main의 `getFolder('backup')`을 T02 핸들러에 주입한다.
- **데이터 폴더 이동**: 고르면 `pendingDataDir`로 예약하고 다시 시작할 때(Chromium이 저장소를 열기 전) 복사한다. 원본은 지우지 않는다. 비었거나 없는 폴더, 또는 표식 파일(`.uma-gongbang-data`)이 있는 예전 데이터 폴더만 고를 수 있고, 지금 폴더의 안·바깥은 거부. 설정 파일은 늘 기본 폴더(`<appData>/uma-gongbang`)에 둔다. 개발 실행은 `uma-gongbang-dev`로 분리.
- **업데이트**: 확인은 시작 10초 뒤·6시간마다, 자동 내려받기, 종료 때 설치 + "다시 시작해 설치" 버튼. 채널 안정=latest·베타=beta(사전 릴리스), 모든 채널 메타를 만들어 베타 사용자도 안정판을 받는다. 베타→안정으로 바꿔도 다운그레이드하지 않는다. 배포처에 메타가 아직 없으면(404 등) 오류 대신 "최신". provider는 `UMA_RELEASE_OWNER`/`UMA_RELEASE_REPO`(github) 또는 `UMA_UPDATE_URL`(generic) 하나로 바꾼다.
- **충돌 기록(로컬)**: `<데이터>/logs/main.log`(1MB 넘으면 main.old.log로, KST 시각), 충돌 덤프 `logs/crashes`(crashReporter `uploadToServer:false`). main 예외·화면/보조 프로세스 종료·업데이트·폴더 이동을 남긴다. 설정 > 데스크톱 > 로그 "열기".
- **설치본**: electron-builder JS 설정(`electron-builder.config.cjs`). Windows NSIS(x64, 설치 폴더 선택, 지울 때 사용자 데이터 유지), macOS dmg(arm64·x64, 인증서 없으면 서명 생략), Linux AppImage(검증용). 이름 "인자 공방", 실행 파일 `uma-gongbang`, 언어 팩 ko·en-US만. 아이콘은 `build/icon.svg`(테마 ink·brass + SUIT "인자") → `scripts/make-icon.mjs`.
- electron-builder가 쓰는 `@peculiar/utils`가 `tslib`를 선언하지 않아 `pnpm-workspace.yaml`의 `packageExtensions`로 보탰다.
- **릴리스 워크플로**: 태그 `v*` push일 때만 Releases에 올린다(`RELEASES_TOKEN` 없으면 아티팩트만). 패키징 설정을 바꾸는 PR에서는 올리지 않고 세 OS 설치본을 만들어 본다(완료 기준 1 확인용).
- **수동 배포(2026-12-11, 총괄)**: `workflow_dispatch`(main 전용, `version` 입력)를 추가했다. 태그 push와 같은 경로로 Releases에 올린다. 클라우드 세션은 태그를 push할 수 없어 이 경로로 배포한다.
- **웹 배포**: `deploy-web.yml` — main push 때 `wrangler pages deploy`. Cloudflare 비밀값이 없으면 빌드만 하고 건너뛴다. dist는 약 2,700개 파일·82MB로 Pages 한도(파일 2만 개, 파일당 25MiB) 안.
- T10b가 폴더 종류에 `screenshots`를 더했다(`folders.choose/open('screenshots')`, 설정 `screenshotsDir`·`screenshotsSince`). 감시 처리기는 `apps/desktop/src/main/screenshot-watch.ts`, index.ts에는 등록 한 줄.
- **전체 코드 리뷰 반영(2026-12-15)**:
  - I4 단일 인스턴스: 잠금을 데이터 폴더를 정하기 **전에** 기본 폴더(`<appData>/uma-gongbang`) 기준으로 얻는다. 잠금을 얻은 첫 인스턴스만 예약된 데이터 폴더 이동을 실행하고(`startupDataDir`), 두 번째 실행은 아무것도 옮기거나 저장하지 않고 끝난다. 예전에는 잠금이 옮긴 데이터 폴더에 생겨, 앱이 켜진 채 다시 실행하면 두 번째 앱이 열린 프로필을 복사하거나 두 앱이 함께 떴다(e2e `single-instance.spec.ts`로 재현·확인).
  - 29 메인 창을 닫으면 오버레이도 닫는다(클릭 통과 오버레이만 남는 문제). 두 번째 실행·macOS 독 클릭은 창 목록의 첫 창이 아니라 메인 창을 앞으로 가져온다(없으면 새로).
  - 28 스크린샷 폴더 감시: 안정된 파일을 수정 시각순으로 8장씩 보내고, 기준 시각은 아직 남은 파일보다 앞에 둔다(9장 이상일 때 빠지던 문제).
  - 26 데스크톱 진입점: 시작이 실패하면 흰 화면 대신 "앱을 시작하지 못했어요" + 다시 시도(`renderer/startup-error.tsx`). 웹 진입점은 T00 몫이라 손대지 않았다(같은 함수를 옮겨 쓸 수 있다).
  - 사소: 릴리스 워크플로는 올리는 빌드에만 배포 토큰·서명 인증서를 넘긴다(PR 빌드에는 비밀값 없음). 서드파티 액션(`pnpm/action-setup`, `cloudflare/wrangler-action`)을 T17 워크플로에서 커밋 SHA로 고정했다(SHA는 이 저장소 CI 로그의 다운로드 기록에서 확인). `ci.yml`·`android.yml`은 다른 작업 소유라 그대로 두었다.
- **앱 버전 한 곳에서(UI/UX 점검 #29, 2026-12-16)**: 설정 > 정보의 버전이 `0.0.0`으로 보이던 문제. 앱마다 자기 package.json(`0.0.0`)의 `npm_package_version`을 읽고 있었다.
  - 제품 버전은 **루트 `package.json`의 `version`** 하나(지금 `0.1.0`)에서 올린다. 앱별 package.json의 version은 쓰지 않는다.
  - 빌드 때 `tools/vite-static/app-version.ts` `resolveAppVersion()`이 정해 `__APP_VERSION__`으로 넣는다. `UMA_APP_VERSION`(릴리스 CI가 태그에서 넣음)이 있으면 그 값, 없으면 `<루트 버전>-dev+<커밋 짧은 SHA>`(개발·PR 빌드).
  | 실행 형태 | 화면에 보이는 버전을 어디서 읽나 |
  |---|---|
  | 웹 | `apps/web/vite.config.ts` → `__APP_VERSION__` → `createWebPlatform({ appVersion })` |
  | 데스크톱 | `electron.vite.config.ts`가 main에 `__APP_VERSION__`을 넣고, main이 preload에 `--uma-version=`으로 넘긴다 → `window.umaDesktop.appVersion`. 릴리스 빌드에서는 태그 = `app.getVersion()`(자동 업데이트 비교는 계속 `app.getVersion()`) |
  | 안드로이드 | 네이티브 `PackageInfo.versionName`(Gradle `UMA_VERSION_NAME`, 없으면 루트 package.json + `-dev`). CI는 `<루트 버전>-dev.<실행 번호>`를 웹뷰(`UMA_APP_VERSION`)와 APK에 같이 넣는다. 네이티브 다리가 없을 때만 웹뷰의 `__APP_VERSION__` |
  - 릴리스 워크플로는 태그 버전을 `apps/desktop/package.json`(electron-builder·업데이트 비교)과 `UMA_APP_VERSION`(화면 표시)에 같이 넣는다.
- **리팩토링(2026-12-22)**: 동작은 그대로 두고 main 프로세스를 역할별로 나눴다. `index.ts`는 시작 순서와 연결만 맡고, 창(`windows.ts`)·app://(`app-protocol.ts`)·IPC 보낸 쪽 검사(`ipc-guard.ts`)·파일 대화상자(`file-ipc.ts`)·폴더 설정(`folders.ts`)을 뺐다. 나누기 전 동작은 `index.test.ts`(가짜 Electron 위에서 `index.ts`를 통째로 부름)로 먼저 고정했다. 이제 `getFolder`는 `folders.ts`가 준다.
- **녹화 영상(화면 점검 D2, 2026-12-22)**: 데스크톱 화면의 CSP에 `media-src 'self' blob:`을 더했다. 고른 영상은 `blob:` 주소의 `<video>`로 읽는데 `default-src 'self'`에 막혀 육성 도우미와 가져오기의 [녹화 영상]이 열리지 않았다. 웹판에는 CSP가 없어 웹 e2e로는 드러나지 않으므로 `e2e/desktop/video.spec.ts`로 확인한다.
- **폴더 감시가 새 사진을 놓치던 문제(2026-12-23)**: 기준 시각 이전이라 걸러낸 파일 이름을 다시는 보지 않아, 같은 이름으로 덮어쓴 사진과 감시를 켠 직후 쓰기 시작한 사진을 영영 놓칠 수 있었다(`screenshot-watch.test.ts`의 간헐 실패 원인). 걸러낸 파일은 폴더 알림(`fs.watch`)이 오면 다시 본다. 이미 알린 파일은 두 번 가져오지 않게 그대로 다시 보내지 않는다.
- **외부 리뷰 반영(D286~D290, 5-B2, 2026-12-25)**
  - D286 데이터 폴더 옮기기: 복사하는 동안 `.uma-gongbang-moving`을 두고, 끝까지 복사한 뒤에만 `.uma-gongbang-data`를 남기고 지운다. 실패하거나 도중에 꺼진 폴더는 다시 골라도 넘어가지 않고 "데이터를 옮기다 멈춘 폴더예요"로 안내한다. 이어서 복사하지 않는 이유: 그사이 원본의 IndexedDB 파일이 바뀌어 옛 조각과 섞일 수 있다. 남은 파일은 사용자가 고른 폴더라 앱이 지우지 않는다.
  - D322 옮기기 실패 안내: 다시 켰을 때 옮기지 못했으면 메인 창이 보인 뒤 메시지 창으로 한 번 알리고 원래 폴더를 계속 쓴다. 복사하다 만 파일이 남았으면 그 폴더도 적는다.
  - D287 스크린샷 감시: 기준 시각을 아직 못 보낸 파일(다음 묶음, 쓰기 중, 읽지 못함)보다 앞에 둔다.
  - D288 자동 백업: 숨김 임시 파일(`.<이름>.tmp`)에 다 쓴 뒤 바꿔 끼운다.
  - D289 오버레이: 저장된 위치에서 머리 줄을 잡을 수 없으면 주 화면 안으로 옮겨 띄운다(`fitBounds`).
  - D290 `overlay.onState`: 데스크톱과 안드로이드가 `packages/platform/src/overlay-state.ts`를 함께 쓴다.
  - 5-B2 라이선스 창의 preload 상속: 사실이 아니다. Electron 45에서 새 창은 부모의 preload를 물려받지 않는다(직접 넣은 창과 비교해 확인, e2e `electron.spec.ts`가 계속 지킨다).
- **코드 리뷰 결함(D415·D456·D459, 2026-12-30)**
  - D415 예약한 데이터 폴더를 읽을 수 없으면(권한 없음, 폴더가 아님) `checkDataTarget`이 `unreadable`을 준다. 시작할 때는 예약을 지우고 원래 폴더로 켠 뒤 D322의 안내를 띄우고, 고를 때는 "이 폴더를 읽을 수 없어요"로 알린다. 정말 없는 폴더(`ENOENT`)만 새로 만들고, 권한 오류와 깨진 링크는 `unreadable`이다. 표식이 있는 예전 폴더도 목록을 읽을 수 있어야 다시 쓴다.
  - D456 AI 키를 새로 감쌀 때: 안전한 암호화를 쓸 수 있고, 저장 직전 파일의 값이 방금 푼 것과 같을 때만 쓴다. 그사이 지우거나 바꾼 키를 옛 키가 덮지 않는다. 키 파일이 있는데 읽지 못하면 빈 것으로 보고 덮어쓰지 않는다(저장·지우기는 실패로 알린다). 저장하는 사이 같은 제공자의 키를 지우거나 새로 저장했으면 늦게 끝난 저장은 버린다. 바꿔 끼우지 못한 임시 파일(`ai-keys.json.tmp`)은 지우고, 데이터 폴더를 옮길 때도 뺀다.
  - D459 Claude 모델 목록: 능력 정보가 일부만 온 모델은 그 모델만 뺀다.
- **켜고 가만히 있을 때의 바깥 요청(2026-12-26, T18이 찾음)**: Chromium이 세션을 만들자마자 `redirector.gvt1.com`에서 맞춤법 사전을 받으려 했다. 창의 `spellcheck: false`로는 막히지 않아 `session-created`에서 `setSpellCheckerLanguages([])`로 받을 언어를 비운다. `e2e/desktop/idle-network.spec.ts`가 켜고 가만히 두면 바깥 요청이 없는지 본다. Electron 45의 문서로는 macOS는 운영체제의 맞춤법 검사를 써서 사전을 받지 않고 이 함수는 아무 일도 하지 않는다. Windows는 예외가 적혀 있지 않지만 확인하지 못했다. 설치본은 이 밖에 업데이트를 확인한다(시작 10초 뒤, 6시간마다).

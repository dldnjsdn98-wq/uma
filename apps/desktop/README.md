# @uma/desktop

Electron + electron-vite. `src/main`(창·앱 자원·파일·알림·폴더·업데이트·충돌 기록), `src/preload`(`window.umaDesktop` 다리), `src/renderer`(`@uma/app` 부트스트랩).

```bash
pnpm dev:desktop                         # 개발 실행
pnpm build:desktop                       # out/ 빌드
pnpm --filter @uma/desktop dist          # 설치본(release/). 현재 OS용, --win/--mac/--linux로 고름
pnpm --filter @uma/desktop icon          # build/icon.svg → build/icon.png
```

- **main 구성**: `src/main/index.ts`는 시작 순서(폴더 → 잠금 → 충돌 기록 → 창)와 연결만 맡는다. 창 `windows.ts`, app:// `app-protocol.ts`, IPC 보낸 쪽 검사 `ipc-guard.ts`(새 채널은 여기 `handle`·`listen`으로 등록), 파일 대화상자 `file-ipc.ts`, 폴더 설정 `folders.ts`, 설정 저장 `config.ts`. 조립은 `index.test.ts`가 가짜 Electron 위에서 확인한다.
- **AI에게 물어보기(T23)**: `src/main/ai/`. 요청은 main에서만 `api.anthropic.com`과 `generativelanguage.googleapis.com`으로 보내고(`http.ts`가 주소와 머리글을 허용 목록으로 막는다), 화면의 CSP는 그대로다. 키는 `safeStorage`로 감싸 기본 폴더의 `ai-keys.json`에 둔다. 리눅스에서 열쇠고리가 없으면 저장하지 않는다. 로그는 남기지 않는다.
- **앱 자원**: 배포본은 `out/renderer`를 `app://bundle/`에서 서빙한다(`src/main/bundle-path.ts`). `data/`·`assets/`는 상대 경로라 그대로 fetch된다. root 밖 경로는 404.
- **보안**: `contextIsolation`·`sandbox` 켬, `nodeIntegration` 끔, CSP, 외부 링크는 기본 브라우저, 앱 밖 이동 차단, 단일 인스턴스. IPC는 앱 화면 메인 프레임에서 온 요청만 받는다. 앱에 든 `.txt`(글꼴 라이선스)는 preload 없는 앱 안 새 창으로 연다.
- **폴더**: 기본 데이터 폴더는 `<appData>/uma-gongbang`(개발 실행은 `uma-gongbang-dev`). 설정 파일 `desktop-config.json`은 늘 기본 폴더에 있다. 데이터 폴더를 바꾸면 다음 시작 때 복사해 옮기고 원본은 남긴다. 로그·충돌 덤프는 `<데이터>/logs`(밖으로 보내지 않음).
- **업데이트**: electron-updater. 배포처는 공개 저장소 Releases(`UMA_RELEASE_OWNER`/`UMA_RELEASE_REPO`, 기본 `dldnjsdn98-wq/uma-releases`), `UMA_UPDATE_URL`을 주면 generic. 채널은 안정(latest)·베타(beta, 사전 릴리스). 메타가 아직 없으면 "최신"으로 처리한다.
- **릴리스**: 설치 안내(SmartScreen 등)는 `build/release-notes.md`가 Releases 본문에 들어간다. `v1.2.3`·`v1.2.3-beta.1` 태그를 push하면 `.github/workflows/release.yml`이 Windows NSIS·macOS dmg·Linux AppImage를 만들어 올린다.
- 리눅스에서 root로 실행하면 Chromium 샌드박스가 거부한다: `pnpm exec electron-vite dev --noSandbox`(컨테이너 개발용).
- 워크스페이스 패키지와 electron-updater는 devDependencies에 둔다(main 빌드에 묶여 설치본에 node_modules가 필요 없다).

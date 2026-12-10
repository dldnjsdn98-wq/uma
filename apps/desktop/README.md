# @uma/desktop

Electron + electron-vite. `src/main`(창·파일·알림 IPC), `src/preload`(`window.umaDesktop` 다리), `src/renderer`(`@uma/app` 부트스트랩).

```bash
pnpm dev:desktop        # 개발 실행
pnpm build:desktop      # out/ 빌드(설치본은 T17)
```

- 보안: `contextIsolation`·`sandbox` 켬, `nodeIntegration` 끔, CSP, 외부 링크는 기본 브라우저, 앱 밖 이동 차단, 단일 인스턴스.
- 리눅스에서 root로 실행하면 Chromium 샌드박스가 거부한다: `pnpm exec electron-vite dev --noSandbox`(컨테이너 개발용).
- 워크스페이스 패키지는 devDependencies에 둔다(빌드에 묶이도록. dependencies에 넣으면 외부 모듈로 남아 실행 시 .ts를 못 읽음).

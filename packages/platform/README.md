# @uma/platform

플랫폼 차이를 감추는 인터페이스. 기능 코드는 `@uma/runtime`의 `usePlatform()`으로 받는다.

| 구현       | 위치                                        | 능력                                                                                           |
| ---------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 웹         | `createWebPlatform()`                       | `notifications`(브라우저 지원 시)                                                              |
| 데스크톱   | `createElectronPlatform(window.umaDesktop)` | `notifications`, `autoUpdate`(설치본만) (T04: `screenCapture`, T15: `overlayWindow` 추가 예정) |
| 안드로이드 | (T19)                                       | `screenCapture`, `overlayWindow`, `nativeOcr`                                                  |

```ts
import { usePlatform } from '@uma/runtime';

const platform = usePlatform();
platform.kind; // 'web' | 'desktop' | 'android'
platform.has('screenCapture'); // 보통은 FeatureModule.requires로 충분

// 파일 저장(데스크톱: 저장 대화상자, 웹: 저장 창 API 또는 다운로드)
const r = await platform.files.save({
  suggestedName: `인자공방-${kstStamp()}.zip`,
  data: blob,
  filters: [{ name: '백업', extensions: ['zip'] }],
});
if (!r.saved) return; // 취소

// 파일 열기: 취소하면 []. 같은 파일을 연속으로 골라도 매번 돌려준다(현행 버그 수정)
const [file] = await platform.files.open({ filters: [{ name: '백업', extensions: ['zip'] }] });

await platform.notify({ title: '육성 도우미', body: '힌트 이벤트' }); // 권한 없으면 false
platform.window.setTitle('…');
await platform.window.setAlwaysOnTop(true);
```

## 데스크톱 전용(T17)

```ts
// 자동 업데이트: 설치본에서만 있다(has('autoUpdate'))
platform.updater?.onStatus((s) => s.state === 'ready' && showInstall(s.version));
await platform.updater?.setChannel('beta');

// 폴더 위치: 대화상자로 고른 폴더만. 데이터 폴더는 다시 시작할 때 옮긴다
const f = await platform.folders?.get(); // { data, pendingData?, backup | null, logs }
await platform.folders?.choose('backup'); // 취소하면 null
await platform.folders?.open('logs');

// 스크린샷 폴더 감시(has('folderWatch'), T10b): folders.choose('screenshots')로 고른 폴더 바로 아래 새 이미지
const stop = platform.folderWatch?.start((files) => addScreens(deps, files, 'folder'));
stop?.(); // 끈 동안 생긴 파일은 다음에 켤 때 가져오지 않는다
```

## 데스크톱 다리(`@uma/platform/bridge`)

preload가 `window.umaDesktop`(`DesktopBridge`)을 노출하고 main이 `IPC` 채널을 처리한다. 능력을 더할 때(T04·T15·T17)는 `bridge.ts`(계약) → `apps/desktop/src/main`·`preload` → `electron.ts` 순서로 고치고, `Platform`에 필드를 더하면 계약 변경으로 PR에 적는다. 렌더러에는 직렬화 가능한 값만 넘긴다(Node 객체 금지).

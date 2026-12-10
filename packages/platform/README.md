# @uma/platform

플랫폼 차이를 감추는 인터페이스. 기능 코드는 `@uma/runtime`의 `usePlatform()`으로 받는다.

| 구현       | 위치                                        | 능력                                                                                      |
| ---------- | ------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 웹         | `createWebPlatform()`                       | `notifications`(브라우저 지원 시)                                                         |
| 데스크톱   | `createElectronPlatform(window.umaDesktop)` | `notifications` (T04: `screenCapture`, T15: `overlayWindow`, T17: `autoUpdate` 추가 예정) |
| 안드로이드 | (T19)                                       | `screenCapture`, `overlayWindow`, `nativeOcr`                                             |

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

## 데스크톱 다리(`@uma/platform/bridge`)

preload가 `window.umaDesktop`(`DesktopBridge`)을 노출하고 main이 `IPC` 채널을 처리한다. 능력을 더할 때(T04·T15·T17)는 `bridge.ts`(계약) → `apps/desktop/src/main`·`preload` → `electron.ts` 순서로 고치고, `Platform`에 필드를 더하면 계약 변경으로 PR에 적는다. 렌더러에는 직렬화 가능한 값만 넘긴다(Node 객체 금지).

# @uma/platform

플랫폼 차이를 감추는 인터페이스. 기능 코드는 `@uma/runtime`의 `usePlatform()`으로 받는다.

| 구현       | 위치                                        | 능력                                                                                                    |
| ---------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 웹         | `createWebPlatform()`                       | `notifications`(브라우저 지원 시), `screenCapture`(화면 공유 API가 있는 PC 브라우저, T04)               |
| 데스크톱   | `createElectronPlatform(window.umaDesktop)` | `notifications`, `screenCapture`(게임 창 캡처, T04), `autoUpdate`(설치본만) (T15: `overlayWindow` 예정) |
| 안드로이드 | `createAndroidPlatform(bridge)` (T19)       | `notifications`, `screenCapture`(MediaProjection), `overlayWindow`, `nativeOcr`(ML Kit)                 |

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

## AI에게 물어보기(T23, `platform.ai`)

사용자가 자기 API 키를 넣었을 때만 쓴다. 웹판에는 없다. 자세한 뜻은 `src/ai.ts`.

```ts
const ai = platform.ai; // 없으면 설정과 버튼을 보이지 않는다
const saved = await ai.setKey('claude', key); // 실패: no-secure-storage | bad-format. 키를 다시 읽는 함수는 없다
const m = await ai.models('claude'); // 키 확인도 이것으로 한다
const r = await ai.ask({ provider: 'claude', model, system, input, schema });
if (r.ok) check(r.json); // 스키마의 길이 제한 등은 부르는 쪽이 확인한다
await ai.cancel(); // 턴이 바뀌면 멈춘다
```

- 스키마의 객체마다 `additionalProperties: false`와 `required`를 적는다.
- `system`은 바뀌지 않는 앞부분, `input`은 이번에 바뀐 값이다(앞부분이 같으면 값이 싸진다).

## 게임 화면 캡처(T04, `has('screenCapture')`)

읽기 전용이다. 창 그림만 받고 입력 자동화·메모리 접근은 하지 않는다. 프레임은 저장·전송하지 않는다.

```ts
const cap = platform.capture; // has('screenCapture')일 때만
if (cap?.picker === 'app') {
  // 데스크톱: 앱이 창 목록을 보여 준다(썸네일은 메모리에만). 고른 창 이름을 기억한다
  const list = await cap.listSources(); // [{ id, name, kind: 'window'|'screen', thumbnail?, remembered? }]
  const src = await cap.start(list[0].id); // 취소·창 없음이면 null
  const again = await cap.start(); // 다음 실행: 기억한 창(없으면 null)
} else if (cap) {
  const src = await cap.start(); // 웹: 브라우저의 공유 창 선택(세션마다)
}
// src: FrameSource(@uma/schema/capture) — @uma/capture 파이프라인에 넘긴다
```

- 데스크톱 흐름: `bridge.capture.select(id)`로 그 창을 **한 번(15초 안)** 허락 → 렌더러 `getDisplayMedia` → main의 `setDisplayMediaRequestHandler`가 앱 화면(메인 프레임) 요청에만 그 창을 넘긴다. 고르지 않은 요청·다른 출처는 거부. 오디오 없음.
- `streamFrameSource(stream, { kind, label })`: MediaStream → 당겨 오는 FrameSource(새 프레임이 올 때만 ImageBitmap 하나). 창이 닫히거나 공유를 멈추면 `onEnded('ended')`.

## 데스크톱 다리(`@uma/platform/bridge`)

preload가 `window.umaDesktop`(`DesktopBridge`)을 노출하고 main이 `IPC` 채널을 처리한다. 능력을 더할 때(T04·T15·T17)는 `bridge.ts`(계약) → `apps/desktop/src/main`·`preload` → `electron.ts` 순서로 고치고, `Platform`에 필드를 더하면 계약 변경으로 PR에 적는다. 렌더러에는 직렬화 가능한 값만 넘긴다(Node 객체 금지).

## 안드로이드(T19, `createAndroidPlatform(bridge)`)

`apps/android`가 Capacitor 플러그인(Kotlin)으로 `AndroidBridge`를 만들어 넘긴다. 이 패키지는 Capacitor를 모른다.

```ts
import { createAndroidPlatform, createAndroidOcr, ANDROID_CAPTURE_DEFAULTS } from '@uma/platform';

const platform = createAndroidPlatform(bridge); // bridge: AndroidBridge(apps/android/src/native.ts)
const src = await platform.capture?.start(); // 시스템 허락 창(Android 14+는 세션마다). 거절하면 null
// src.kind === 'android': 짧은 변 720px·초당 2장·변화 없으면 네이티브가 건너뜀(ANDROID_CAPTURE_DEFAULTS)
const ocr = createAndroidOcr(bridge); // ML Kit 한국어 → OcrEngine(캡처 파이프라인의 ocr에)
```

- `capture.picker`는 `'browser'`(시스템이 화면을 고른다), `listSources()`는 빈 배열, 기억하지 않는다.
- 파일 열기는 WebView 파일 선택, 저장은 시스템 문서 창(SAF), 알림은 네이티브.
- 오버레이(`platform.overlay`, 공용 `PlatformOverlay`)는 버블 + 접이식 패널이다. `open('training')` = 버블 띄우고 패널 펼침, `onState`의 `open` = 버블 표시, `publish`는 패널로 보내고 패널이 'ready'를 보내면 마지막 값을 다시 보낸다. 패널은 `mountTrainingOverlay(root, platform, { subscribe })`로 T15 오버레이를 그린다. `setOutlines([{ rect, tone, label }])`는 게임 화면 위에 테두리를 그린다(TRN-12): 좌표는 마지막 캡처 프레임 기준 0~1, 줄 때마다 전체 교체, `[]`면 지우기. 지원하지 않으면 `false`. 회전 등으로 기기가 스스로 지우면, 다시 그릴 수 있게 된 때 `onOutlinesLost(cb)`로 알린다(받으면 다시 보낸다). `setBubbleLine({ text, detail, avoid, soft })`는 버블 옆 한 줄(T26)이고 `detail`은 둘 자리가 있을 때만 그 아래에 적는 까닭, `avoid`는 읽는 자리, `soft`는 되도록 피할 자리다. `null`이면 지운다. 권한 안내는 앱이 `bridge.device`로 직접 다룬다.
- OCR은 앱 주입: 앱 진입점이 `setOcrProvider(() => createAndroidOcr(bridge))`(`@uma/workers/ocr`)를 부르면 기능 코드의 `ocrEngine()`이 ML Kit를 쓴다.
- 프레임은 base64로 메모리에서만 넘긴다. 저장·전송하지 않는다.

# @uma/capture — 게임 화면 실시간 인식 파이프라인(T04)

`FrameSource → 샘플러 → 분석기(판별·스크롤) → 화면 종류별 인식기 → RecognitionEvent`. 계약 타입은 `@uma/schema/capture`가 단일 출처다.
프레임은 기기 안 메모리에서만 다루고 전송하지 않는다. 저장은 사용자가 [지금 화면 저장]을 눌렀을 때의 한 장뿐이다(`snapshot.ts`). 게임 입력 자동화·메모리 접근은 하지 않는다(화면을 보기만 한다).

```ts
import {
  createCapturePipeline,
  createRecognizerRegistry,
  registerDefaultRecognizers,
  loadScreenProfiles,
  videoFileSource,
} from '@uma/capture';
import { frameAnalyzerClient, absoluteAssetBase } from '@uma/workers/vision';
import { ocrEngine } from '@uma/workers/ocr';

const registry = createRecognizerRegistry();
registerDefaultRecognizers(registry); // 말 보유 · 서포트+돌파 · 인자 · 재획득 회차
const source = (await platform.capture?.start()) ?? videoFileSource(file); // 창 캡처·화면 공유 / 녹화 영상
const pipeline = createCapturePipeline({
  source,
  analyzer: frameAnalyzerClient(absoluteAssetBase(ASSET_BASE)), // 픽셀 일은 모두 Worker
  profiles: loadScreenProfiles(),
  registry,
  ocr: ocrEngine(base),
  recognizer: { factorNames }, // OCR 보정 사전
  sampler: { fps: 3 },
  onEvent: (e) => (review = applyEvent(review, e)),
});
await pipeline.run(); // pause() · resume() · stop()
```

| 공개 이름                                                                                                               | 설명                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `FrameSource`, `Frame`, `ScreenKind`, `RecognitionEvent`, `ScreenProfile` …                                             | `@uma/schema/capture` 재수출                                                                                           |
| `createSampler(source, { fps, skipSimilar, threshold, keepAliveMs })`                                                   | 프레임 시각 기준 초당 fps장, 16×16 서명 차이가 작으면 건너뜀(2초마다 한 장은 통과 — 다수결 표). 건너뛴 프레임은 닫는다 |
| `arraySource`, `imageFileSource`, `videoFileSource`                                                                     | 메모리 RGBA(측정·테스트) / 이미지 파일 / 녹화 영상(seek로 결정적 추출, CAP-06)                                         |
| `androidFrameSource(port, { label, timeoutMs, decode })` (`@uma/capture/android`)                                       | 안드로이드(T19): 네이티브가 축소·인코딩·건너뛴 프레임을 `nextFrame({ afterSeq, timeoutMs })`로 당겨 온다               |
| `loadPhoneProfiles()`                                                                                                   | 폰 세로 18:9·20:9·21:9 프로필 틀(`profiles/phone.json`, T19). 19.5:9는 default의 `portrait-tall`                       |
| `loadScreenProfiles(raw?)`                                                                                              | `profiles/default.json` 검증 읽기(실기기 보정값)                                                                       |
| `ScreenRecognizer` `{ id, kinds, recognize(frame, ctx), finish? }`                                                      | 화면 종류별 인식기 계약. `ctx`: `analyzer`(FrameAnalyzerPort), `ocr`, `signal`, `options`                              |
| `createRecognizerRegistry()`, `recognizers`, `registerRecognizer(id, factory)`                                          | 등록표(세션마다 factory로 새 인스턴스). T15 육성 인식기는 `registerTrainingRecognizers`                                |
| `registerDefaultRecognizers(registry)`, `ownershipRecognizer(target)`, `factorRecognizer()`, `factorRerollRecognizer()` | 기본 인식기                                                                                                            |
| `createCapturePipeline(opts)`                                                                                           | 한 번에 한 프레임(밀린 프레임은 만들지 않음), `screen` 사건, `beforeIngest`(미리보기용), 통계                          |
| `localAnalyzer(createFrameAnalyzer(...))`                                                                               | Node·테스트에서 Worker 없이                                                                                            |
| `createNameDictionary`, `factorKey`, `fixTrailingSymbol`, `matchScore`                                                  | 인자 이름 보정(○·◎·× 보존), 일치도(inlier/40)                                                                          |

## 인식기 동작

- **말 보유·서포트(CAP-03·04)**: 스크롤 추정으로 목록 좌표를 유지하고 새로 드러난 부분(타일 중심 기준 구간)만 ORB 대조. 같은 자리 또는 같은 대표 id면 같은 후보(중복 제거). 추적이 깨지면 새 구간으로 보이는 목록 전체를 다시 대조. 서포트는 보이는 카드마다 돌파 표시를 읽어 다수결(최대 7표), 상세 화면은 그림 대조 + 돌파 2표.
- **인자(CAP-05)**: 카드마다 이름 OCR(카드당 3표가 모이면 그만, 최대 6번), 별·색은 매 프레임 표. 사전 보정이 애매하면(○/◎) 충돌. 같은 화면에서 추적이 크게 깨지면 `individual-change`(자동 분리 안 함).

## 화면 프로필(데이터)

`profiles/default.json`은 **실기기 보정값**이다(갤럭시 폴드 접은 화면 1080×2520·펼친 화면 1080×1200 실측, `fixtures/capture/fold`). 보유 목록·서포트 목록·인자 상세·육성 HUD·육성 이벤트(제목 띠 색별 3종)를 실측했고, 서포트 상세·스킬 구매·힌트·스킬·육성 시작은 아직 합성 초안이다. 목록 화면 UI는 안전 영역(상단 인셋 제외) 기준, 다이얼로그는 화면 전체 기준이다: 상단 인셋이 있는 기기는 소스가 안전 영역을 게임 영역 후보(`areaCandidates`)로 준다. 합성 화면(`fixtures/capture/screens.mjs`·`training-screens.mjs`)은 `fixtures/capture/synthetic-profiles.json`(합성 전용)으로 그리고 잰다.

`profiles/default.json` — 기준 `portrait-9x16`(PC, `adapt: 0.40~1.0`). 다른 화면비는 **기준점 모델**로 계산한다: 탐침·영역마다 `anchor`(`top`·`bottom`·`center`·`fill`·`scale`, 없으면 레이아웃의 `anchors.default` → `scale`)를 두고 폭 단위 거리를 유지해 y·높이를 다시 정한다(긴 화면에서 UI가 위·아래로 벌어지고 목록은 늘어남). 기준보다 넓은 화면(폴더블 펼침·태블릿)은 높이 기준으로 크기를 정하고 `anchorX`(`left`·`center`·`right`, 없으면 `anchorsX.default` → `center`)에서 높이 단위 거리를 유지해 x·폭을 정한다(UI가 좌우 가장자리로 벌어짐). 그 비율에 맞는 프로필(예: `phone.json`의 `phone-21x9`)이 있으면 그 화면을 먼저 시도하고, 실제로 더 잘 맞는 쪽(제자리 일치 탐침이 많은 쪽)을 고른다. `landmarks`(헤더·하단 메뉴 띠)로 배율·오프셋을 스스로 보정하고 같은 소스 동안 재사용한다. 실측 계수는 데이터만 바꾸면 된다. `profiles/phone.json` — 폰 18:9·20:9·21:9 틀(T19, portrait-tall 복사본, 폰 녹화로 보정) 화면 종류마다 탐침(정규화 사각형 평균색·질감), 목록 영역, 타일 크기, 돌파 마름모 위치·색, 인자 열 수. 게임 UI가 바뀌면 이 파일만 고친다. 측정은 `tools/capture-check`.

## 육성 화면 인식기(T15)

`registerTrainingRecognizers(registry)` = HUD·이벤트·힌트·스킬·시작 화면 + 결과 인자. 사건은 원문·숫자만 담고(`TrainingRecognitionEvent`), 이벤트·스킬 대조와 세션 상태는 `@uma/domain/training`(`entryFromRecognition` → `replay`)이 한다. 안드로이드(T19)도 같은 등록을 쓴다.

- 글자 영역은 프로필 `regions`(예: HUD `date`·`turns`·`mood`·`stat0`~`stat4`·`pt`·`energy`, 이벤트 `title`·`choice0`~, 힌트 `hint`, 스킬 `row0.name`·`row0.lv`·`row0.cost`·`row1.name`, 시작 `trainee`·`support0`~`5`·`parent0`·`1`).
- HUD는 영역 서명(32×6 밝기)이 바뀐 칸만 다시 OCR, 시기 글자가 바뀌면 새 key. 이벤트·힌트·스킬 줄은 같은 읽기 2표면 그만. 평평한 영역은 읽지 않는다.
- 측정: `pnpm --filter @uma/tool-capture-check measure:training`(합성 육성 녹화 `fixtures/capture/training-screens.mjs`, 합성 기준).

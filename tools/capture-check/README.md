# tools/capture-check — 화면 인식 정확도 측정(T04)

녹화(합성 또는 실제)를 `@uma/capture` 파이프라인에 그대로 흘려 화면 종류별 정확도를 잰다. 브라우저 Worker 대신 같은 분석기(`createFrameAnalyzer` + LSH ORB)를 Node에서 돌린다.

| 명령                                                                                          | 내용                                                                                       |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `pnpm test`(`src/accuracy.test.ts`)                                                           | 합성 9:16 정확도 하한(회귀 방지, 약 40초). 인자 OCR은 한글 글꼴이 있을 때만(CI에서는 필수) |
| `pnpm --filter @uma/tool-capture-check measure [-- --quick \| --only=9x16\|phone\|letterbox]` | 측정표(마크다운). 합성 3종 + `fixtures/capture/recordings/`의 실제 녹화                    |
| `pnpm --filter @uma/tool-capture-check exec tsx src/make-video.ts`                            | 합성 녹화 영상(`fixtures/capture/synthetic-owned-cards.webm`, E2E용) 다시 만들기(ffmpeg)   |

- 합성 녹화: `fixtures/capture/screens.mjs`(도감 이미지·공개 스킬 이름으로 그린 목록, 개인정보 없음). **실제 게임 화면이 아니므로 결과는 "합성 기준"이다.** 합성 녹화는 합성 전용 프로필(`fixtures/capture/synthetic-profiles.json`, `syntheticProfiles()`)로, 실제 녹화는 앱 기본 프로필(실기기 보정값)로 잰다.
- 실기기 프레임 회귀: `src/fold.test.ts`(`fixtures/capture/fold`, 갤럭시 폴드 접은·펼친 화면 24장): 화면 판별(원본·짧은 변 720), 목록 위치, 카드·돌파(두 화면 사이 일치), 육성 HUD·이벤트 글자(한글 글꼴이 있을 때).
- 화면비(T24): `src/reframe.ts`가 실제 캡처를 조각내 다른 화면비로 다시 짠다. `src/reframe.test.ts`는 옮긴 그림의 기준점이 실제 폴드 화면과 같은지와 대표 화면비의 읽기를 본다. 모든 화면비의 표는 `pnpm --filter @uma/tool-capture-check reframe [-- 화면 이름]`(약 10분). 옮긴 그림은 저장소에 두지 않는다.
- 한글 글꼴은 `fonts-wqy-zenhei`를 쓴다(`apt-get install fonts-wqy-zenhei`). 합성 화면과 정확도 기준이 이 글꼴에 맞춰져 있다.
- 실제 녹화 넣는 법: `fixtures/capture/recordings/README.md`.

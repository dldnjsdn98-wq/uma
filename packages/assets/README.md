# @uma/assets — 카드·서포트 이미지, ORB 템플릿

```ts
import { assetUrl, cardImage, supportImage, orbTemplatePaths, parseOrbTemplates } from '@uma/assets';

assetUrl(base, cardImage('100101'));                    // images/cards/100101.webp
assetUrl(base, supportImage(30321, { thumb: true }));   // images/supports/thumb/30321.webp (가로 160px)
const { meta, bin } = orbTemplatePaths('supports');      // vision/orb-supports.{json,bin}
const templates = parseOrbTemplates(metaJson, binArrayBuffer); // 복사 없는 Float32Array/Uint8Array 뷰
```

- 생성: `tools/build-data`의 `assets`·`vision` 명령(원본 PNG 필요). 변환 전후 비교표는 `tools/build-data/README.md`.
- `manifest.json`: 이미지별 원본·WebP·썸네일 크기와 인코더 버전.
- 폰트(ChocoCookie = Cre초코쿠키, ⓒ2006 Cresumer, 현 윤디자인 판매)는 상용 폰트라 넣지 않았다(T01 결정 기록).

# @uma/assets — 카드·서포트 이미지, ORB 템플릿

```ts
import { assetUrl, cardImage, supportImage, orbTemplatePaths, parseOrbTemplates } from '@uma/assets';

assetUrl('cards', '100101');                            // images/cards/100101.webp (원본 크기)
assetUrl('supports', 30321, 48, '/assets');             // /assets/images/supports/sm/30321.webp (32·48 → 96px)
supportImage(30321, 112);                               // images/supports/md/30321.webp (72·112 → 224px)
const { meta, bin } = orbTemplatePaths('supports');      // vision/orb-supports.{json,bin}
const templates = parseOrbTemplates(metaJson, binArrayBuffer); // 복사 없는 Float32Array/Uint8Array 뷰
```

- 생성: `tools/build-data`의 `assets`·`vision` 명령(원본 PNG 필요). 변환 전후 비교표는 `tools/build-data/README.md`.
- `manifest.json`: 이미지별 원본·WebP·썸네일 크기와 인코더 버전.
- 폰트(ChocoCookie = Cre초코쿠키, ⓒ2006 Cresumer, 현 윤디자인 판매)는 상용 폰트라 넣지 않았다(T01 결정 기록). 새 UI 글꼴은 SUIT(OFL 1.1).

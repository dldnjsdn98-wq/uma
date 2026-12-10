# @uma/core

가장 아래 층의 공용 유틸. 다른 `@uma` 패키지를 쓰지 않는다. 브라우저 API 없이 동작한다.

```ts
import {
  matchText,
  normalizeText,
  toChoseong,
  kstDate,
  msUntilKstMidnight,
  kstStamp,
  ok,
  err,
  createId,
  createLogger,
  createIntentBus,
} from '@uma/core';

matchText('ㅅㅍㅅ', ['스페셜 위크', 'Special Week']); // true — 공백·초성·별칭
normalizeText(' [웨딩] 마루젠스키 '); // '웨딩마루젠스키'
kstDate(); // '2026-12-10' (한국 날짜)
kstStamp(); // '20261210-1530' (파일 이름용, KST)
const log = createLogger('factors');
log.info('…'); // 화면·사진 내용은 로그에 남기지 않는다
```

`createIntentBus`는 제네릭 구현이고, 앱에서는 `@uma/runtime`의 `intents`를 쓴다.

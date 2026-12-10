# @uma/data — 데이터 로더·카탈로그 뷰모델·서버 기준 날짜

기능 패키지는 데이터를 **직접 fetch하지 않고** 이 로더만 쓴다(T01 계약). 스키마는 `@uma/schema/data`.

```ts
import { createDataClient, fetchFromBaseUrl, resolveKrDate, todayKst } from '@uma/data';

const data = createDataClient({ fetchJson: fetchFromBaseUrl('/data/') }); // 앱이 generated/를 /data/로 내보낸다고 가정
const skills = await data.load('skillIndex');          // 지연 로딩 + 캐시 + zod 검증
const detail = await data.load('skillDetails');        // 상세는 필요할 때
const course = await data.course('10906');
const margins = await data.margins('10906');           // 없으면 null
const catalog = await data.catalog();                  // 카드·서포트·캐릭터 뷰모델
const ev = await data.trainingEvents('support', '30019'); // 육성 이벤트(한국어, 인벤). 없으면 null
const common = await data.load('trainingEventsCommon');   // 공통 이벤트(육성마 파일의 commonEventIds가 가리킴)
ev?.attribution.text;                                  // 앱 안 출처 표기 문구(필수 표시)
catalog.card(100101)?.display.label;                   // '스페셜 위크 [스페셜 드리머]' (한국어 없으면 일본어 + localized=false)
catalog.visibleSupports({ includeUpcoming: false });   // "미출시 포함" 토글(KST 오늘)

// 서버 기준 날짜(DOM-08)
const model = await data.load('krJpOffset');
resolveKrDate(card.dates, model, { userAnchors: [{ jpDate: '2026-01-01', krDate: '2027-04-10' }] });
// → { date, estimated, source: 'kr' | 'model' | 'build-estimate' | 'none' }
```

- Node(테스트·도구·Electron main): `import { readFromDirectory } from '@uma/data/node'`.
- 실패한 요청은 캐시하지 않는다(재시도 가능). 필수 파일이 없으면 `DataLoadError`, 선택 파일(마신차·육성 이벤트)은 `null`.
- 키 목록: `DATA_FILES`(`src/files.ts`). 경로 → 스키마: `schemaForPath`.
- 날짜 유틸(`src/server-date.ts`)은 순수 함수다: `todayKst`, `isoToKstDate`, `estimateKrDate`, `resolveKrDate`, `isReleasedKr`, `isVisible`, `releaseState`, `mergeAnchors`.
- `generated/`는 `pnpm build:data` 산출물이다. 손으로 고치지 말고 `tools/build-data`를 고친다.

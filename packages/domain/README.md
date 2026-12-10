# @uma/domain

순수 계산만 둔다. 각 영역은 `src/<영역>/index.ts`에 만들고 `@uma/domain/<영역>`으로 import한다.

- import 가능: `@uma/schema`, `@uma/core`, `zod`
- 금지: DOM·브라우저 API(`window`, `document`, `localStorage`, `indexedDB`, `fetch` 등), 다른 `@uma/*` 패키지, preact
- 위반은 `pnpm lint`가 잡는다(ESLint `no-restricted-globals` + dependency-cruiser + tsconfig `lib`에 DOM 없음).
- 계산 로직에는 반드시 단위 테스트(`*.test.ts`)를 붙인다.

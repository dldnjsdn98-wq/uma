# @uma/feature-example — 샘플 기능 / 새 기능 만들기

FeatureModule 계약 사용법을 보여 주는 샘플(메뉴 "샘플 기능", `#/example`). 출시 전(T18)에 등록표에서 뺀다.

| 보여 주는 것                                                    | 파일                                       |
| --------------------------------------------------------------- | ------------------------------------------ |
| FeatureModule(메뉴·지연 로딩·store·백업·intent)                 | `src/index.ts`                             |
| store 정의 + v1→v2 마이그레이션                                 | `src/store.ts`, 테스트 `src/store.test.ts` |
| 다른 기능에 공개하는 읽기 전용 값                               | `src/selectors.ts`                         |
| 화면: store 읽고 쓰기, intent 보내기, ui 컴포넌트, 하위 경로 탭 | `src/ExamplePage.tsx`                      |

## 새 기능 만들기

1. 이 폴더를 `packages/features/<id>`로 복사하고 `package.json` 이름을 `@uma/feature-<id>`로 바꾼다.
2. `src/index.ts`의 `id`·`title`·`icon`·`order`·`route`·`nav`(메뉴 그룹, docs/05 3장)를 바꾼다. store 이름은 `<id>` 또는 `<id>.<이름>`.
   화면은 `PageHeader`로 시작하고 `@uma/ui` 컴포넌트만 쓴다([packages/ui/README.md](../../ui/README.md)).
3. 받을 intent가 있으면 `packages/schema/intents.ts`에 추가(총괄 리뷰, "계약 변경")하고 `intents`에 처리기를 넣는다.
4. `packages/app/package.json`에 의존성을 넣고 `packages/app/src/registry.ts`에 한 줄 추가한다.
5. `pnpm install && pnpm lint && pnpm test`.

하지 말 것: 다른 기능 패키지 import(그 기능의 `selectors.ts`만 허용), `legacy/` import, 직접 `fetch`로 데이터 읽기(T01 로더 사용), 긴 설명문(HelpIcon·EmptyState).

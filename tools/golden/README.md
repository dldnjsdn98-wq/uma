# tools/golden — 회귀 기준값

legacy 엔진(`legacy/dist/*.js`, node로 실행 가능한 순수 모듈)으로 기준값을 만들어 `fixtures/golden/`에 둔다. 새 도메인 모듈(T05·T06·T07·T12·T13)은 같은 입력을 새 데이터로 재구성해 결과를 비교한다.

```bash
node tools/golden/src/generate.mjs          # 생성
node tools/golden/src/generate.mjs --check  # 다시 계산해 커밋본과 비교
```

- 구성: `generate.mjs`가 `src/engine/*`(엔진별 시나리오)를 순서대로 돌려 쓰거나 비교하고, `vision.mjs`는 `src/vision/*`를 돌린다. legacy 읽기는 `src/lib/legacy.mjs` 하나를 쓴다. 난수(`fixtures/shared/random.mjs`)를 뽑는 순서가 곧 입력이므로 시나리오 안의 호출 순서를 바꾸지 않는다.
- legacy를 실행하는 곳은 이 도구뿐이다(기준값 생성 전용 예외). 새 코드는 legacy를 import하지 않는다.
- 입력: `legacy/dist/data` + 고정 시드(mulberry32) 시나리오. 시각·환경 의존 없음 → 결정적.

| 파일                     | 엔진 함수                                                  | 케이스                         | 내용                                                                |
| ------------------------ | ---------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------- |
| `affinity.json`          | `campaign-engine` makeAffinity / affinityBreakdown         | 쌍 300, 3인 300, 7칸 가계도 60 | 상성 점수(데이터 없는 캐릭터 null 포함)                             |
| `conditions.json`        | `recommendation-engine` compatibility                      | 스킬 2,220 × 대회 2 × 각질 4   | 판정 코드 V/X/B/U/u(파일 notes 참고)                                |
| `mckp.json`              | `skill-budget-engine` optimizePurchases                    | 80                             | 예산·계열 배타·필수·가치 미상·제외 사유, 실패 메시지                |
| `mckp-hanshin.json`      | `skill-budget-engine` preparePurchases + optimizePurchases | 32                             | cm39(한신 2200) × 각질 4, 실제 스킬·마신차, 습득·필수 포함(T13)     |
| `balanced-deck.json`     | `balanced-deck` balancedDeck(+rankSkills)                  | 16                             | 대회·각질·하위 등급 포함 여부·보유 SSR·주자별 덱 6장                |
| `lineage-search.json`    | `campaign-engine` searchPlans(빔 40 · 검증 300 · 대안 3)   | 24                             | 주자 적성에 맞춘 대회·각질, 보유 50~80%, 계승기·부모 고정 포함(T09) |
| `factor-evaluation.json` | `factor-engine` makeCatalog + evaluateIndividual           | 70                             | 상태(통과 15/미달 39/확인 필요 16), 분류별 집계, 행별 판정          |

대조 테스트는 `tools/golden/test/*.test.ts`에 둔다(생성 데이터를 node로 읽으므로 순수 패키지 밖). 현행 판정 재현은 `legacy-judge.ts`, 목표·프로필은 `goals.ts`를 함께 쓰고, 예시 계산(`*-examples.ts`·`deck-coverage.ts`)과 리포트 문서(`*-report.ts`)는 테스트와 나눠 둔다. 조건 판정: `conditions.test.ts`(T05), 구입장: `mckp.test.ts`·`budget-hanshin.test.ts`(T13), 상성·가계도 탐색: `affinity.test.ts`·`lineage-search.test.ts`(T09).

새 구현에서 의도적으로 결과를 바꾸면(예: 명세의 "반드시 고칠 것") 해당 케이스를 테스트에서 예외로 표시하고 이유를 그 작업 지시서 결정 기록에 남긴다.

## 비전 기준값(T03)

`node tools/golden/src/vision.mjs`(약 2분, `--check`로 비교). 현행 OpenCV 엔진을 vm에서 그대로 실행한다. 새 엔진 비교는 `tools/vision-check/src/compare.test.ts`.

| 파일                    | 엔진                                            | 케이스                                   |
| ----------------------- | ----------------------------------------------- | ---------------------------------------- |
| `vision-ownership.json` | `ownership-worker.js` + `vision-templates.json` | 합성 보유 목록 5장(카드 3, SSR 서포트 2) |
| `vision-stitch.json`    | `receipt-matcher.js` + `receipts.js` 합성 공식  | 합성 스크롤 화면 3세트                   |
